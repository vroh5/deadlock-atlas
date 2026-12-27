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
  formatCounterUpdated,
  getHeroCounterItems,
  heroPortraitSrc,
  heroRingColor,
  itemIconSrc,
  liveCounterEnemies,
  normalizeCounterData,
  normalizeEnemySelection,
  rankTeamCounters,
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
  it('loads the 44 heroes with five ordered items and a one-line reason each', () => {
    expect(COUNTER_HEROES).toHaveLength(44)
    for (const hero of COUNTER_HEROES) {
      const items = getHeroCounterItems(hero)
      expect(items).toHaveLength(5)
      expect(new Set(items.map((entry) => entry.item)).size).toBe(5)
      for (const entry of items) {
        expect(entry.item.length).toBeGreaterThan(0)
        expect(entry.reason.length).toBeGreaterThan(0)
        expect(entry.reason).not.toContain('\n')
      }
    }
  })

  it('labels the reasons as sample notes and keeps the supplied source metadata', () => {
    for (const hero of COUNTER_HEROES) {
      for (const entry of getHeroCounterItems(hero)) {
        expect(entry.reason.startsWith('Sample note:')).toBe(true)
      }
    }
    expect(COUNTER_ITEMS.note).toContain('Sample data')
    expect(COUNTER_ITEMS.source).toBe('deadlockitembuilder.com')
    expect(COUNTER_ITEMS.updated).toBe('2026-11')
    expect(formatCounterUpdated('2026-11')).toBe('Nov 2026')
    expect(counterAttribution()).toBe('Sample data: deadlockitembuilder.com, Nov 2026')
  })

  it('keeps the listed priority order and positions from the JSON', () => {
    expect(getHeroCounterItems('Abrams').map(({ item, position }) => ({ item, position }))).toEqual([
      { item: 'Rebuttal', position: 0 },
      { item: 'Reactive Barrier', position: 1 },
      { item: 'Toxic Bullets', position: 2 },
      { item: 'Decay', position: 3 },
      { item: 'Healbane', position: 4 }
    ])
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
    expect(getHeroCounterItems('Abrams', ['Healing'])).toEqual([
      { item: 'Toxic Bullets', reason: expect.stringContaining('Sample note'), position: 2 },
      { item: 'Decay', reason: expect.stringContaining('Sample note'), position: 3 },
      { item: 'Healbane', reason: expect.stringContaining('Sample note'), position: 4 }
    ])
  })

  it('treats an empty or missing category list as all categories', () => {
    expect(getHeroCounterItems('Abrams', [])).toHaveLength(5)
    expect(getHeroCounterItems('Abrams', null)).toHaveLength(5)
  })

  it('only ranks items inside the active categories', () => {
    const ranked = rankTeamCounters(['Abrams', 'Baba'], ['Healing'])
    expect(ranked.map((entry) => entry.item)).toEqual(['Toxic Bullets', 'Decay', 'Healbane'])
    expect(ranked.every((entry) => entry.heroes.join() === 'Abrams')).toBe(true)
  })
})

describe('team ranking', () => {
  it('reproduces the picture order for Calico, Mina and Yamato', () => {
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
      { item: 'Spellbreaker', count: 3, avg: 3.333, color: 'green' },
      { item: 'Slowing Hex', count: 2, avg: 0, color: 'purple' },
      { item: 'Dispel Magic', count: 1, avg: 0, color: 'green' }
    ])
    expect(ranked[0].heroes).toEqual(['Calico', 'Mina', 'Yamato'])
    expect(ranked[4].heroes).toEqual(['Calico', 'Mina'])
    expect(ranked[5].heroes).toEqual(['Yamato'])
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
    expect(ranked[0].reason).toContain('Sample note')
    expect(rankTeamCounters([])).toEqual([])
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
    expect(markup).toContain('in priority order')
    expect(markup).toContain('Sample data: deadlockitembuilder.com, Nov 2026')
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
      'Spellbreaker',
      'Slowing Hex',
      'Dispel Magic'
    ])
    expect(count(markup, '>3/3<')).toBe(4)
    expect(count(markup, '>2/3<')).toBe(1)
    expect(count(markup, '>1/3<')).toBe(1)
    // Slowing Hex misses Yamato; Dispel Magic misses Calico and Mina.
    expect(count(markup, 'ao-mini is-off')).toBe(3)
    // Three enemy rows, five items each, plus the six cards.
    expect(count(markup, 'class="ao-hero-row"')).toBe(3)
    expect(count(markup, 'data-color="')).toBe(6 + 15)
    for (const hero of DEMO_HEROES) expect(markup).toContain(`data-hero="${hero}"`)
    // Tooltips carry the one-line sample reason.
    expect(markup).toContain('Sample note: helps against casters.')
    expect(markup).toContain('role="tooltip"')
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
    const cardOrder = [...markup.matchAll(/<article class="ao-card" data-item="([^"]+)"/g)].map(
      (m) => m[1]
    )
    expect(cardOrder).toEqual([
      'Silence Wave',
      'Spirit Resilience',
      'Cursed Relic',
      'Spellbreaker',
      'Slowing Hex',
      'Dispel Magic'
    ])
    expect(markup).toContain('src="assets/heroes/calico.webp"')
    expect(markup).toContain('Sample note: helps against casters.')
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
})
