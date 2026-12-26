import { describe, expect, it } from 'vitest'
import {
  MatchLogTracker,
  activeMatchFromRoster,
  bridgeRosterToRows,
  latestCompleteRoster,
  parseBridgeRoster,
  parseLastLobbyLine,
  type LiveRosterRow
} from '@shared/gameLog'
import { deriveLiveMatch } from '@shared/live'
import type { ActiveMatch } from '@shared/types'

const row = (tick: number, entityIndex: number, team: number, accountId: number, heroId: number): LiveRosterRow => ({
  tick,
  entityIndex,
  team,
  accountId,
  heroId
})

describe('Deadlock console.log lobby lines', () => {
  const now = new Date(2026, 11, 23, 18, 0, 0).getTime()

  it('reads a created line with its local timestamp', () => {
    const log = [
      '12/23 17:02:40 [SplitScreen] Saved user_keys.vcfg',
      '12/23 17:02:41 [Prediction] Added prediction for player slot 5 (vroh831)',
      '12/23 17:02:42 Lobby 102222634913475520 for Match 159416114 created'
    ].join('\r\n')
    const event = parseLastLobbyLine(log, now)
    expect(event).toEqual({
      lobbyId: '102222634913475520',
      matchId: 159416114,
      action: 'created',
      stampSec: Math.floor(new Date(2026, 11, 23, 17, 2, 42).getTime() / 1000)
    })
  })

  it('prefers the newest lobby line, so a destroyed lobby wins', () => {
    const log = [
      '12/23 17:02:42 Lobby 1 for Match 111 created',
      '12/23 17:45:10 Lobby 1 for Match 111 destroyed'
    ].join('\n')
    const event = parseLastLobbyLine(log, now)
    expect(event?.action).toBe('destroyed')
    expect(event?.matchId).toBe(111)
  })

  it('treats a December stamp read on January 1st as last year', () => {
    const newYear = new Date(2027, 0, 1, 0, 10, 0).getTime()
    const event = parseLastLobbyLine('12/31 23:55:00 Lobby 2 for Match 222 created', newYear)
    expect(event?.stampSec).toBe(Math.floor(new Date(2026, 11, 31, 23, 55, 0).getTime() / 1000))
  })

  it('returns null when the chunk has no lobby line', () => {
    expect(parseLastLobbyLine('nothing here\njust noise', now)).toBeNull()
  })
})

describe('console.log queue and match state fallback', () => {
  const now = new Date(2026, 11, 25, 14, 10, 0).getTime()

  it('shows searching from the matchmaking line until the queue is cancelled', () => {
    const tracker = new MatchLogTracker()
    tracker.applyLine('12/25 14:00:00 Send msg 9010 (k_EMsgClientToGCStartMatchmaking)', now)
    expect(tracker.snapshot(now)).toMatchObject({ searching: true, match: null })
    tracker.applyLine('12/25 14:00:01 Send msg 9011 (k_EMsgClientToGCStopMatchmaking)', now)
    expect(tracker.snapshot(now)).toMatchObject({ searching: false, match: null })
  })

  it('tracks queue, pregame lobby, game start and end in order', () => {
    const tracker = new MatchLogTracker()
    tracker.applyLine('12/25 14:00:00 Send msg 9010 (k_EMsgClientToGCStartMatchmaking)', now)
    expect(tracker.snapshot(now).searching).toBe(true)

    tracker.applyLine('12/25 14:00:05 Lobby 123 for Match 456 created', now)
    const pregame = tracker.snapshot(now)
    expect(pregame.searching).toBe(false)
    expect(pregame.match).toMatchObject({ matchId: 456, gameStartedSec: null })

    tracker.applyLine('12/25 14:01:00 OnGameStateChanged: GameInProgress (3)', now)
    const live = tracker.snapshot(now)
    expect(live.match?.matchId).toBe(456)
    expect(live.match?.gameStartedSec).not.toBeNull()

    tracker.applyLine('12/25 14:40:00 OnGameStateChanged: PostGame (4)', now)
    expect(tracker.snapshot(now)).toMatchObject({ searching: false, match: null })
  })

  it('drops a lobby that never starts and a stale queue', () => {
    const tracker = new MatchLogTracker()
    tracker.applyLine('12/25 14:00:05 Lobby 123 for Match 456 created', now)
    // Lobby was created more than 15 minutes ago and never reached GameInProgress.
    expect(tracker.snapshot(now + 20 * 60 * 1000).match).toBeNull()

    const queued = new MatchLogTracker()
    queued.applyLine('12/25 14:00:00 Send msg 9010 (k_EMsgClientToGCStartMatchmaking)', now)
    expect(queued.snapshot(now + 31 * 60 * 1000).searching).toBe(false)
  })
})

