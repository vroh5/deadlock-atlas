import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { ActiveMatch } from '@shared/types'
import {
  deriveLiveMatch,
  modeFromActive,
  modeLabelFromActive,
  rankHints,
  recentForm,
  regionLabel,
  winRate,
  type HeroLookup,
  type RawHintInput
} from '@shared/live'

// Trimmed snapshot of three real rows from /v1/matches/active (see fixtures/README notes in tests/fixtures).
const fixtures = JSON.parse(
  readFileSync(new URL('./fixtures/active-sample.json', import.meta.url), 'utf8')
) as ActiveMatch[]

const ranked = fixtures.find((m) => m.match_id === 159342579)!
const brawl = fixtures.find((m) => m.match_id === 159343462)!
const unranked = fixtures.find((m) => m.match_id === 159341449)!

const heroLookup: HeroLookup = (id) => ({ name: `Hero ${id}`, image: `https://assets.test/hero-${id}.png` })

const TEAM0 = [91484677, 123795813, 768204484, 237434782, 838106635, 86099180]
const TEAM1 = [909017202, 1879933144, 491106357, 1742834852, 86130192, 1864760659]

describe('mode and region helpers', () => {
  it('classifies fixture matches', () => {
    expect(modeFromActive(ranked)).toBe('ranked')
    expect(modeLabelFromActive(ranked)).toBe('Ranked')
    expect(regionLabel(ranked)).toBe('Rest of World')

    expect(modeFromActive(brawl)).toBe('brawl')
    expect(modeLabelFromActive(brawl)).toBe('Street Brawl')
    expect(regionLabel(brawl)).toBe('Rest of World')

    expect(modeFromActive(unranked)).toBe('unranked')
    expect(modeLabelFromActive(unranked)).toBe('Unranked')
  })

  it('labels every known region and falls back gracefully', () => {
    const at = (region: string): string => regionLabel({ ...ranked, region_mode_parsed: region })
    expect(at('se_asia')).toBe('SE Asia')
    expect(at('europe')).toBe('Europe')
    expect(at('s_america')).toBe('South America')
    expect(at('russia')).toBe('Russia')
    expect(at('oceania')).toBe('Oceania')
    expect(at('row')).toBe('Rest of World')
    expect(at('EUROPE')).toBe('Europe')
    expect(at('mars')).toBe('Mars')
    expect(at('')).toBe('Unknown region')
  })

  it('splits camel-cased variant mode labels', () => {
    const variant: ActiveMatch = { ...ranked, match_mode_parsed: 'RankedDuo' }
    expect(modeFromActive(variant)).toBe('ranked')
    expect(modeLabelFromActive(variant)).toBe('Ranked Duo')
    expect(modeLabelFromActive({ ...ranked, match_mode_parsed: null, game_mode_parsed: null })).toBe('Unranked')
  })

  it('computes win rate safely', () => {
    expect(winRate(0, 0)).toBe(0)
    expect(winRate(3, 4)).toBe(75)
    expect(winRate(0, -2)).toBe(0)
  })
})

