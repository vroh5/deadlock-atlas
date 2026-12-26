import type { ActiveMatch } from './types'

/** One roster row from the live spectate stream (values already normalised). */
export interface LiveRosterRow {
  tick: number
  entityIndex: number
  team: number
  accountId: number
  heroId: number
}

export interface LobbyLogEvent {
  lobbyId: string
  matchId: number
  action: 'created' | 'destroyed'
  /** Local timestamp from the log line, in Unix seconds (null when unreadable). */
  stampSec: number | null
}

const LOBBY_RE = /Lobby (\d+) for Match (\d+) (created|destroyed)/

function stampToSec(date: string, time: string, nowMs: number): number | null {
  const d = /^(\d{2})\/(\d{2})$/.exec(date.trim())
  const t = /^(\d{2}):(\d{2}):(\d{2})$/.exec(time.trim())
  if (!d || !t) return null
  const month = Number(d[1]) - 1
  const day = Number(d[2])
  const nowYear = new Date(nowMs).getFullYear()
  const make = (year: number) => new Date(year, month, day, Number(t[1]), Number(t[2]), Number(t[3])).getTime()
  let ms = make(nowYear)
  // A log line "12/31" read on Jan 1st belongs to last year.
  if (ms - nowMs > 24 * 60 * 60 * 1000) ms = make(nowYear - 1)
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null
}

/**
 * Find the newest "Lobby ... for Match ... created|destroyed" line in a log
 * chunk. Lines look like `12/20 12:15:51 Lobby 102215347730750946 for Match 157526073 created`.
 */
export function parseLastLobbyLine(tail: string, nowMs = Date.now()): LobbyLogEvent | null {
  const lines = tail.split(/\r?\n/)
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]
    const m = LOBBY_RE.exec(line)
    if (!m) continue
    const stamp = /^(\d{2}\/\d{2}) (\d{2}:\d{2}:\d{2})/.exec(line.trim())
    return {
      lobbyId: m[1],
      matchId: Number(m[2]),
      action: m[3] as 'created' | 'destroyed',
      stampSec: stamp ? stampToSec(stamp[1], stamp[2], nowMs) : null
    }
  }
  return null
}

/**
 * Fold streamed controller deltas into the newest known state per entity.
 * Returns the roster only when at least `minPlayers` players are known and
 * every one of them has an account id and a locked hero.
 */
export function latestCompleteRoster(rows: LiveRosterRow[], minPlayers = 8): LiveRosterRow[] | null {
  const latest = new Map<number, LiveRosterRow>()
  for (const row of rows) {
    if (!row || !Number.isFinite(row.tick) || !Number.isFinite(row.entityIndex)) continue
    const prev = latest.get(row.entityIndex)
    if (!prev || row.tick >= prev.tick) latest.set(row.entityIndex, row)
  }
  const seenAccounts = new Map<number, LiveRosterRow>()
  for (const row of latest.values()) {
    if (row.accountId <= 0 || row.heroId <= 0) continue
    const prev = seenAccounts.get(row.accountId)
    if (!prev || row.tick >= prev.tick) seenAccounts.set(row.accountId, row)
  }
  if (seenAccounts.size < minPlayers) return null
  const invalid = [...latest.values()].some((r) => r.accountId <= 0 || r.heroId <= 0)
  if (invalid) return null
  return [...seenAccounts.values()].sort((a, b) => a.team - b.team || a.accountId - b.accountId)
}

/**
 * Build an active-match shape from the game log lobby and the live roster so the
 * same overlay derivation can be reused. `activeRow` (optional) adds mode/region
 * details when the match also happens to be in the Watch tab feed.
 */
export interface BridgePlayer {
  heroId: number
  isMe: boolean
  isDead: boolean
}

export interface BridgeRoster {
  mySide: 'friendly' | 'enemy'
  allies: BridgePlayer[]
  enemies: BridgePlayer[]
}

/**
 * Read the newest Deadlock Mod Manager live bridge lines from a log chunk.
 * Lines look like `[PanoramaScript] [DMM-LIVE] {"v":2,"side":"friendly","players":[{"n":"..","hid":13,"me":true}]}`.
 * The two top-bar panels are fixed slots, so the local player's panel decides
 * which one is the enemy team.
 */
