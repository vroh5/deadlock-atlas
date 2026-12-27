import { describe, expect, it } from 'vitest'
import {
  computeWrapped2026,
  filterMatches2026,
  YEAR_2026_START_UNIX
} from '../src/lib/wrappedStats'
import type { HeroAsset, RawMatchHistoryRow } from '../src/lib/deadlockApi'

const HEROES = new Map<number, HeroAsset>([
  [1, { id: 1, name: 'Infernus', role: 'Burner', image: '', card: '', hue: 60 }],
  [2, { id: 2, name: 'Abrams', role: 'Brawler', image: '', card: '', hue: 107 }],
  [3, { id: 3, name: 'Haze', role: 'Assassin', image: '', card: '', hue: 154 }]
])

function makeMatch(overrides: Partial<RawMatchHistoryRow>): RawMatchHistoryRow {
  return {
    account_id: 1850778099,
    match_id: 100,
    hero_id: 1,
    start_time: YEAR_2026_START_UNIX + 3600,
    game_mode: 1,
    match_mode: 4,
    player_match_outcome: 1,
    player_kills: 8,
    player_deaths: 2,
    player_assists: 10,
    net_worth: 32000,
    match_duration_s: 1800,
    ...overrides
  }
}

describe('wrappedStats', () => {
  it('filters strictly to 2026 UTC and valid win/loss outcomes', () => {
    const rows = [
      makeMatch({ match_id: 1, start_time: YEAR_2026_START_UNIX - 10 }), // 2025
      makeMatch({ match_id: 2, player_match_outcome: 0 }), // invalid
      makeMatch({ match_id: 3, player_match_outcome: 5 }), // not scored
      makeMatch({ match_id: 4, start_time: YEAR_2026_START_UNIX + 100, player_match_outcome: 1 }),
      makeMatch({ match_id: 5, start_time: YEAR_2026_START_UNIX + 200, player_match_outcome: 2 })
    ]
    const filtered = filterMatches2026(rows)
    expect(filtered.map((r) => r.match_id)).toEqual([4, 5])
  })

  it('returns null when there are no valid 2026 matches', () => {
    const rows = [makeMatch({ start_time: YEAR_2026_START_UNIX - 86400 })]
    expect(computeWrapped2026(rows, HEROES, null)).toBeNull()
  })

  it('computes win streak, top heroes, busiest month, best match, and title', () => {
    const marchStart = Math.floor(Date.UTC(2026, 2, 10, 12, 0, 0) / 1000)
    const rows: RawMatchHistoryRow[] = [
      makeMatch({ match_id: 1, start_time: marchStart, hero_id: 1, player_match_outcome: 1 }),
      makeMatch({ match_id: 2, start_time: marchStart + 2000, hero_id: 1, player_match_outcome: 1 }),
      makeMatch({ match_id: 3, start_time: marchStart + 4000, hero_id: 1, player_match_outcome: 1, player_kills: 15, player_deaths: 1, player_assists: 12 }),
      makeMatch({ match_id: 4, start_time: marchStart + 6000, hero_id: 2, player_match_outcome: 2, game_mode: 4 }),
      makeMatch({ match_id: 5, start_time: marchStart + 8000, hero_id: 3, player_match_outcome: 1, match_mode: 1 })
    ]

    const wrapped = computeWrapped2026(rows, HEROES, null)
    expect(wrapped).not.toBeNull()
    expect(wrapped!.totalMatches).toBe(5)
    expect(wrapped!.wins).toBe(4)
    expect(wrapped!.losses).toBe(1)
    expect(wrapped!.longestWinStreak).toBe(3)
    expect(wrapped!.mainHero?.name).toBe('Infernus')
    expect(wrapped!.bestMatch?.matchId).toBe(3)
    expect(wrapped!.busiestMonth?.monthName).toBe('March')
    expect(wrapped!.includedModes).toEqual(['Ranked', 'Unranked', 'Street Brawl'])
    expect(wrapped!.hoursPlayed).toBeCloseTo(2.5, 4)
  })
})
