import rawData from './data/counter-items.json'

/**
 * Shape of counter-items.json. Keep the JSON as the single source of truth:
 * heroes hold an ordered counter-item list (each entry carries a one-line
 * reason), categories group items, and categoryColors picks the tile colour.
 * String-only item lists are accepted too, with a placeholder reason.
 */
export type CounterColor = 'purple' | 'green'

export interface CounterItemEntry {
  item: string
  reason: string
}

export type CounterHeroEntry = string | CounterItemEntry

export interface CounterItemsData {
  note?: string
  source: string
  updated: string
  categoryColors?: Record<string, CounterColor>
  heroes: Record<string, CounterHeroEntry[]>
  categories: Record<string, string[]>
}

export interface CounterHeroItem {
  item: string
  /** One-line reason shown in the hover tooltip. */
  reason: string
  /** Zero-based position in the hero's counter list (0 = highest priority). */
  position: number
}

export interface TeamCounterEntry {
  item: string
  /** Number of selected enemies this item counters. */
  count: number
  /** Average priority position across the countered enemies (lower is better). */
  averagePriority: number
  /** Selected enemies that have this item, in selection order. */
  heroes: string[]
  /** Priority position for each hero in `heroes`. */
  positions: number[]
  /** Reason from the first countered hero's list. */
  reason: string
  /** Tile colour derived from the item's primary category. */
  color: CounterColor
}

export const MAX_ENEMY_PICKS = 6
export const MAX_HERO_COUNTERS = 5
export const BEST_ITEMS_COUNT = 6
export const FALLBACK_REASON = 'Sample note: edit this reason in counter-items.json.'
export const DEMO_HEROES: readonly string[] = ['Calico', 'Mina', 'Yamato']

export function assetSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

const emptyData: CounterItemsData = { source: 'local', updated: '', heroes: {}, categories: {} }

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function coerceEntry(raw: unknown): CounterItemEntry | null {
  if (typeof raw === 'string') {
    const item = raw.trim()
    return item ? { item, reason: FALLBACK_REASON } : null
  }
  if (!isObj(raw) || typeof raw.item !== 'string') return null
  const item = raw.item.trim()
  if (!item) return null
  const reason = typeof raw.reason === 'string' && raw.reason.trim() ? raw.reason.trim() : FALLBACK_REASON
  return { item, reason }
}

/** Validate arbitrary JSON (for example a user-edited file) into the data shape. */
export function normalizeCounterData(
  input: unknown,
  base: CounterItemsData = emptyData
): CounterItemsData {
  const raw = isObj(input) ? input : {}
  const heroes: Record<string, CounterItemEntry[]> = {}
  if (isObj(raw.heroes)) {
    for (const [hero, list] of Object.entries(raw.heroes)) {
      const name = hero.trim()
      if (!name || !Array.isArray(list)) continue
      const seen = new Set<string>()
      const entries: CounterItemEntry[] = []
      for (const item of list) {
        const entry = coerceEntry(item)
        if (!entry || seen.has(entry.item.toLowerCase())) continue
        seen.add(entry.item.toLowerCase())
        entries.push(entry)
      }
      if (entries.length) heroes[name] = entries
    }
  }

  const categories: Record<string, string[]> = {}
  if (isObj(raw.categories)) {
    for (const [category, list] of Object.entries(raw.categories)) {
      if (!Array.isArray(list)) continue
      const items = list.filter((v): v is string => typeof v === 'string' && v.trim() !== '').map((v) => v.trim())
      if (items.length) categories[category] = items
    }
  }

  const categoryColors: Record<string, CounterColor> = {
    ...(base.categoryColors ?? {})
  }
  if (isObj(raw.categoryColors)) {
    for (const [category, color] of Object.entries(raw.categoryColors)) {
      if (color === 'purple' || color === 'green') categoryColors[category] = color
    }
  }

  return {
    note: typeof raw.note === 'string' ? raw.note : base.note,
    source: typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : base.source,
    updated: typeof raw.updated === 'string' ? raw.updated.trim() : base.updated,
    categoryColors,
    heroes: Object.keys(heroes).length ? heroes : base.heroes,
    categories: Object.keys(categories).length ? categories : base.categories
  }
}