describe('live roster deltas', () => {
  const fullRoster = (): LiveRosterRow[] => {
    const rows: LiveRosterRow[] = []
    for (let i = 0; i < 12; i++) rows.push(row(100, i + 1, i < 6 ? 2 : 3, 1000 + i, 10 + i))
    return rows
  }

  it('accepts one complete tick', () => {
    const out = latestCompleteRoster(fullRoster())
    expect(out).toHaveLength(12)
    expect(out?.[0]).toMatchObject({ accountId: 1000, heroId: 10, team: 2 })
  })

  it('merges partial deltas with the last known hero per entity', () => {
    const rows: LiveRosterRow[] = [
      ...fullRoster(),
      // A later tick with only one changed controller must not erase the rest.
      row(105, 1, 3, 1000, 77)
    ]
    const out = latestCompleteRoster(rows)
    expect(out).toHaveLength(12)
    expect(out?.find((r) => r.accountId === 1000)).toMatchObject({ heroId: 77, team: 3, tick: 105 })
    expect(out?.find((r) => r.accountId === 1001)).toMatchObject({ heroId: 11, tick: 100 })
  })

  it('waits until every player has a locked hero', () => {
    const rows = fullRoster()
    rows[3] = row(100, 4, 2, 1003, 0)
    expect(latestCompleteRoster(rows)).toBeNull()
  })

  it('waits until enough players are known', () => {
    expect(latestCompleteRoster(fullRoster().slice(0, 7))).toBeNull()
  })
})

describe('Mod Manager live bridge lines', () => {
  const line = (side: string, players: unknown[], extra = '') =>
    `12/23 17:12:0${extra} [PanoramaScript] [DMM-LIVE] {"v":2,"side":"${side}","clock":"12:34","players":${JSON.stringify(players)}}`
  const ally = (i: number, extra: Record<string, unknown> = {}) => ({ n: `p${i}`, hid: 10 + i, hn: `Hero ${10 + i}`, me: i === 0, ...extra })
  const foe = (i: number) => ({ n: `e${i}`, hid: 30 + i, hn: `Hero ${30 + i}`, me: false })

  it('reads both panels and picks the enemy team from where the local player sits', () => {
    const log = [
      line('friendly', [0, 1, 2, 3, 4, 5].map((i) => ally(i))),
      line('enemy', [0, 1, 2, 3, 4, 5].map((i) => foe(i))),
      'trailing noise'
    ].join('\r\n')
    const roster = parseBridgeRoster(log)
    expect(roster?.mySide).toBe('friendly')
    expect(roster?.allies).toHaveLength(6)
    expect(roster?.enemies.map((p) => p.heroId)).toEqual([30, 31, 32, 33, 34, 35])
  })

  it('flips when the local player is on the enemy panel', () => {
    const log = [
      line('friendly', [0, 1, 2, 3, 4, 5].map((i) => foe(i))),
      line('enemy', [0, 1, 2, 3, 4, 5].map((i) => ally(i)))
    ].join('\n')
    const roster = parseBridgeRoster(log)
    expect(roster?.mySide).toBe('enemy')
    expect(roster?.enemies.map((p) => p.heroId)).toEqual([30, 31, 32, 33, 34, 35])
    expect(roster?.allies[0].isMe).toBe(true)
  })

  it('uses the newest line per side and ignores stale lines', () => {
    const log = [
      line('enemy', [0, 1, 2, 3, 4, 5].map((i) => foe(i)), '0'),
      line('friendly', [0, 1, 2, 3, 4, 5].map((i) => ally(i)), '0'),
      line('enemy', [0, 1, 2, 3, 4, 5].map((i) => foe(i)).map((p, i) => (i === 5 ? { ...p, hid: 99 } : p)), '9')
    ].join('\n')
    const roster = parseBridgeRoster(log)
    expect(roster?.enemies[5].heroId).toBe(99)
  })

  it('waits while a panel has no hero yet or lacks the local player', () => {
    const partial = [
      line('friendly', [0, 1, 2, 3, 4, 5].map((i) => ally(i, i === 2 ? { hid: null } : {}))),
      line('enemy', [0, 1, 2, 3, 4, 5].map((i) => foe(i)))
    ].join('\n')
    expect(parseBridgeRoster(partial)).toBeNull()
    const noMe = [
      line('friendly', [0, 1, 2, 3, 4, 5].map((i) => ally(i, { me: false }))),
      line('enemy', [0, 1, 2, 3, 4, 5].map((i) => foe(i)))
    ].join('\n')
    expect(parseBridgeRoster(noMe)).toBeNull()
    expect(parseBridgeRoster('no bridge lines here')).toBeNull()
  })

  it('turns bridge panels into a live match with the six enemies', () => {
    const log = [
      line('friendly', [0, 1, 2, 3, 4, 5].map((i) => ally(i))),
      line('enemy', [0, 1, 2, 3, 4, 5].map((i) => foe(i)))
    ].join('\n')
    const roster = parseBridgeRoster(log)!
    const rows = bridgeRosterToRows(roster, 1850778099)
    const active = activeMatchFromRoster({ matchId: 159416114, startTime: 1798026000, roster: rows })
    const heroLookup = (id: number) => ({ name: `Hero ${id}`, image: '' })
    const derived = deriveLiveMatch(active, { myAccountId: 1850778099, heroLookup, nowSec: 1798026300 })
    expect(derived?.myHeroId).toBe(10)
    expect(derived?.enemies.map((p) => p.heroId).sort((a, b) => a - b)).toEqual([30, 31, 32, 33, 34, 35])
    expect(derived?.allies).toHaveLength(6)
  })
})