describe('deriveLiveMatch', () => {
  it('derives a ranked match for a Team 0 player', () => {
    const d = deriveLiveMatch(ranked, {
      myAccountId: 91484677,
      nowSec: ranked.start_time + 754,
      heroLookup
    })!

    expect(d.matchId).toBe(159342579)
    expect(d.startTime).toBe(ranked.start_time)
    expect(d.elapsedS).toBe(754)
    expect(d.mode).toBe('ranked')
    expect(d.modeLabel).toBe('Ranked')
    expect(d.region).toBe('Rest of World')

    expect(d.myHeroId).toBe(11)
    expect(d.myHeroName).toBe('Hero 11')
    expect(d.myHeroImage).toBe('https://assets.test/hero-11.png')
    expect(d.myTeam).toBe(0)

    expect(d.allies).toHaveLength(6)
    expect(d.enemies).toHaveLength(6)
    expect(d.allies[0]).toMatchObject({ accountId: 91484677, heroId: 11, isMe: true, abandoned: false })
    expect(d.allies.filter((p) => p.isMe)).toHaveLength(1)
    expect(d.enemies.every((p) => !p.isMe)).toBe(true)
    expect(d.allies.map((p) => p.accountId).sort()).toEqual([...TEAM0].sort())
    expect(d.enemies.map((p) => p.accountId).sort()).toEqual([...TEAM1].sort())

    expect(d.myTeamSouls).toBe(60495)
    expect(d.enemyTeamSouls).toBe(68209)
    expect(d.lead).toBe(-7714)
    expect(d.brawl).toBeNull()
    expect(d.spectators).toBe(22)
  })

  it('flips the perspective for a Team 1 player and puts them first in the lineup', () => {
    const d = deriveLiveMatch(ranked, {
      myAccountId: 909017202,
      nowSec: ranked.start_time + 30,
      heroLookup
    })!

    expect(d.myTeam).toBe(1)
    expect(d.myHeroId).toBe(63)
    expect(d.allies[0]).toMatchObject({ accountId: 909017202, isMe: true })
    expect(d.allies.map((p) => p.accountId).sort()).toEqual([...TEAM1].sort())
    expect(d.enemies.map((p) => p.accountId).sort()).toEqual([...TEAM0].sort())
    expect(d.myTeamSouls).toBe(68209)
    expect(d.enemyTeamSouls).toBe(60495)
    expect(d.lead).toBe(7714)
    expect(d.brawl).toBeNull()
  })

  it('derives Street Brawl scores from the tracked team perspective', () => {
    const ally = deriveLiveMatch(brawl, { myAccountId: 122168902, nowSec: brawl.start_time, heroLookup })!
    expect(ally.mode).toBe('brawl')
    expect(ally.modeLabel).toBe('Street Brawl')
    expect(ally.allies).toHaveLength(4)
    expect(ally.enemies).toHaveLength(4)
    expect(ally.brawl).toEqual({ mine: 2, theirs: 0 })

    const enemySide = deriveLiveMatch(brawl, { myAccountId: 428420192, nowSec: brawl.start_time, heroLookup })!
    expect(enemySide.myTeam).toBe(1)
    expect(enemySide.allies).toHaveLength(4)
    expect(enemySide.enemies).toHaveLength(4)
    expect(enemySide.brawl).toEqual({ mine: 0, theirs: 2 })
  })

  it('handles unranked normal matches', () => {
    const d = deriveLiveMatch(unranked, { myAccountId: 190267879, nowSec: unranked.start_time + 5, heroLookup })!
    expect(d.mode).toBe('unranked')
    expect(d.modeLabel).toBe('Unranked')
    expect(d.myTeamSouls).toBe(75865)
    expect(d.enemyTeamSouls).toBe(78919)
    expect(d.lead).toBe(-3054)
    expect(d.brawl).toBeNull()
  })

  it('returns null when the account is not in the lobby', () => {
    expect(deriveLiveMatch(ranked, { myAccountId: 1, nowSec: ranked.start_time, heroLookup })).toBeNull()
  })

  it('clamps elapsed time to zero before the match start', () => {
    const d = deriveLiveMatch(ranked, {
      myAccountId: 91484677,
      nowSec: ranked.start_time - 120,
      heroLookup
    })!
    expect(d.elapsedS).toBe(0)
  })

  it('falls back gracefully when hero assets are unknown', () => {
    const d = deriveLiveMatch(ranked, { myAccountId: 91484677, nowSec: ranked.start_time, heroLookup: () => undefined })!
    expect(d.myHeroName).toBe('Hero 11')
    expect(d.myHeroImage).toBe('')
    // Lineups are ordered by account id (tracked player first).
    expect(d.allies[1]).toMatchObject({ accountId: 86099180, heroId: 35, heroName: 'Hero 35', heroImage: '' })
    expect(d.allies.find((p) => p.accountId === 123795813)).toMatchObject({
      heroId: 14,
      heroName: 'Hero 14',
      heroImage: ''
    })
  })

  it('passes abandoned flags through to lineup players', () => {
    const withAbandon = structuredClone(ranked)
    withAbandon.players[1].abandoned = true // teammate 123795813 on Team 0
    const d = deriveLiveMatch(withAbandon, { myAccountId: 91484677, nowSec: ranked.start_time, heroLookup })!
    const mate = d.allies.find((p) => p.accountId === 123795813)!
    expect(mate.abandoned).toBe(true)
    expect(d.allies.find((p) => p.isMe)!.abandoned).toBe(false)
  })

  it('falls back to team_parsed when numeric team is absent', () => {
    const parsedOnly = structuredClone(ranked)
    for (const p of parsedOnly.players) {
      p.team = undefined
    }
    const d = deriveLiveMatch(parsedOnly, { myAccountId: 909017202, nowSec: ranked.start_time, heroLookup })!
    expect(d.myTeam).toBe(1)
    expect(d.allies).toHaveLength(6)
    expect(d.enemies).toHaveLength(6)
  })

  it('reports zero souls when net worth is missing everywhere', () => {
    const noSouls: ActiveMatch = {
      ...ranked,
      net_worth_team_0: null,
      net_worth_team_1: null,
      team_stats: undefined
    }
    const d = deriveLiveMatch(noSouls, { myAccountId: 91484677, nowSec: ranked.start_time, heroLookup })!
    expect(d.myTeamSouls).toBe(0)
    expect(d.enemyTeamSouls).toBe(0)
    expect(d.lead).toBe(0)
  })

  it('ignores leftover brawl scores in non-brawl modes', () => {
    const withBrawlStats: ActiveMatch = structuredClone(unranked)
    withBrawlStats.team_stats = [
      { team: 0, net_worth: 75865, brawl_score: 3 },
      { team: 1, net_worth: 78919, brawl_score: 1 }
    ]
    const d = deriveLiveMatch(withBrawlStats, {
      myAccountId: 190267879,
      nowSec: unranked.start_time,
      heroLookup
    })!
    expect(d.mode).toBe('unranked')
    expect(d.brawl).toBeNull()
  })

  it('handles a match with no players array safely', () => {
    const empty: ActiveMatch = { ...ranked, players: [] }
    expect(deriveLiveMatch(empty, { myAccountId: 91484677, heroLookup })).toBeNull()
  })
})

