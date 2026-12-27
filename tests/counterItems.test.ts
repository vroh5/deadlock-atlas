import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  BEST_ITEMS_COUNT,
  COUNTER_CATEGORY_NAMES,
  COUNTER_HEROES,
  COUNTER_ITEMS,
  DEMO_HEROES,
  MAX_ENEMY_PICKS,
  assetSlug,
  categoriesForItem,
  categoryColorForItem,
  collectHeroCounterItemNames,
  counterAttribution,
  filterCounterHeroesByRole,
  formatCounterUpdated,
  getHeroCounterItems,
  getMatchupBreakdown,
  heroPortraitSrc,
  heroRingColor,
  itemIconSrc,
  liveCounterEnemies,
  normalizeCounterData,
  normalizeEnemySelection,
  rankByEnemyCounters,
  rankTeamCounters,
  resolveCounterFileUpgrade,
  resolveCounterHero,
  searchCounterHeroes,
  type CounterItemsData
} from '@shared/counterItems'
import { CounterOverlay } from '@/overlay/CounterPopup'

const SAMPLE: CounterItemsData = {
  source: 'example.com',
  updated: '2026-11',
  categoryColors: { A: 'purple', B: 'green' },
  heroes: {
    H1: [
      { item: 'P', reason: 'P note' },
      { item: 'A', reason: 'A note' },
      { item: 'B', reason: 'B note' }
    ],
    H2: ['Q', 'E', 'F'],
    H3: ['R', 'Q', 'S', 'T', 'U']
  },
  categories: {
    A: ['P', 'Q'],
    B: ['R', 'S']
  }
}

const count = (html: string, needle: string): number => html.split(needle).length - 1