export const COUNTER_ITEMS: CounterItemsData = normalizeCounterData(rawData)
/** The bundled data, used as the fallback for user-edited files. */
export const BUNDLED_COUNTER_ITEMS: CounterItemsData = COUNTER_ITEMS
export const COUNTER_HEROES: readonly string[] = Object.freeze(Object.keys(COUNTER_ITEMS.heroes))
export const COUNTER_CATEGORY_NAMES: readonly string[] = Object.freeze(
  Object.keys(COUNTER_ITEMS.categories)
)

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2026-11" -> "Nov 2026" (falls back to the raw value if it is not YYYY-MM). */
export function formatCounterUpdated(updated: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(updated)
  if (!match) return updated
  const month = Number(match[2])
  if (month < 1 || month > 12) return updated
  return `${MONTHS[month - 1]} ${match[1]}`
}

export function counterAttribution(data: CounterItemsData = COUNTER_ITEMS): string {
  const date = formatCounterUpdated(data.updated)
  return date ? `Sample data: ${data.source}, ${date}` : `Sample data: ${data.source}`
}

/** Find the exact hero key for a name, ignoring case and extra spaces. */
export function resolveCounterHero(
  name: string | null | undefined,
  data: CounterItemsData = COUNTER_ITEMS
): string | null {
  if (typeof name !== 'string') return null
  const trimmed = name.trim()
  if (!trimmed) return null
  if (Object.prototype.hasOwnProperty.call(data.heroes, trimmed)) return trimmed
  const key = trimmed.replace(/\s+/g, ' ').toLowerCase()
  for (const hero of Object.keys(data.heroes)) {
    if (hero.replace(/\s+/g, ' ').toLowerCase() === key) return hero
  }
  return null
}

/** Case-insensitive hero search; preserves the JSON hero order. */
export function searchCounterHeroes(
  query: string,
  data: CounterItemsData = COUNTER_ITEMS
): string[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, ' ')
  const heroes = Object.keys(data.heroes)
  if (!q) return heroes
  return heroes.filter((hero) => hero.toLowerCase().includes(q))
}

/** Keep known heroes only, in the supplied order, without duplicates and at most six. */
export function normalizeEnemySelection(
  selected: readonly string[],
  data: CounterItemsData = COUNTER_ITEMS
): string[] {
  const out: string[] = []
  for (const raw of selected) {
    if (out.length >= MAX_ENEMY_PICKS) break
    const hero = resolveCounterHero(raw, data)
    if (hero && !out.includes(hero)) out.push(hero)
  }
  return out
}

/**
 * Canonical counter-sheet hero names for a live enemy lineup, in lineup order,
 * without duplicates and at most six. Unknown names are skipped.
 */
export function liveCounterEnemies(
  enemies: ReadonlyArray<{ heroName?: string | null } | string> | null | undefined,
  data: CounterItemsData = COUNTER_ITEMS
): string[] {
  if (!Array.isArray(enemies)) return []
  const out: string[] = []
  for (const enemy of enemies) {
    if (out.length >= MAX_ENEMY_PICKS) break
    const raw = typeof enemy === 'string' ? enemy : enemy?.heroName
    const canonical = resolveCounterHero(raw, data)
    if (canonical && !out.includes(canonical)) out.push(canonical)
  }
  return out
}

/** Categories that list an item, in the JSON category order. */
export function categoriesForItem(
  item: string,
  data: CounterItemsData = COUNTER_ITEMS
): string[] {
  const key = item.trim().toLowerCase()
  const out: string[] = []
  for (const [category, items] of Object.entries(data.categories)) {
    if (items.some((name) => name.trim().toLowerCase() === key)) out.push(category)
  }
  return out
}

/** Tile colour: first category of the item that has a colour, else green. */
export function categoryColorForItem(
  item: string,
  data: CounterItemsData = COUNTER_ITEMS
): CounterColor {
  for (const category of categoriesForItem(item, data)) {
    const color = data.categoryColors?.[category]
    if (color === 'purple' || color === 'green') return color
  }
  return 'green'
}

/**
 * A hero's items in priority order, optionally filtered to a set of categories.
 * An empty or null category list means "all categories". Positions are always
 * the original list positions, so priority stays stable while filtering.
 */