export function parseBridgeRoster(tail: string): BridgeRoster | null {
  const lines = tail.split(/\r?\n/)
  const newest: { friendly?: BridgePlayer[]; enemy?: BridgePlayer[] } = {}
  for (let i = lines.length - 1; i >= 0 && (!newest.friendly || !newest.enemy); i--) {
    const line = lines[i]
    const tag = line.indexOf('[DMM-LIVE] ')
    if (tag < 0) continue
    let parsed: { side?: unknown; players?: unknown }
    try {
      parsed = JSON.parse(line.slice(tag + '[DMM-LIVE] '.length))
    } catch {
      continue
    }
    const side = parsed?.side
    if (side !== 'friendly' && side !== 'enemy') continue
    if (newest[side]) continue
    const list = Array.isArray(parsed.players) ? parsed.players : []
    newest[side] = list.map((raw) => {
      const p = (raw ?? {}) as Record<string, unknown>
      return {
        heroId: Number(p.hid) || 0,
        isMe: Boolean(p.me),
        isDead: Boolean(p.dead)
      }
    })
  }
  if (!newest.friendly || !newest.enemy) return null
  const friendlyIsMine = newest.friendly.some((p) => p.isMe)
  const enemyIsMine = newest.enemy.some((p) => p.isMe)
  if (friendlyIsMine === enemyIsMine) return null
  const mySide = friendlyIsMine ? 'friendly' : 'enemy'
  const allies = newest[mySide]!
  const enemies = newest[mySide === 'friendly' ? 'enemy' : 'friendly']!
  if (allies.length < 4 || enemies.length < 4) return null
  if ([...allies, ...enemies].some((p) => p.heroId <= 0)) return null
  return { mySide, allies, enemies }
}

/** Turn bridge panels into roster rows; the local player uses the tracked account. */
export function bridgeRosterToRows(roster: BridgeRoster, myAccountId: number): LiveRosterRow[] {
  const rows: LiveRosterRow[] = []
  let entity = 1
  roster.allies.forEach((p, i) => {
    rows.push({
      tick: 1,
      entityIndex: entity++,
      team: 2,
      accountId: p.isMe ? myAccountId : 1000 + i,
      heroId: p.heroId
    })
  })
  roster.enemies.forEach((p, i) => {
    rows.push({ tick: 1, entityIndex: entity++, team: 3, accountId: 2000 + i, heroId: p.heroId })
  })
  return rows
}

export function activeMatchFromRoster(input: {
  matchId: number
  startTime: number
  roster: LiveRosterRow[]
  activeRow?: ActiveMatch | null
}): ActiveMatch {
  const { matchId, startTime, roster, activeRow } = input
  const teams = [...new Set(roster.map((r) => r.team))].sort((a, b) => a - b)
  const teamA = teams[0] ?? 2
  return {
    match_id: matchId,
    start_time: activeRow?.start_time ?? startTime,
    match_mode_parsed: activeRow?.match_mode_parsed ?? 'Unranked',
    game_mode_parsed: activeRow?.game_mode_parsed ?? 'KECitadelGameModeNormal',
    region_mode_parsed: activeRow?.region_mode_parsed ?? null,
    net_worth_team_0: activeRow?.net_worth_team_0 ?? null,
    net_worth_team_1: activeRow?.net_worth_team_1 ?? null,
    team_stats: activeRow?.team_stats,
    spectators: activeRow?.spectators ?? null,
    players: roster.map((r) => ({
      account_id: r.accountId,
      team: r.team === teamA ? 0 : 1,
      hero_id: r.heroId
    }))
  }
}

// ------------------------------------------------------- match-state tracking

/** A queue that never forms a lobby is dropped after this long (cancelled queues log nothing). */
export const QUEUE_MAX_AGE_S = 30 * 60
/** A lobby that never reaches GameInProgress (abandoned draft) is dropped after this long. */
export const PREGAME_MAX_AGE_S = 15 * 60
/** Safety net for a match whose end lines were lost to a crash. */
export const MATCH_MAX_AGE_S = 4 * 60 * 60

export interface LogMatchInfo {
  matchId: number
  lobbyCreatedSec: number | null
  gameStartedSec: number | null
}