describe('counter-items.json data', () => {
  it('loads the 44 heroes with ordered items matching deadlockitembuilder.com and one-line reasons', () => {
    expect(COUNTER_HEROES).toHaveLength(44)
    for (const hero of COUNTER_HEROES) {
      const items = getHeroCounterItems(hero)
      expect(items.length).toBeGreaterThanOrEqual(6)
      expect(new Set(items.map((entry) => entry.item)).size).toBe(items.length)
      for (const entry of items) {
        expect(entry.item.length).toBeGreaterThan(0)
        expect(entry.reason.length).toBeGreaterThan(0)
        expect(entry.reason).not.toContain('\n')
      }
    }
  })

  it('provides real v2 matchup profiles, stages, and guidance with zero sample placeholders', () => {
    expect(COUNTER_ITEMS.version).toBe(3)
    const validRoles = new Set(['Frontline', 'Gun Carry', 'Spirit Carry', 'Pick', 'Support'])
    for (const hero of COUNTER_HEROES) {
      const profile = COUNTER_ITEMS.heroProfiles?.[hero]
      expect(profile, `${hero} has heroProfile`).toBeDefined()
      expect(validRoles.has(profile!.role), `${hero} role ${profile!.role}`).toBe(true)
      expect((profile!.quickAnswer ?? '').length).toBeGreaterThan(20)
      expect(profile!.buyFirst.length).toBeGreaterThanOrEqual(2)
      expect(profile!.threats.length).toBeGreaterThanOrEqual(2)
      expect(COUNTER_ITEMS.playerHeroes?.[hero]?.defaultBuildFocus).toMatch(/^(weapon|spirit|hybrid)$/)

      const items = getHeroCounterItems(hero)
      expect(items.length).toBeGreaterThanOrEqual(5)
      for (const entry of items) {
        expect(entry.reason).not.toContain('Sample note')
        expect(entry.whenToBuy.length).toBeGreaterThan(15)
        expect(entry.howToUse.length).toBeGreaterThan(15)
        expect(['lane', 'mid', 'late']).toContain(entry.stage)
      }
    }
    expect(COUNTER_ITEMS.note ?? '').not.toContain('Sample data')
    expect(COUNTER_ITEMS.source).toBe('deadlockitembuilder.com')
    expect(counterAttribution()).toBe('Data: deadlockitembuilder.com, Dec 2026')
  })

  it('keeps the listed priority order and exact Lane/Mid/Late stage mapping from deadlockitembuilder.com', () => {
    expect(getHeroCounterItems('Abrams').map(({ item, position, stage, alt }) => ({ item, position, stage, alt }))).toEqual([
      { item: 'Rebuttal', position: 0, stage: 'lane', alt: false },
      { item: 'Reactive Barrier', position: 1, stage: 'lane', alt: false },
      { item: 'Toxic Bullets', position: 2, stage: 'mid', alt: false },
      { item: 'Decay', position: 3, stage: 'mid', alt: false },
      { item: 'Healbane', position: 4, stage: 'lane', alt: true },
      { item: 'Spirit Burn', position: 5, stage: 'late', alt: true },
      { item: 'Warp Stone', position: 6, stage: 'mid', alt: true },
      { item: 'Juggernaut', position: 7, stage: 'late', alt: true }
    ])
    const hazeStages = getMatchupBreakdown('Haze')!.stages
    expect(hazeStages.lane.map((e) => e.item)).toEqual(['Rusted Barrel', 'Return Fire', 'Reactive Barrier'])
    expect(hazeStages.mid.map((e) => e.item)).toEqual(['Metal Skin', 'Dispel Magic', 'Knockdown', 'Disarming Hex'])
    expect(hazeStages.late.map((e) => e.item)).toEqual(['Indomitable', 'Plated Armor'])
  })

  it('has 13 categories, every item in at least one, and a tile colour for each item', () => {
    expect(COUNTER_CATEGORY_NAMES).toHaveLength(13)
    const categoryItems = new Set(Object.values(COUNTER_ITEMS.categories).flat())
    for (const name of collectHeroCounterItemNames()) {
      expect(categoryItems.has(name), `${name} has a category`).toBe(true)
      expect(['purple', 'green']).toContain(categoryColorForItem(name))
      expect(categoriesForItem(name).length).toBeGreaterThan(0)
    }
    expect(categoryColorForItem('Silence Wave')).toBe('purple')
    expect(categoryColorForItem('Spirit Resilience')).toBe('green')
    expect(categoryColorForItem('Cursed Relic')).toBe('purple')
    expect(categoryColorForItem('Spellbreaker')).toBe('green')
    expect(categoryColorForItem('Slowing Hex')).toBe('purple')
    expect(categoryColorForItem('Dispel Magic')).toBe('green')
  })

  it('accepts string-only item lists with a placeholder reason and drops duplicates', () => {
    const data = normalizeCounterData({
      source: 'my-notes',
      heroes: { Test: ['Alpha', { item: 'Beta', reason: '  My reason  ' }, 'alpha', ''] }
    })
    expect(data.heroes.Test).toEqual([
      { item: 'Alpha', reason: expect.stringContaining('Sample note') },
      { item: 'Beta', reason: 'My reason' }
    ])
    expect(data.source).toBe('my-notes')
  })

  it('falls back cleanly when the edited file is not usable', () => {
    expect(normalizeCounterData(null, COUNTER_ITEMS).heroes).toEqual(COUNTER_ITEMS.heroes)
    expect(normalizeCounterData({ heroes: { A: [] } }, COUNTER_ITEMS).heroes).toEqual(COUNTER_ITEMS.heroes)
    expect(normalizeCounterData('not json object').source).toBe('local')
  })

  it('builds placeholder asset paths and ring colours that match the picture', () => {
    expect(assetSlug('Mo & Krill')).toBe('mo-krill')
    expect(assetSlug('Grey Talon')).toBe('grey-talon')
    expect(heroPortraitSrc('Calico')).toBe('assets/heroes/calico.webp')
    expect(itemIconSrc('Slowing Hex')).toBe('assets/items/slowing-hex.webp')
    expect(heroRingColor('Calico')).toBe('#c9783a')
    expect(heroRingColor('Mina')).toBe('#c1527a')
    expect(heroRingColor('Yamato')).toBe('#3f6fc0')
  })

  it('resolves hero names ignoring case and extra spaces', () => {
    expect(resolveCounterHero('WARDEN')).toBe('Warden')
    expect(resolveCounterHero('  mo  &  krill ')).toBe('Mo & Krill')
    expect(resolveCounterHero('Not A Hero')).toBeNull()
  })

  it('accepts case-insensitive hero picks without duplicates, up to six', () => {
    expect(normalizeEnemySelection(['ABRAMS', 'Abrams', 'nope', 'haze'])).toEqual(['Abrams', 'Haze'])
    expect(MAX_ENEMY_PICKS).toBe(6)
    expect(normalizeEnemySelection(['Abrams', 'Haze', 'Baba', 'Ivy', 'Kelvin', 'Lash', 'Wraith'])).toHaveLength(6)
  })

  it('searches heroes case-insensitively and keeps JSON order', () => {
    expect(searchCounterHeroes('HAZE')).toEqual(['Haze'])
    expect(searchCounterHeroes('  krill ')).toEqual(['Mo & Krill'])
    expect(searchCounterHeroes('')).toHaveLength(44)
  })
})