describe('rankHints', () => {
  const item = (id: number, wr: number, matches: number) => ({
    id,
    name: `Item ${id}`,
    image: `https://assets.test/item-${id}.png`,
    winRate: wr,
    matches
  })

  const raw = (over: Partial<RawHintInput> & Pick<RawHintInput, 'enemyHeroId'>): RawHintInput => ({
    enemyName: `Enemy ${over.enemyHeroId}`,
    enemyImage: `https://assets.test/hero-${over.enemyHeroId}.png`,
    enemyWins: null,
    enemyMatches: 0,
    items: [],
    ...over
  })

  it('orders enemies by threat score (win rate with a sample-size bonus)', () => {
    const hints = rankHints([
      raw({ enemyHeroId: 1, enemyWins: 30, enemyMatches: 60 }), // 50.0% + 0.78
      raw({ enemyHeroId: 2, enemyWins: 20, enemyMatches: 30 }), // 66.7% + 0.48
      raw({ enemyHeroId: 3, enemyWins: 55, enemyMatches: 100 }) // 55.0% + 1.00
    ])
    expect(hints.map((h) => h.enemyHeroId)).toEqual([2, 3, 1])
    expect(hints[0].enemyWinRate).toBeCloseTo((20 / 30) * 100, 5)
    expect(hints[0].enemyMatches).toBe(30)
    expect(hints[0].items).toEqual([])
    expect(hints[0]).not.toHaveProperty('_score')
  })

  it('keeps an enemy when it is dangerous or has usable item tips', () => {
    const hints = rankHints([
      raw({ enemyHeroId: 10, enemyWins: 45, enemyMatches: 100 }), // 45% and no items -> dropped
      raw({ enemyHeroId: 11, enemyWins: 50, enemyMatches: 100 }), // exactly 50% -> kept
      raw({ enemyHeroId: 12, enemyWins: 45, enemyMatches: 100, items: [item(1, 55, 40)] }), // tips -> kept
      raw({ enemyHeroId: 13, enemyWins: 45, enemyMatches: 100, items: [item(2, 55, 10)] }), // tip sample too small -> dropped
      raw({ enemyHeroId: 14, enemyWins: 45, enemyMatches: 100, items: [item(3, 0, 100)] }) // zero win rate tip -> dropped
    ])
    const ids = hints.map((h) => h.enemyHeroId)
    expect(ids).toContain(11)
    expect(ids).toContain(12)
    expect(ids).not.toContain(10)
    expect(ids).not.toContain(13)
    expect(ids).not.toContain(14)
  })

  it('classifies threat levels from the enemy hero win rate', () => {
    const hints = rankHints([
      raw({ enemyHeroId: 21, enemyWins: 54, enemyMatches: 100 }),
      raw({ enemyHeroId: 22, enemyWins: 51, enemyMatches: 100 }), // 51% -> medium
      raw({ enemyHeroId: 23, enemyWins: 50, enemyMatches: 100 }), // 50% -> low
      raw({ enemyHeroId: 24, enemyWins: null, enemyMatches: 0, items: [item(1, 52, 30)] })
    ], 10)
    const byId = new Map(hints.map((h) => [h.enemyHeroId, h]))
    expect(byId.get(21)?.threat).toBe('high')
    expect(byId.get(22)?.threat).toBe('medium')
    expect(byId.get(23)?.threat).toBe('low')
    expect(byId.get(24)?.threat).toBe('low')
    expect(byId.get(24)?.enemyWinRate).toBeNull()
  })

  it('sorts item suggestions by win rate then sample size and keeps at most two', () => {
    const hints = rankHints([
      raw({
        enemyHeroId: 30,
        enemyWins: 60,
        enemyMatches: 100,
        items: [item(1, 54, 50), item(2, 57, 20), item(3, 57, 80), item(4, 50, 200)]
      })
    ])
    expect(hints[0].items.map((i) => i.id)).toEqual([3, 2])
    expect(hints[0].items[0]).toMatchObject({ name: 'Item 3', image: 'https://assets.test/item-3.png' })
  })

  it('applies the default limit of three and honours a custom limit', () => {
    const many = Array.from({ length: 6 }, (_, i) =>
      raw({ enemyHeroId: 40 + i, enemyWins: 60 - i, enemyMatches: 100 })
    )
    expect(rankHints(many)).toHaveLength(3)
    expect(rankHints(many, 1)).toHaveLength(1)
    expect(rankHints(many, 10).map((h) => h.enemyHeroId)).toEqual([40, 41, 42, 43, 44, 45])
    expect(rankHints([])).toEqual([])
  })
})

describe('recentForm', () => {
  it('maps outcomes to W/L and skips draws and unknown results', () => {
    const rows = [
      { player_match_outcome: 1 },
      { player_match_outcome: 0 }, // invalid
      { player_match_outcome: 2 },
      { player_match_outcome: 3 }, // penalized
      { player_match_outcome: 4 }, // penalized party
      { player_match_outcome: 5 }, // not scored
      { player_match_outcome: null },
      { player_match_outcome: 1 }
    ]
    expect(recentForm(rows)).toEqual(['W', 'L', 'W'])
  })

  it('stops at the requested limit', () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({ player_match_outcome: i % 2 === 0 ? 1 : 2 }))
    expect(recentForm(rows, 8)).toHaveLength(8)
    expect(recentForm(rows, 2)).toEqual(['W', 'L'])
    expect(recentForm(rows, 0)).toEqual([])
  })

  it('ignores the raw match_result field and empty input', () => {
    expect(recentForm([{ match_result: 1 }, { match_result: 0 }])).toEqual([])
    expect(recentForm([])).toEqual([])
  })
})