export interface LogMatchSnapshot {
  searching: boolean
  searchingSinceSec: number | null
  match: LogMatchInfo | null
}

const LOBBY_LINE_RE = /Lobby (\d+) for Match (\d+) (created|destroyed)/
const STATE_LINE_RE = /(?:OnGameStateChanged|ChangeGameState):\s*([A-Za-z]+)\s*\((\d+)\)/

/** Parse the local `MM/DD HH:MM:SS` prefix of a Deadlock log line into Unix seconds. */
export function parseLogStampSec(line: string, nowMs = Date.now()): number | null {
  const m = /^(\d{1,2})\/(\d{1,2}) (\d{2}):(\d{2}):(\d{2})\b/.exec(line)
  if (!m) return null
  const month = Number(m[1]) - 1
  const day = Number(m[2])
  if (month < 0 || month > 11 || day < 1 || day > 31) return null
  const nowYear = new Date(nowMs).getFullYear()
  const make = (year: number): number =>
    new Date(year, month, day, Number(m[3]), Number(m[4]), Number(m[5])).getTime()
  let ms = make(nowYear)
  // A line dated near New Year read just after midnight belongs to the previous year.
  if (ms - nowMs > 24 * 60 * 60 * 1000) ms = make(nowYear - 1)
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null
}

/**
 * Incremental parser for Deadlock's `-condebug` console.log.
 * Only events anchored to a formed lobby count as a live match, so the menu's
 * brief `GameInProgress` state changes after a match are ignored.
 */
export class MatchLogTracker {
  private searchingStartedAt: number | null = null
  private active: LogMatchInfo | null = null

  reset(): void {
    this.searchingStartedAt = null
    this.active = null
  }

  applyLine(rawLine: string, nowMs = Date.now()): void {
    const line = rawLine.trim()
    if (!line) return

    if (/Send msg 9010 \(k_EMsgClientToGCStartMatchmaking\)/.test(line)) {
      this.searchingStartedAt = parseLogStampSec(line, nowMs) ?? Math.floor(nowMs / 1000)
      return
    }
    if (/CancelMatchmaking|AbandonMatchmaking|k_EMsgClientToGCStopMatchmaking/i.test(line)) {
      if (!this.active) this.searchingStartedAt = null
      return
    }

    const lobby = LOBBY_LINE_RE.exec(line)
    if (lobby) {
      const stamp = parseLogStampSec(line, nowMs)
      if (lobby[3] === 'created') {
        const matchId = Number(lobby[2])
        const keepStarted = this.active && this.active.matchId === matchId ? this.active.gameStartedSec : null
        this.active = { matchId, lobbyCreatedSec: stamp, gameStartedSec: keepStarted }
        this.searchingStartedAt = null
      } else if (this.active && this.active.matchId === Number(lobby[2])) {
        this.active = null
      }
      return
    }

    const state = STATE_LINE_RE.exec(line)
    if (!state) return
    const name = state[1]
    const stamp = parseLogStampSec(line, nowMs)
    if (name === 'GameInProgress') {
      if (this.active && this.active.gameStartedSec === null) {
        this.active.gameStartedSec = stamp
      }
      return
    }
    if (name === 'PostGame' || name === 'End') {
      if (this.active) this.active = null
    }
  }

  snapshot(nowMs = Date.now()): LogMatchSnapshot {
    const nowSec = Math.floor(nowMs / 1000)
    if (this.active) {
      const started = this.active.gameStartedSec
      const created = this.active.lobbyCreatedSec
      const age = nowSec - (created ?? started ?? nowSec)
      const tooOldPregame = started === null && created !== null && age > PREGAME_MAX_AGE_S
      const tooOldMatch = started !== null && nowSec - started > MATCH_MAX_AGE_S
      if (!tooOldPregame && !tooOldMatch) {
        return { searching: false, searchingSinceSec: null, match: { ...this.active } }
      }
    }
    if (this.searchingStartedAt !== null) {
      const age = nowSec - this.searchingStartedAt
      if (age >= -60 && age <= QUEUE_MAX_AGE_S) {
        return { searching: true, searchingSinceSec: this.searchingStartedAt, match: null }
      }
    }
    return { searching: false, searchingSinceSec: null, match: null }
  }
}