describe('roster to live match', () => {
  const heroLookup = (id: number) => ({ name: `Hero ${id}`, image: `https://assets.test/hero-${id}.png` })

  it('derives my team and the six enemies from the roster', () => {
    const roster: LiveRosterRow[] = []
    for (let i = 0; i < 12; i++) roster.push(row(50, i + 1, i < 6 ? 2 : 3, 1000 + i, 10 + i))
    const active = activeMatchFromRoster({ matchId: 159416114, startTime: 1798026000, roster })
    const derived = deriveLiveMatch(active, { myAccountId: 1002, heroLookup, nowSec: 1798026300 })
    expect(derived).not.toBeNull()
    expect(derived?.matchId).toBe(159416114)
    expect(derived?.myHeroId).toBe(12)
    expect(derived?.myHeroName).toBe('Hero 12')
    expect(derived?.allies.map((p) => p.accountId).sort()).toEqual([1000, 1001, 1002, 1003, 1004, 1005])
    expect(derived?.enemies.map((p) => p.accountId).sort()).toEqual([1006, 1007, 1008, 1009, 1010, 1011])
    expect(derived?.enemies.every((p) => p.heroName.startsWith('Hero '))).toBe(true)
    expect(derived?.allies.find((p) => p.accountId === 1002)?.isMe).toBe(true)
    expect(derived?.mode).toBe('unranked')
    expect(derived?.elapsedS).toBe(300)
  })

  it('uses mode and region from the Watch tab row when the match is listed there', () => {
    const roster: LiveRosterRow[] = []
    for (let i = 0; i < 12; i++) roster.push(row(50, i + 1, i < 6 ? 2 : 3, 1000 + i, 10 + i))
    const activeRow = {
      match_id: 159416114,
      start_time: 1798026100,
      match_mode_parsed: 'Ranked',
      game_mode_parsed: 'KECitadelGameModeNormal',
      region_mode_parsed: 'europe',
      players: []
    } satisfies ActiveMatch
    const active = activeMatchFromRoster({ matchId: 159416114, startTime: 1798026000, roster, activeRow })
    const derived = deriveLiveMatch(active, { myAccountId: 1006, heroLookup, nowSec: 1798026400 })
    expect(derived?.mode).toBe('ranked')
    expect(derived?.region).toBe('Europe')
    expect(derived?.startTime).toBe(1798026100)
    expect(derived?.myTeam).toBe(1)
    expect(derived?.allies.map((p) => p.accountId).sort()).toEqual([1006, 1007, 1008, 1009, 1010, 1011])
  })
})