describe('live enemy tracking', () => {
  it('maps live lineup names to counter-sheet heroes, dedupes and skips unknowns', () => {
    expect(
      liveCounterEnemies([
        { heroName: 'calico' },
        { heroName: 'Haze' },
        { heroName: 'Unknown' },
        { heroName: 'CALICO' },
        { heroName: '  mo  &  krill ' },
        'Yamato'
      ])
    ).toEqual(['Calico', 'Haze', 'Mo & Krill', 'Yamato'])
    expect(liveCounterEnemies([])).toEqual([])
    expect(liveCounterEnemies(null)).toEqual([])
  })

  it('keeps at most six live enemies', () => {
    const all = COUNTER_HEROES.slice(0, 8).map((heroName) => ({ heroName }))
    expect(liveCounterEnemies(all)).toHaveLength(MAX_ENEMY_PICKS)
  })
})

describe('category filter', () => {
  it('keeps original priority positions when items are filtered out', () => {
    expect(
      getHeroCounterItems('Abrams', ['Healing']).map(({ item, position }) => ({
        item,
        position
      }))
    ).toEqual([
      { item: 'Toxic Bullets', position: 2 },
      { item: 'Decay', position: 3 },
      { item: 'Healbane', position: 4 },
      { item: 'Spirit Burn', position: 5 }
    ])
  })

  it('treats an empty or missing category list as all categories', () => {
    expect(getHeroCounterItems('Abrams', [])).toHaveLength(8)
    expect(getHeroCounterItems('Abrams', null)).toHaveLength(8)
  })

  it('only ranks items inside the active categories', () => {
    const ranked = rankTeamCounters(['Abrams', 'Baba'], ['Healing'])
    expect(ranked.map((entry) => entry.item)).toEqual([
      'Decay',
      'Toxic Bullets',
      'Healbane',
      'Spirit Burn'
    ])
    expect(ranked[0].heroes).toEqual(['Abrams', 'Baba'])
  })
})

describe('team ranking', () => {
  it('reproduces the deadlockitembuilder.com order for Calico, Mina and Yamato', () => {
    const ranked = rankTeamCounters(DEMO_HEROES)
    expect(ranked.slice(0, BEST_ITEMS_COUNT).map((entry) => ({
      item: entry.item,
      count: entry.count,
      avg: Number(entry.averagePriority.toFixed(3)),
      color: entry.color
    }))).toEqual([
      { item: 'Silence Wave', count: 3, avg: 1.667, color: 'purple' },
      { item: 'Spirit Resilience', count: 3, avg: 2.333, color: 'green' },
      { item: 'Cursed Relic', count: 3, avg: 2.667, color: 'purple' },
      { item: 'Slowing Hex', count: 3, avg: 3.333, color: 'purple' },
      { item: 'Spellbreaker', count: 3, avg: 3.333, color: 'green' },
      { item: 'Spirit Sap', count: 3, avg: 8, color: 'purple' }
    ])
    expect(ranked[0].heroes).toEqual(['Calico', 'Mina', 'Yamato'])
    expect(ranked[5].heroes).toEqual(['Calico', 'Mina', 'Yamato'])
  })

  it('ranks by number of enemies countered first, then by average priority', () => {
    const data: CounterItemsData = {
      source: 'test',
      updated: '2026-11',
      heroes: {
        H1: ['A', 'B', 'C'],
        H2: ['B', 'C', 'A'],
        H3: ['C']
      },
      categories: {}
    }
    const ranked = rankTeamCounters(['H1', 'H2', 'H3'], null, data)
    // C counters 3 enemies (avg 1.0) so it beats B (2 enemies, avg 0.5).
    // B and A both counter 2 enemies; B has the lower average priority (0.5 vs 1.0).
    expect(ranked.map((entry) => [entry.item, entry.count, entry.averagePriority])).toEqual([
      ['C', 3, 1],
      ['B', 2, 0.5],
      ['A', 2, 1]
    ])
  })

  it('breaks exact ties by first-seen order (selection order, then list order)', () => {
    const data: CounterItemsData = {
      source: 'test',
      updated: '2026-11',
      heroes: { A: ['X', 'Y'], B: ['X', 'Y'] },
      categories: {}
    }
    expect(rankTeamCounters(['A', 'B'], null, data).map((entry) => entry.item)).toEqual(['X', 'Y'])
    expect(rankTeamCounters(['B', 'A'], null, data).map((entry) => entry.item)).toEqual(['X', 'Y'])
  })

  it('keeps the reason from the first countered enemy and has no entries for no enemies', () => {
    const ranked = rankTeamCounters(DEMO_HEROES)
    expect(ranked[0].reason.length).toBeGreaterThan(10)
    expect(ranked[0].reason).not.toContain('Sample note')
    expect(rankTeamCounters([])).toEqual([])
  })
})

