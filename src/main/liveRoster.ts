import { API_BASE, USER_AGENT } from './api'
import { latestCompleteRoster, type LiveRosterRow } from '@shared/gameLog'

const ROSTER_QUERY =
  'SELECT tick, entity_index, "m_iTeamNum" AS team, "m_unEconAccountID" AS acct, "m_PlayerDataGlobal__m_nHeroID" AS hero FROM CCitadelPlayerController'

export type RosterErrorKind = 'rate_limited' | 'not_ready' | 'timeout' | 'network' | 'http' | 'stream'

export class RosterError extends Error {
  readonly kind: RosterErrorKind
  readonly retryAfterMs: number | null
  constructor(kind: RosterErrorKind, message: string, retryAfterMs: number | null = null) {
    super(message)
    this.name = 'RosterError'
    this.kind = kind
    this.retryAfterMs = retryAfterMs
  }
}

function toRow(payload: unknown): LiveRosterRow | null {
  if (!payload || typeof payload !== 'object') return null
  const p = payload as Record<string, unknown>
  const tick = Number(p.tick)
  const entityIndex = Number(p.entity_index ?? p.entityIndex)
  const team = Number(p.team)
  const accountId = Number(p.acct ?? p.accountId)
  const heroId = Number(p.hero ?? p.heroId)
  if (!Number.isFinite(tick) || !Number.isFinite(entityIndex)) return null
  return {
    tick,
    entityIndex,
    team: Number.isFinite(team) ? team : 0,
    accountId: Number.isFinite(accountId) ? accountId : 0,
    heroId: Number.isFinite(heroId) ? heroId : 0
  }
}

function retryAfterFrom(res: Response): number | null {
  const raw = res.headers.get('retry-after')
  if (!raw) return null
  const seconds = Number(raw)
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds * 1000, 10 * 60 * 1000)
  const date = Date.parse(raw)
  if (Number.isFinite(date)) return Math.max(1000, Math.min(date - Date.now(), 10 * 60 * 1000))
  return null
}

function classifyMessage(message: string): RosterErrorKind {
  if (/relay not ready|not been in game|not in game|failed to spectate|not ready/i.test(message)) {
    return 'not_ready'
  }
  if (/rate limit|too many/i.test(message)) return 'rate_limited'
  return 'stream'
}

/**
 * Read the live roster of one match through the community API's live spectate
 * stream. Resolves as soon as every player has a locked hero; bounded by a
 * short timeout so it never blocks the rest of the tracker.
 */
export async function fetchLiveRoster(matchId: number, timeoutMs = 12_000): Promise<LiveRosterRow[]> {
  const url = `${API_BASE}/v1/matches/demo/live/query?match_id=${matchId}&query=${encodeURIComponent(ROSTER_QUERY)}`
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), timeoutMs)
  const rows: LiveRosterRow[] = []
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null
  try {
    let res: Response
    try {
      res = await fetch(url, {
        headers: { Accept: 'text/event-stream', 'User-Agent': USER_AGENT },
        signal: ctl.signal
      })
    } catch (err) {
      if (ctl.signal.aborted) throw new RosterError('timeout', 'Live roster stream timed out')
      throw new RosterError('network', err instanceof Error ? err.message : 'Live roster request failed')
    }
    if (res.status === 429) {
      const retry = retryAfterFrom(res) ?? 30_000
      throw new RosterError('rate_limited', 'Live roster rate limit reached', retry)
    }
    if (!res.ok || !res.body) {
      let detail = ''
      try {
        detail = await res.text()
      } catch {
        detail = ''
      }
      if (res.status === 500 || res.status === 502 || res.status === 503 || res.status === 504) {
        throw new RosterError('not_ready', `Live roster unavailable (${res.status})`, 10_000)
      }
      throw new RosterError('http', `Live roster request failed with status ${res.status}${detail ? `: ${detail.slice(0, 160)}` : ''}`)
    }
    reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let split = buffer.search(/\r?\n\r?\n/)
      while (split >= 0) {
        const rawEvent = buffer.slice(0, split)
        buffer = buffer.slice(split).replace(/^\r?\n\r?\n/, '')
        const dataLine = rawEvent
          .split(/\r?\n/)
          .find((line) => line.startsWith('data:'))
        if (dataLine) {
          const isError = /^event:\s*error/m.test(rawEvent)
          let payload: unknown = null
          try {
            payload = JSON.parse(dataLine.slice(5).trim())
          } catch {
            payload = null
          }
          if (isError) {
            const msg =
              payload && typeof payload === 'object' && typeof (payload as { error?: unknown }).error === 'string'
                ? (payload as { error: string }).error
                : 'Live roster stream error'
            const kind = classifyMessage(msg)
            throw new RosterError(kind, msg, kind === 'rate_limited' ? 30_000 : 10_000)
          }
          const row = toRow(payload)
          if (row) rows.push(row)
          const complete = latestCompleteRoster(rows)
          if (complete) return complete
        }
        split = buffer.search(/\r?\n\r?\n/)
      }
    }
    return latestCompleteRoster(rows) ?? []
  } catch (err) {
    if (err instanceof RosterError) throw err
    if (ctl.signal.aborted) throw new RosterError('timeout', 'Live roster stream timed out')
    throw new RosterError('network', err instanceof Error ? err.message : 'Live roster stream failed')
  } finally {
    clearTimeout(timer)
    if (reader) void reader.cancel().catch(() => undefined)
  }
}
