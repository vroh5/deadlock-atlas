import { describe, expect, it } from 'vitest'
import { COUNTER_ITEMS, rankTeamCounters, resolveCounterHero } from '../src/shared/counterItems'
import {
  LIVE_POLL_MS,
  buildDemoMatch,
  deriveLiveMatch,
  liveModeLabel,
  trackerEnemyNames
} from '../src/lib/liveTracker'
import type { ActiveMatch, HeroAsset } from '../src/lib/deadlockApi'

function hero(id: number, name: string): HeroAsset {
  return { id, name, role: '', image: '', card: '', hue: 0 }
}

const HEROES = new Map<number, HeroAsset>([
  [1, hero(1, 'Haze')],
  [2, hero(2, 'Calico')],
  [3, hero(3, 'Bebop')],
  [4, hero(4, 'Seven')],
  [5, hero(5, 'Abrams')],
  [6, hero(6, 'Wraith')],
  [7, hero(7, 'Kelvin')],
  [8, hero(8, 'Shiv')],
  [9, hero(9, 'Not A Real Hero')]
])

const START = 1_700_000_000

function activeMatch(overrides: Partial<ActiveMatch> = {}): ActiveMatch {
  return {
    match_id: 42,
    start_time: START,
    match_mode_parsed: 'Ranked',
    game_mode_parsed: 'Normal',
    region_mode_parsed: 'europe',
    players: [
      { account_id: 100, team: 0, hero_id: 1 },
      { account_id: 101, team: 0, hero_id: 2 },
      { account_id: 200, team: 1, hero_id: 3 },
      { account_id: 201, team: 1, hero_id: 4 },
      { account_id: 202, team: 1, hero_id: 5 },
      { account_id: 203, team: 1, hero_id: 6 },
      { account_id: 204, team: 1, hero_id: 7 },
      { account_id: 205, team: 1, hero_id: 8 }
    ],
    ...overrides
  }
}

describe('liveTracker', () => {
  it('detects the opposing lineup for the tracked player and ignores allies and unknown heroes', () => {
    const view = deriveLiveMatch(activeMatch(), 100, HEROES, COUNTER_ITEMS, START + 725)

    expect(view).not.toBeNull()
    expect(view?.matchId).toBe(42)
    expect(view?.elapsedS).toBe(725)
    expect(view?.modeLabel).toBe('Ranked')
    expect(view?.region).toBe('Europe')
    expect(view?.myHeroName).toBe('Haze')
    expect(view?.enemies.map((enemy) => enemy.heroName)).toEqual([
      'Bebop',
      'Seven',
      'Abrams',
      'Wraith',
      'Kelvin',
      'Shiv'
    ])
    expect(view?.enemies.some((enemy) => enemy.heroName === 'Calico')).toBe(false)
  })

  it('flips teams when the tracked player is on Team 1', () => {
    const view = deriveLiveMatch(activeMatch(), 200, HEROES, COUNTER_ITEMS, START + 60)

    expect(view?.myTeam).toBe(1)
    expect(view?.myHeroName).toBe('Bebop')
    expect(view?.enemies.map((enemy) => enemy.heroName)).toEqual(['Haze', 'Calico'])
  })

  it('returns null when the tracked account is not in the match', () => {
    expect(deriveLiveMatch(activeMatch(), 999, HEROES, COUNTER_ITEMS, START)).toBeNull()
  })

  it('handles team_parsed values and skips enemies missing from the counter sheet', () => {
    const match = activeMatch({
      players: [
        { account_id: 100, team_parsed: 'Team0', hero_id: 1 },
        { account_id: 200, team_parsed: 'Team1', hero_id: 3 },
        { account_id: 201, team_parsed: 'Team1', hero_id: 9 },
        { account_id: 202, team_parsed: 'Team1', hero_id: null }
      ]
    })
    const view = deriveLiveMatch(match, 100, HEROES, COUNTER_ITEMS, START)

    expect(view?.myTeam).toBe(0)
    expect(view?.enemies.map((enemy) => enemy.heroName)).toEqual(['Bebop'])
  })

  it('labels Street Brawl and other mode strings', () => {
    expect(liveModeLabel(activeMatch({ game_mode_parsed: 'KECitadelGameModeStreetBrawl' }))).toBe(
      'Street Brawl'
    )
    expect(liveModeLabel(activeMatch({ match_mode_parsed: 'Unranked' }))).toBe('Unranked')
    expect(liveModeLabel(activeMatch({ match_mode_parsed: 'Ranked' }))).toBe('Ranked')
  })

  it('builds a demo match whose enemy lineup produces counter items from the bundled data', () => {
    const demo = buildDemoMatch(COUNTER_ITEMS, START)
    const enemies = trackerEnemyNames(demo, COUNTER_ITEMS)
    const ranked = rankTeamCounters(enemies, null, COUNTER_ITEMS)

    expect(demo.modeLabel).toBe('Ranked')
    expect(enemies.length).toBe(6)
    expect(enemies.every((name) => resolveCounterHero(name, COUNTER_ITEMS) === name)).toBe(true)
    expect(enemies).toContain('Bebop')
    expect(ranked.length).toBeGreaterThan(0)
    expect(ranked[0].count).toBeGreaterThan(0)
    expect(ranked[0].count).toBeLessThanOrEqual(enemies.length)
  })

  it('polls the live feed on a short interval', () => {
    expect(LIVE_POLL_MS).toBeLessThanOrEqual(30_000)
  })
})