describe('by-enemy coverage ordering', () => {
  it('places higher-coverage shared items first and highlighted below each enemy', () => {
    const data: CounterItemsData = {
      version: 2,
      source: 'test',
      updated: '2026-11',
      heroes: {
        H1: ['SoloPick', 'Dispel Magic', 'Knockdown'],
        H2: ['Dispel Magic', 'Knockdown', 'OtherTwo'],
        H3: ['Knockdown', 'OtherThree']
      },
      categories: {}
    }

    const rows = rankByEnemyCounters(['H1', 'H2', 'H3'], null, data)
    expect(rows.map((r) => r.hero)).toEqual(['H1', 'H2', 'H3'])

    const h1Items = rows[0].items.map((entry) => ({
      item: entry.item,
      teamCount: entry.teamCount,
      highlighted: entry.highlighted
    }))
    expect(h1Items).toEqual([
      { item: 'Knockdown', teamCount: 3, highlighted: true },
      { item: 'Dispel Magic', teamCount: 2, highlighted: true },
      { item: 'SoloPick', teamCount: 1, highlighted: false }
    ])
  })
})

describe('v2 schema, stage filtering, player hero applicability, and 1-enemy breakdown', () => {
  const V2_SAMPLE: CounterItemsData = {
    version: 2,
    source: 'deadlockitembuilder.com',
    updated: '2026-11',
    categoryColors: {
      'Debuffs & CC': 'green',
      Movement: 'purple',
      'Resists - Bullet': 'green'
    },
    categories: {
      'Debuffs & CC': ['Dispel Magic', 'Indomitable'],
      Movement: ['Knockdown'],
      'Resists - Bullet': ['Metal Skin', 'Rusted Barrel']
    },
    playerHeroes: {
      Wraith: { role: 'Gun Carry', defaultBuildFocus: 'weapon' },
      Seven: { role: 'Spirit Carry', defaultBuildFocus: 'spirit' }
    },
    heroProfiles: {
      Haze: {
        role: 'Gun Carry',
        quickAnswer: 'Duck behind cover to drop Fixation and save dash for Bullet Dance.',
        buyFirst: ['Reactive Barrier', 'Metal Skin', 'Dispel Magic'],
        threats: [
          { name: 'Fixation', summary: 'Weapon stacks shred targets in extended trades.', items: ['Dispel Magic', 'Metal Skin'] },
          { name: 'Bullet Dance', summary: 'Channeled ultimate pressures grouped teams.', items: ['Metal Skin', 'Knockdown'] }
        ]
      }
    },
    heroes: {
      Haze: [
        {
          item: 'Rusted Barrel',
          stage: 'lane',
          alt: true,
          buildFocus: ['weapon', 'hybrid'],
          reason: 'Slows early weapon pressure in lane.',
          whenToBuy: 'Buy when Haze weapon trades force you off farm.',
          howToUse: 'Cast on Haze before trading wave control.'
        },
        {
          item: 'Metal Skin',
          stage: 'mid',
          reason: 'Blocks bullet damage during Bullet Dance.',
          whenToBuy: 'Buy before mid-game Bullet Dance dives.',
          howToUse: 'Activate when committed to her ultimate window.'
        },
        {
          item: 'Dispel Magic',
          stage: 'mid',
          buildFocus: ['spirit', 'hybrid'],
          reason: 'Removes Fixation stacks.',
          whenToBuy: 'Buy when Fixation stacks decide skirmishes.',
          howToUse: 'Cleanse stacks while able to act.'
        },
        {
          item: 'Knockdown',
          stage: 'late',
          alt: true,
          reason: 'Interrupts vulnerable channels.',
          whenToBuy: 'Buy if your team lacks a Bullet Dance interrupt.',
          howToUse: 'Cast early and check for Unstoppable.'
        }
      ],
      Vindicta: [
        {
          item: 'Knockdown',
          stage: 'mid',
          reason: 'Drops airborne heroes to the ground.',
          whenToBuy: 'Buy when Flight goes unpunished.',
          howToUse: 'Tag Vindicta mid-flight to force her down.'
        }
      ]
    }
  }

  it('normalizes v2 matchup fields and keeps backward-compatible hero entries', () => {
    const normalized = normalizeCounterData(V2_SAMPLE)
    expect(normalized.version).toBe(2)
    expect(normalized.heroProfiles?.Haze?.role).toBe('Gun Carry')
    expect(normalized.heroProfiles?.Haze?.buyFirst).toEqual(['Reactive Barrier', 'Metal Skin', 'Dispel Magic'])
    expect(normalized.playerHeroes?.Wraith?.defaultBuildFocus).toBe('weapon')

    const items = getHeroCounterItems('Haze', null, normalized)
    expect(items[0]).toMatchObject({
      item: 'Rusted Barrel',
      stage: 'lane',
      alt: true,
      whenToBuy: 'Buy when Haze weapon trades force you off farm.',
      howToUse: 'Cast on Haze before trading wave control.'
    })
  })

  it('builds a 1-enemy Matchup Breakdown grouped into lane, mid, and late stages', () => {
    const normalized = normalizeCounterData(V2_SAMPLE)
    const breakdown = getMatchupBreakdown('Haze', normalized)
    expect(breakdown).not.toBeNull()
    expect(breakdown?.role).toBe('Gun Carry')
    expect(breakdown?.buyFirst).toEqual(['Reactive Barrier', 'Metal Skin', 'Dispel Magic'])
    expect(breakdown?.threats).toHaveLength(2)
    expect(breakdown?.stages.lane.map((i) => ({ item: i.item, alt: i.alt }))).toEqual([
      { item: 'Rusted Barrel', alt: true }
    ])
    expect(breakdown?.stages.mid.map((i) => i.item)).toEqual(['Metal Skin', 'Dispel Magic'])
    expect(breakdown?.stages.late.map((i) => i.item)).toEqual(['Knockdown'])
    // Out-of-match Usual Counters: no hero applicability bias applied.
    expect(breakdown?.stages.mid.every((i) => !i.applicable)).toBe(true)
  })

  it('applies Player Hero / Build Focus highlights only when set, keeping universal counters visible', () => {
    const normalized = normalizeCounterData(V2_SAMPLE)
    const forWraith = getMatchupBreakdown('Haze', normalized, { playerHero: 'Wraith' })
    expect(forWraith?.buildFocus).toBe('weapon')
    expect(forWraith?.stages.lane[0]?.applicable).toBe(true)
    expect(forWraith?.stages.mid.find((i) => i.item === 'Metal Skin')?.applicable).toBe(false)
    expect(forWraith?.stages.mid.find((i) => i.item === 'Dispel Magic')?.applicable).toBe(false)
    // Universal defensive counter stays visible even when not build-focused.
    expect(forWraith?.stages.mid.map((i) => i.item)).toContain('Metal Skin')

    // Filters by stage in team ranking; applicability breaks equal-count ties, while higher Coverage always wins.
    const midOnly = rankTeamCounters(['Haze', 'Vindicta'], null, normalized, {
      stage: 'mid',
      playerHero: 'Seven'
    })
    expect(midOnly.map((e) => e.item)).toEqual(['Dispel Magic', 'Knockdown', 'Metal Skin'])
    expect(midOnly.find((e) => e.item === 'Dispel Magic')?.applicable).toBe(true)

    const allStages = rankTeamCounters(['Haze', 'Vindicta'], null, normalized, {
      stage: 'all',
      playerHero: 'Seven'
    })
    expect(allStages[0]?.item).toBe('Knockdown')
    expect(allStages[0]?.count).toBe(2)
  })

  it('filters heroes by role using v2 heroProfiles', () => {
    const normalized = normalizeCounterData(V2_SAMPLE)
    expect(filterCounterHeroesByRole('Gun Carry', normalized)).toEqual(['Haze'])
    expect(filterCounterHeroesByRole('all', normalized)).toEqual(['Haze', 'Vindicta'])
  })

  it('upgrades a v1 user Counter Sheet with backup while preserving v2 user edits', () => {
    const bundledV2 = normalizeCounterData(V2_SAMPLE)
    const missing = resolveCounterFileUpgrade(null, bundledV2)
    expect(missing.action).toBe('seed')

    const v1Raw = JSON.stringify({ source: 'old', updated: '2026-11', heroes: { Haze: ['Healbane'] }, categories: {} })
    const upgraded = resolveCounterFileUpgrade(v1Raw, bundledV2)
    expect(upgraded.action).toBe('upgrade')
    if (upgraded.action === 'upgrade') {
      expect(upgraded.fromVersion).toBe(1)
      expect(upgraded.backupRaw).toBe(v1Raw)
      expect(upgraded.data.version).toBe(2)
    }

    const v3Bundled = normalizeCounterData({ ...V2_SAMPLE, version: 3 })
    const v2Stale = JSON.stringify({ ...V2_SAMPLE, version: 2, source: 'stale-v2' })
    const upgradedV2 = resolveCounterFileUpgrade(v2Stale, v3Bundled)
    expect(upgradedV2.action).toBe('upgrade')
    if (upgradedV2.action === 'upgrade') {
      expect(upgradedV2.fromVersion).toBe(2)
      expect(upgradedV2.data.version).toBe(3)
    }

    const v2Edited = JSON.stringify({ ...V2_SAMPLE, source: 'custom-v2' })
    const loaded = resolveCounterFileUpgrade(v2Edited, bundledV2)
    expect(loaded.action).toBe('load')
    if (loaded.action === 'load') {
      expect(loaded.data.source).toBe('custom-v2')
    }

    expect(resolveCounterFileUpgrade('{broken json', bundledV2).action).toBe('keep')
  })
})

