import { API_BASE, USER_AGENT } from './api'
import { latestCompleteRoster, type LiveRosterRow } from '@shared/gameLog'

const ROSTER_QUERY =
  'SELECT tick, entity_index, "m_iTeamNum" AS team, "m_unEconAccountID" AS acct, "m_PlayerDataGlobal__m_nHeroID" AS hero FROM CCitadelPlayerController'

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

/**
 * Read the live roster of one match through the community API's live spectate
 * stream. It returns as soon as all players have a locked hero, or when the
 * stream ends / times out.
 */
export async function fetchLiveRoster(matchId: number, timeoutMs = 55_000): Promise<LiveRosterRow[]> {
  const url = `${API_BASE}/v1/matches/demo/live/query?match_id=${matchId}&query=${encodeURIComponent(ROSTER_QUERY)}`
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), timeoutMs)
  const rows: LiveRosterRow[] = []
  try {
    const res = await fetch(url, {
      headers: { Accept: 'text/event-stream', 'User-Agent': USER_AGENT },
      signal: ctl.signal
    })
    if (!res.ok || !res.body) throw new Error(`Live roster request failed with status ${res.status}`)
    const reader = res.body.getReader()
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
            throw new Error(msg)
          }
          const row = toRow(payload)
          if (row) rows.push(row)
          const complete = latestCompleteRoster(rows)
          if (complete) {
            void reader.cancel().catch(() => {})
            return complete
          }
        }
        split = buffer.search(/\r?\n\r?\n/)
      }
    }
    return latestCompleteRoster(rows) ?? []
  } finally {
    clearTimeout(timer)
  }
}