export function getHeroCounterItems(
  hero: string,
  activeCategories: readonly string[] | null = null,
  data: CounterItemsData = COUNTER_ITEMS
): CounterHeroItem[] {
  const canonical = resolveCounterHero(hero, data)
  const items = canonical ? data.heroes[canonical] : undefined
  if (!canonical || !items) return []
  const entries: CounterHeroItem[] = []
  items.forEach((raw, position) => {
    const entry = coerceEntry(raw)
    if (entry) entries.push({ item: entry.item, reason: entry.reason, position })
  })
  if (!activeCategories || activeCategories.length === 0) return entries
  const active = new Set(activeCategories.map((c) => c.trim().toLowerCase()))
  const allowedItems = new Set<string>()
  for (const [category, list] of Object.entries(data.categories)) {
    if (!active.has(category.trim().toLowerCase())) continue
    for (const name of list) allowedItems.add(name.trim().toLowerCase())
  }
  return entries.filter((entry) => allowedItems.has(entry.item.trim().toLowerCase()))
}

/**
 * Rank counter items for the selected enemies: first by how many enemies the
 * item counters (descending), then by average priority position (ascending:
 * an average of 0 means it is the top pick for every enemy it counters).
 * Exact ties keep first-seen order (selection order, then list order).
 */
export function rankTeamCounters(
  selectedHeroes: readonly string[],
  activeCategories: readonly string[] | null = null,
  data: CounterItemsData = COUNTER_ITEMS
): TeamCounterEntry[] {
  const selected = normalizeEnemySelection(selectedHeroes, data)
  const entries = new Map<
    string,
    { item: string; heroes: string[]; positions: number[]; reason: string }
  >()

  for (const hero of selected) {
    for (const { item, reason, position } of getHeroCounterItems(hero, activeCategories, data)) {
      let entry = entries.get(item)
      if (!entry) {
        entry = { item, heroes: [], positions: [], reason }
        entries.set(item, entry)
      }
      if (entry.heroes.includes(hero)) continue
      entry.heroes.push(hero)
      entry.positions.push(position)
    }
  }

  return [...entries.values()]
    .map((entry) => ({
      item: entry.item,
      count: entry.heroes.length,
      averagePriority:
        entry.positions.reduce((sum, position) => sum + position, 0) / entry.positions.length,
      heroes: entry.heroes,
      positions: entry.positions,
      reason: entry.reason,
      color: categoryColorForItem(entry.item, data)
    }))
    .sort((a, b) => b.count - a.count || a.averagePriority - b.averagePriority)
}

/** Every distinct item name that appears in the hero lists, in first-seen order. */
export function collectHeroCounterItemNames(data: CounterItemsData = COUNTER_ITEMS): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const items of Object.values(data.heroes)) {
    for (const raw of items) {
      const entry = coerceEntry(raw)
      if (!entry || seen.has(entry.item)) continue
      seen.add(entry.item)
      out.push(entry.item)
    }
  }
  return out
}

/** Ring colour for a hero portrait, assigned by the hero's JSON order. */
export const HERO_RING_COLORS: readonly string[] = Object.freeze([
  '#5c9e57',
  '#8e6bc9',
  '#3f9b9b',
  '#3f6fc0',
  '#c1527a',
  '#c9783a',
  '#b65aa8',
  '#4d8fb8'
])

export function heroRingColor(hero: string, data: CounterItemsData = COUNTER_ITEMS): string {
  const index = Object.keys(data.heroes).indexOf(hero)
  if (index < 0) return HERO_RING_COLORS[0]
  return HERO_RING_COLORS[index % HERO_RING_COLORS.length]
}

/** Bundled real hero portrait (from deadlock-api.com assets). */
export function heroPortraitSrc(hero: string): string {
  return `assets/heroes/${assetSlug(hero)}.webp`
}

/** Bundled real item icon (from deadlock-api.com assets). */
export function itemIconSrc(item: string): string {
  return `assets/items/${assetSlug(item)}.webp`
}

/** Simple placeholder art used only if a real image cannot load. */
export function heroPortraitFallbackSrc(hero: string): string {
  return `assets/heroes/${assetSlug(hero)}.svg`
}

export function itemIconFallbackSrc(item: string): string {
  return `assets/items/${assetSlug(item)}.svg`
}