describe('Atlas overlay rendering', () => {
  it('shows the header, tabs, six empty slots, both sections and the sample footer', () => {
    const markup = renderToStaticMarkup(
      createElement(CounterOverlay, { data: COUNTER_ITEMS, heroes: [] })
    )
    expect(markup).toContain('atlas')
    expect(markup).toContain('Counters')
    expect(markup).toContain('Live')
    expect(count(markup, 'ao-slot-empty')).toBe(6)
    expect(count(markup, 'ao-slot-filled')).toBe(0)
    expect(markup).toContain('Best vs this team')
    expect(markup).toContain('0 enemies')
    expect(markup).toContain('By enemy')
    expect(markup).toContain('coverage first')
    expect(markup).toContain('Data: deadlockitembuilder.com, Dec 2026')
    expect(markup).toContain('ao-foot')
    expect(markup).not.toContain('<img')
  })

  it('renders the demo roster with coverage, top-six order, greyed portraits and reasons', () => {
    const markup = renderToStaticMarkup(
      createElement(CounterOverlay, { data: COUNTER_ITEMS, heroes: DEMO_HEROES })
    )
    expect(count(markup, 'ao-slot-filled')).toBe(3)
    expect(count(markup, 'ao-slot-empty')).toBe(3)
    expect(markup).toContain('3 enemies')
    // Top six cards in ranked order.
    const cardOrder = [...markup.matchAll(/<article class="ao-card" data-item="([^"]+)"/g)].map(
      (m) => m[1]
    )
    expect(cardOrder).toEqual([
      'Silence Wave',
      'Spirit Resilience',
      'Cursed Relic',
      'Slowing Hex',
      'Spellbreaker',
      'Spirit Sap'
    ])
    expect(count(markup, '>3/3<')).toBe(6)
    expect(count(markup, 'ao-mini is-off')).toBe(0)
    // Three enemy rows plus six cards.
    expect(count(markup, 'class="ao-hero-row"')).toBe(3)
    expect(count(markup, 'data-color="')).toBe(6 + 12 + 12 + 11)
    for (const hero of DEMO_HEROES) expect(markup).toContain(`data-hero="${hero}"`)
    // Tooltips carry a real one-line counter reason.
    expect(markup).toContain('role="tooltip"')
    expect(markup).not.toContain('Sample note:')
    // Real images come from the /assets folder.
    expect(markup).toContain('src="assets/heroes/calico.webp"')
    expect(markup).toContain('src="assets/items/slowing-hex.webp"')
    // Tile colours follow the primary category.
    expect(markup).toContain('ao-tile-purple')
    expect(markup).toContain('ao-tile-green')
  })

  it('adds one remove button per filled slot, with the hero name', () => {
    const markup = renderToStaticMarkup(
      createElement(CounterOverlay, { data: COUNTER_ITEMS, heroes: ['Abrams', 'Haze'] })
    )
    expect(markup).toContain('aria-label="Remove Abrams"')
    expect(markup).toContain('aria-label="Remove Haze"')
    expect(count(markup, 'ao-slot-filled')).toBe(2)
    expect(count(markup, 'ao-slot-empty')).toBe(4)
    expect(markup).toContain('2 enemies')
  })

  it('renders the live tracker from live enemies and builds their counter items', () => {
    const markup = renderToStaticMarkup(
      createElement(CounterOverlay, {
        data: COUNTER_ITEMS,
        heroes: ['Abrams'],
        livePhase: 'inMatch',
        liveEnemies: DEMO_HEROES
      })
    )
    expect(markup).toContain('data-tab="live"')
    expect(markup).toContain('data-live-phase="inMatch"')
    expect(markup).toContain('data-live-enemies="3"')
    expect(markup).toContain('Live match')
    expect(count(markup, 'data-live-hero=')).toBe(3)
    expect(count(markup, 'class="ao-hero-row"')).toBe(3)
    // Live enemies are tracked on their own; manual picks stay on the Counters tab.
    expect(markup).toContain('data-hero="Calico"')
    expect(markup).not.toContain('data-hero="Abrams"')
    const liveCardOrder = [...markup.matchAll(/<article class="ao-card" data-item="([^"]+)"/g)].map(
      (m) => m[1]
    )
    expect(liveCardOrder).toEqual([
      'Silence Wave',
      'Spirit Resilience',
      'Cursed Relic',
      'Slowing Hex',
      'Spellbreaker',
      'Spirit Sap'
    ])
    expect(markup).toContain('src="assets/heroes/calico.webp"')
    expect(markup).not.toContain('Sample note:')
  })

  it('shows live tracker status when no enemy lineup is available', () => {
    const idle = renderToStaticMarkup(
      createElement(CounterOverlay, {
        data: COUNTER_ITEMS,
        heroes: [],
        livePhase: 'standby',
        initialTab: 'live'
      })
    )
    expect(idle).toContain('data-tab="live"')
    expect(idle).toContain('Waiting for a match')
    expect(idle).not.toContain('ao-hero-row')

    const searching = renderToStaticMarkup(
      createElement(CounterOverlay, {
        data: COUNTER_ITEMS,
        heroes: [],
        livePhase: 'searching',
        initialTab: 'live'
      })
    )
    expect(searching).toContain('In queue')

    const paused = renderToStaticMarkup(
      createElement(CounterOverlay, {
        data: COUNTER_ITEMS,
        heroes: [],
        livePhase: 'paused',
        initialTab: 'live'
      })
    )
    expect(paused).toContain('Tracking paused')

    const waiting = renderToStaticMarkup(
      createElement(CounterOverlay, {
        data: COUNTER_ITEMS,
        heroes: [],
        livePhase: 'inMatch'
      })
    )
    // Without enemies the popup stays on the manual Counters tab.
    expect(waiting).toContain('data-tab="counters"')
  })

  it('never invents data for unknown heroes and accepts an edited data set', () => {
    const unknown = renderToStaticMarkup(
      createElement(CounterOverlay, { data: COUNTER_ITEMS, heroes: ['Mystery Hero'] })
    )
    expect(unknown).toContain('0 enemies')
    expect(unknown).not.toContain('data-hero="Mystery Hero"')

    const custom: CounterItemsData = {
      source: 'my-file',
      updated: '2027-01',
      categoryColors: { Mine: 'purple' },
      heroes: { Solo: [{ item: 'Only Item', reason: 'My custom reason.' }] },
      categories: { Mine: ['Only Item'] }
    }
    const markup = renderToStaticMarkup(
      createElement(CounterOverlay, { data: custom, heroes: ['Solo'] })
    )
    expect(markup).toContain('Only Item')
    expect(markup).toContain('My custom reason.')
    expect(markup).toContain('ao-tile-purple')
    expect(markup).toContain('Sample data: my-file, Jan 2027')
  })

  it('orders By enemy items by team coverage with shared highlights and exposes stage filter controls', () => {
    const data: CounterItemsData = {
      version: 2,
      source: 'test-sheet',
      updated: '2026-12',
      categoryColors: { 'Debuffs & CC': 'green', Movement: 'purple', Defense: 'green' },
      categories: { 'Debuffs & CC': ['Dispel Magic'], Movement: ['Knockdown'], Defense: ['SoloPick'] },
      heroes: {
        H1: [
          { item: 'SoloPick', stage: 'lane', reason: 'H1 solo lane.', whenToBuy: 'L', howToUse: 'Use L' },
          { item: 'Dispel Magic', stage: 'mid', reason: 'Cleanse H1.', whenToBuy: 'M', howToUse: 'Use M' },
          { item: 'Knockdown', stage: 'late', reason: 'Stun H1.', whenToBuy: 'Late', howToUse: 'Use Late' }
        ],
        H2: [
          { item: 'Dispel Magic', stage: 'mid', reason: 'Cleanse H2.', whenToBuy: 'M2', howToUse: 'Use M2' },
          { item: 'Knockdown', stage: 'late', reason: 'Stun H2.', whenToBuy: 'Late2', howToUse: 'Use Late2' }
        ],
        H3: [
          { item: 'Knockdown', stage: 'late', reason: 'Stun H3.', whenToBuy: 'Late3', howToUse: 'Use Late3' }
        ]
      }
    }
    const markup = renderToStaticMarkup(
      createElement(CounterOverlay, { data, heroes: ['H1', 'H2', 'H3'] })
    )
    const h1Start = markup.indexOf('data-hero="H1"')
    const h2Start = markup.indexOf('data-hero="H2"')
    const h1Slice = markup.slice(h1Start, h2Start)
    const kPos = h1Slice.indexOf('data-by-item="Knockdown"')
    const dPos = h1Slice.indexOf('data-by-item="Dispel Magic"')
    const sPos = h1Slice.indexOf('data-by-item="SoloPick"')
    expect(kPos).toBeGreaterThan(-1)
    expect(dPos).toBeGreaterThan(kPos)
    expect(sPos).toBeGreaterThan(dPos)
    expect(h1Slice).toContain('data-highlighted="true"')
    expect(markup).toContain('aria-label="Filter match stage"')
    expect(markup).toContain('>Lane<')
    expect(markup).toContain('>Mid<')
    expect(markup).toContain('>Late<')
  })

  it('applies liveMatch.myHeroName applicability in LivePanel', () => {
    const markup = renderToStaticMarkup(
      createElement(CounterOverlay, {
        data: COUNTER_ITEMS,
        heroes: [],
        livePhase: 'inMatch',
        liveEnemies: ['Abrams', 'Lady Geist'],
        liveMatch: {
          matchId: 1,
          startTime: 1000,
          snapshotAt: 1600,
          elapsedS: 600,
          modeLabel: 'Unranked',
          mode: 'unranked',
          region: 'na',
          myAccountId: 42,
          myHeroId: 13,
          myHeroName: 'Haze',
          myHeroImage: '',
          myTeam: 0,
          allies: [],
          enemies: [],
          myTeamSouls: 20000,
          enemyTeamSouls: 19500,
          lead: 500,
          brawl: null,
          spectators: null,
          hints: [],
          hintsLoading: false,
          form: null,
          rankBadge: null,
          rankLabel: null
        }
      })
    )
    expect(markup).toContain('data-tab="live"')
    expect(markup).toContain('aria-label="Filter live match stage"')
    expect(markup).toContain('data-applicable="true"')
  })
})
