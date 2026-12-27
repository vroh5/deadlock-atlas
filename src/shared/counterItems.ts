import rawData from './data/counter-items.json'

/**
 * Shape of counter-items.json. Keep the JSON as the single source of truth:
 * heroes hold an ordered counter-item list (each entry carries a one-line
 * reason), categories group items, and categoryColors picks the tile colour.
 * String-only item lists are accepted too, with a placeholder reason.
 */
export type CounterColor = 'purple' | 'green'
export type MatchStage = 'lane' | 'mid' | 'late'
export type BuildFocus = 'weapon' | 'spirit' | 'hybrid'

export const MATCH_STAGES: readonly MatchStage[] = ['lane', 'mid', 'late']

export const MATCH_STAGE_LABELS: Record<MatchStage, { label: string; window: string }> = {
  lane: { label: 'Lane', window: '0-10 min' },
  mid: { label: 'Mid', window: '10-20 min' },
  late: { label: 'Late', window: '20+ min' }
}

export interface CounterItemEntry {
  item: string
  reason: string
  stage?: MatchStage
  alt?: boolean
  problemTags?: string[]
  buildFocus?: BuildFocus[]
  applicableHeroes?: string[]
  whenToBuy?: string
  howToUse?: string
}

export type CounterHeroEntry = string | CounterItemEntry

export interface HeroThreat {
  name: string
  summary: string
  items: string[]
}

export interface HeroMatchupProfile {
  role: string
  quickAnswer?: string
  buyFirst: string[]
  threats: HeroThreat[]
}

export interface PlayerHeroProfile {
  role: string
  defaultBuildFocus: BuildFocus
}

export interface CounterItemsData {
  version?: number
  note?: string
  source: string
  updated: string
  categoryColors?: Record<string, CounterColor>
  heroProfiles?: Record<string, HeroMatchupProfile>
  playerHeroes?: Record<string, PlayerHeroProfile>
  heroes: Record<string, CounterHeroEntry[]>
  categories: Record<string, string[]>
}

export interface CounterHeroItem {
  item: string
  /** One-line reason shown in the hover tooltip. */
  reason: string
  /** Zero-based position in the hero's counter list (0 = highest priority). */
  position: number
  stage: MatchStage
  alt: boolean
  problemTags: string[]
  buildFocus: BuildFocus[]
  applicableHeroes: string[]
  whenToBuy: string
  howToUse: string
}

export interface CounterFilterOptions {
  stage?: MatchStage | 'all'
  playerHero?: string | null
  buildFocus?: BuildFocus | null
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
  stage: MatchStage
  alt: boolean
  whenToBuy: string
  howToUse: string
  applicable: boolean
}

export interface ByEnemyItem extends CounterHeroItem {
  teamCount: number
  highlighted: boolean
  applicable: boolean
  color: CounterColor
}

export interface ByEnemyRow {
  hero: string
  items: ByEnemyItem[]
}

export interface MatchupBreakdownItem extends CounterHeroItem {
  color: CounterColor
  categories: string[]
  applicable: boolean
}

export interface MatchupBreakdown {
  hero: string
  role: string
  quickAnswer: string
  buyFirst: string[]
  threats: HeroThreat[]
  stages: Record<MatchStage, MatchupBreakdownItem[]>
  playerHero: string | null
  buildFocus: BuildFocus | null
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

function coerceBuildFocusList(raw: unknown): BuildFocus[] {
  if (!Array.isArray(raw)) return []
  const out: BuildFocus[] = []
  for (const v of raw) {
    if ((v === 'weapon' || v === 'spirit' || v === 'hybrid') && !out.includes(v)) out.push(v)
  }
  return out
}

function coerceStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  for (const v of raw) {
    if (typeof v !== 'string') continue
    const trimmed = v.trim()
    if (trimmed && !out.includes(trimmed)) out.push(trimmed)
  }
  return out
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
  const hasStage = raw.stage === 'lane' || raw.stage === 'mid' || raw.stage === 'late'
  const alt = raw.alt === true
  const problemTags = coerceStringList(raw.problemTags)
  const buildFocus = coerceBuildFocusList(raw.buildFocus)
  const applicableHeroes = coerceStringList(raw.applicableHeroes)
  const entry: CounterItemEntry = { item, reason }
  if (hasStage) entry.stage = raw.stage as MatchStage
  if (alt) entry.alt = true
  if (problemTags.length) entry.problemTags = problemTags
  if (buildFocus.length) entry.buildFocus = buildFocus
  if (applicableHeroes.length) entry.applicableHeroes = applicableHeroes
  if (typeof raw.whenToBuy === 'string' && raw.whenToBuy.trim()) entry.whenToBuy = raw.whenToBuy.trim()
  if (typeof raw.howToUse === 'string' && raw.howToUse.trim()) entry.howToUse = raw.howToUse.trim()
  return entry
}

function normalizeHeroProfiles(raw: unknown): Record<string, HeroMatchupProfile> | undefined {
  if (!isObj(raw)) return undefined
  const out: Record<string, HeroMatchupProfile> = {}
  for (const [hero, val] of Object.entries(raw)) {
    const name = hero.trim()
    if (!name || !isObj(val)) continue
    const role = typeof val.role === 'string' && val.role.trim() ? val.role.trim() : 'Flex'
    const quickAnswer = typeof val.quickAnswer === 'string' ? val.quickAnswer.trim() : undefined
    const buyFirst = coerceStringList(val.buyFirst)
    const threats: HeroThreat[] = []
    if (Array.isArray(val.threats)) {
      for (const rawThreat of val.threats) {
        if (!isObj(rawThreat) || typeof rawThreat.name !== 'string' || !rawThreat.name.trim()) continue
        threats.push({
          name: rawThreat.name.trim(),
          summary: typeof rawThreat.summary === 'string' ? rawThreat.summary.trim() : '',
          items: coerceStringList(rawThreat.items)
        })
      }
    }
    out[name] = {
      role,
      ...(quickAnswer ? { quickAnswer } : {}),
      buyFirst,
      threats
    }
  }
  return Object.keys(out).length ? out : undefined
}

function normalizePlayerHeroes(raw: unknown): Record<string, PlayerHeroProfile> | undefined {
  if (!isObj(raw)) return undefined
  const out: Record<string, PlayerHeroProfile> = {}
  for (const [hero, val] of Object.entries(raw)) {
    const name = hero.trim()
    if (!name || !isObj(val)) continue
    const role = typeof val.role === 'string' && val.role.trim() ? val.role.trim() : 'Flex'
    const focus = val.defaultBuildFocus
    const defaultBuildFocus: BuildFocus =
      focus === 'weapon' || focus === 'spirit' || focus === 'hybrid' ? focus : 'hybrid'
    out[name] = { role, defaultBuildFocus }
  }
  return Object.keys(out).length ? out : undefined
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

  const heroProfiles = normalizeHeroProfiles(raw.heroProfiles) ?? base.heroProfiles
  const playerHeroes = normalizePlayerHeroes(raw.playerHeroes) ?? base.playerHeroes

  return {
    version: typeof raw.version === 'number' ? raw.version : base.version,
    note: typeof raw.note === 'string' ? raw.note : base.note,
    source: typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : base.source,
    updated: typeof raw.updated === 'string' ? raw.updated.trim() : base.updated,
    categoryColors,
    ...(heroProfiles ? { heroProfiles } : {}),
    ...(playerHeroes ? { playerHeroes } : {}),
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
  const prefix = (data.version ?? 1) >= 2 ? 'Data' : 'Sample data'
  return date ? `${prefix}: ${data.source}, ${date}` : `${prefix}: ${data.source}`
}

function findCanonicalKey<T>(
  record: Record<string, T> | undefined,
  name: string | null | undefined
): string | null {
  if (!record || typeof name !== 'string') return null
  const trimmed = name.trim()
  if (!trimmed) return null
  if (Object.prototype.hasOwnProperty.call(record, trimmed)) return trimmed
  const key = trimmed.replace(/\s+/g, ' ').toLowerCase()
  for (const candidate of Object.keys(record)) {
    if (candidate.replace(/\s+/g, ' ').toLowerCase() === key) return candidate
  }
  return null
}

/** Find the exact hero key for a name, ignoring case and extra spaces. */
export function resolveCounterHero(
  name: string | null | undefined,
  data: CounterItemsData = COUNTER_ITEMS
): string | null {
  return findCanonicalKey(data.heroes, name)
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

function inferBuildFocusFromRole(role: string | undefined): BuildFocus {
  const lower = (role ?? '').toLowerCase()
  if (lower.includes('gun')) return 'weapon'
  if (lower.includes('spirit')) return 'spirit'
  return 'hybrid'
}

function resolveKnownHeroName(
  name: string | null | undefined,
  data: CounterItemsData
): string | null {
  return (
    findCanonicalKey(data.heroes, name) ??
    findCanonicalKey(data.playerHeroes, name) ??
    findCanonicalKey(data.heroProfiles, name)
  )
}

export function resolvePlayerBuildFocus(
  playerHero: string | null | undefined,
  explicitFocus: BuildFocus | null | undefined = null,
  data: CounterItemsData = COUNTER_ITEMS
): { playerHero: string | null; buildFocus: BuildFocus | null; active: boolean } {
  const canonical = resolveKnownHeroName(playerHero, data)
  const focus = explicitFocus === 'weapon' || explicitFocus === 'spirit' || explicitFocus === 'hybrid'
    ? explicitFocus
    : null
  if (!canonical && !focus) {
    return { playerHero: null, buildFocus: null, active: false }
  }
  const derivedFocus =
    focus ??
    (canonical
      ? (data.playerHeroes?.[canonical]?.defaultBuildFocus ??
        inferBuildFocusFromRole(data.heroProfiles?.[canonical]?.role))
      : null)
  return {
    playerHero: canonical,
    buildFocus: derivedFocus,
    active: true
  }
}

function isEntryApplicable(
  entry: Pick<CounterHeroItem, 'buildFocus' | 'applicableHeroes'>,
  playerCtx: { playerHero: string | null; buildFocus: BuildFocus | null; active: boolean }
): boolean {
  if (!playerCtx.active) return false
  if (playerCtx.playerHero && entry.applicableHeroes.length > 0) {
    const target = playerCtx.playerHero.toLowerCase()
    if (entry.applicableHeroes.some((h) => h.toLowerCase() === target)) return true
  }
  if (playerCtx.buildFocus && entry.buildFocus.length > 0) {
    if (playerCtx.buildFocus === 'hybrid') return true
    return entry.buildFocus.includes(playerCtx.buildFocus)
  }
  return false
}

/**
 * A hero's items in priority order, optionally filtered to a set of categories
 * and/or a match stage. An empty or null category list means "all categories".
 * Positions are always the original list positions, so priority stays stable while filtering.
 */
export function getHeroCounterItems(
  hero: string,
  activeCategories: readonly string[] | null = null,
  data: CounterItemsData = COUNTER_ITEMS,
  stage: MatchStage | 'all' = 'all'
): CounterHeroItem[] {
  const canonical = resolveCounterHero(hero, data)
  const items = canonical ? data.heroes[canonical] : undefined
  if (!canonical || !items) return []
  const entries: CounterHeroItem[] = []
  items.forEach((raw, position) => {
    const entry = coerceEntry(raw)
    if (!entry) return
    entries.push({
      item: entry.item,
      reason: entry.reason,
      position,
      stage: entry.stage ?? 'mid',
      alt: Boolean(entry.alt),
      problemTags: entry.problemTags ?? [],
      buildFocus: entry.buildFocus ?? [],
      applicableHeroes: entry.applicableHeroes ?? [],
      whenToBuy: entry.whenToBuy ?? entry.reason,
      howToUse: entry.howToUse ?? entry.reason
    })
  })
  const stageFiltered = stage === 'all' ? entries : entries.filter((entry) => entry.stage === stage)
  if (!activeCategories || activeCategories.length === 0) return stageFiltered
  const active = new Set(activeCategories.map((c) => c.trim().toLowerCase()))
  const allowedItems = new Set<string>()
  for (const [category, list] of Object.entries(data.categories)) {
    if (!active.has(category.trim().toLowerCase())) continue
    for (const name of list) allowedItems.add(name.trim().toLowerCase())
  }
  return stageFiltered.filter(
    (entry) =>
      allowedItems.has(entry.item.trim().toLowerCase()) ||
      entry.problemTags.some((tag) => active.has(tag.trim().toLowerCase()))
  )
}

/**
 * Rank counter items for the selected enemies: first by how many enemies the
 * item counters (descending), then by player applicability when a Player Hero
 * or Build Focus is selected, then by average priority position (ascending).
 */
export function rankTeamCounters(
  selectedHeroes: readonly string[],
  activeCategories: readonly string[] | null = null,
  data: CounterItemsData = COUNTER_ITEMS,
  options: CounterFilterOptions = {}
): TeamCounterEntry[] {
  const stage = options.stage ?? 'all'
  const playerCtx = resolvePlayerBuildFocus(options.playerHero, options.buildFocus, data)
  const selected = normalizeEnemySelection(selectedHeroes, data)
  const entries = new Map<
    string,
    {
      item: string
      heroes: string[]
      positions: number[]
      reason: string
      stage: MatchStage
      alt: boolean
      whenToBuy: string
      howToUse: string
      applicable: boolean
    }
  >()

  for (const hero of selected) {
    for (const itemEntry of getHeroCounterItems(hero, activeCategories, data, stage)) {
      const applicable = isEntryApplicable(itemEntry, playerCtx)
      let entry = entries.get(itemEntry.item)
      if (!entry) {
        entry = {
          item: itemEntry.item,
          heroes: [],
          positions: [],
          reason: itemEntry.reason,
          stage: itemEntry.stage,
          alt: itemEntry.alt,
          whenToBuy: itemEntry.whenToBuy,
          howToUse: itemEntry.howToUse,
          applicable
        }
        entries.set(itemEntry.item, entry)
      }
      if (entry.heroes.includes(hero)) continue
      entry.heroes.push(hero)
      entry.positions.push(itemEntry.position)
      entry.applicable = entry.applicable || applicable
      if (!itemEntry.alt) entry.alt = false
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
      color: categoryColorForItem(entry.item, data),
      stage: entry.stage,
      alt: entry.alt,
      whenToBuy: entry.whenToBuy,
      howToUse: entry.howToUse,
      applicable: entry.applicable
    }))
    .sort(
      (a, b) =>
        b.count - a.count ||
        Number(b.applicable) - Number(a.applicable) ||
        a.averagePriority - b.averagePriority
    )
}

/**
 * Per-enemy counter items ordered so items covering more selected enemies
 * appear first and highlighted below each enemy, then applicability, then priority.
 */
export function rankByEnemyCounters(
  selectedHeroes: readonly string[],
  activeCategories: readonly string[] | null = null,
  data: CounterItemsData = COUNTER_ITEMS,
  options: CounterFilterOptions = {}
): ByEnemyRow[] {
  const stage = options.stage ?? 'all'
  const playerCtx = resolvePlayerBuildFocus(options.playerHero, options.buildFocus, data)
  const selected = normalizeEnemySelection(selectedHeroes, data)
  const teamCounts = new Map<string, number>()
  const perHero = selected.map((hero) => {
    const items = getHeroCounterItems(hero, activeCategories, data, stage)
    const seen = new Set<string>()
    for (const entry of items) {
      if (seen.has(entry.item)) continue
      seen.add(entry.item)
      teamCounts.set(entry.item, (teamCounts.get(entry.item) ?? 0) + 1)
    }
    return { hero, items }
  })

  return perHero.map(({ hero, items }) => ({
    hero,
    items: items
      .map((entry) => {
        const teamCount = teamCounts.get(entry.item) ?? 1
        return {
          ...entry,
          teamCount,
          highlighted: teamCount >= 2,
          applicable: isEntryApplicable(entry, playerCtx),
          color: categoryColorForItem(entry.item, data)
        }
      })
      .sort(
        (a, b) =>
          b.teamCount - a.teamCount ||
          Number(a.alt) - Number(b.alt) ||
          Number(b.applicable) - Number(a.applicable) ||
          a.position - b.position
      )
  }))
}

/** Build the deep single-enemy Matchup Breakdown grouped into Lane / Mid / Late stages. */
export function getMatchupBreakdown(
  enemyHero: string,
  data: CounterItemsData = COUNTER_ITEMS,
  options: {
    activeCategories?: readonly string[] | null
    playerHero?: string | null
    buildFocus?: BuildFocus | null
  } = {}
): MatchupBreakdown | null {
  const canonical = resolveCounterHero(enemyHero, data)
  if (!canonical) return null
  const playerCtx = resolvePlayerBuildFocus(options.playerHero, options.buildFocus, data)
  const items = getHeroCounterItems(canonical, options.activeCategories ?? null, data, 'all')
  const profile = data.heroProfiles?.[canonical]
  const stages: Record<MatchStage, MatchupBreakdownItem[]> = { lane: [], mid: [], late: [] }
  for (const entry of items) {
    stages[entry.stage].push({
      ...entry,
      color: categoryColorForItem(entry.item, data),
      categories: categoriesForItem(entry.item, data),
      applicable: isEntryApplicable(entry, playerCtx)
    })
  }
  const buyFirst =
    profile?.buyFirst && profile.buyFirst.length > 0
      ? profile.buyFirst
      : items.filter((i) => !i.alt).slice(0, 3).map((i) => i.item)
  return {
    hero: canonical,
    role: profile?.role ?? 'Flex',
    quickAnswer: profile?.quickAnswer ?? items[0]?.reason ?? '',
    buyFirst,
    threats: profile?.threats ?? [],
    stages,
    playerHero: playerCtx.playerHero,
    buildFocus: playerCtx.buildFocus
  }
}

/** Filter Counter Sheet heroes by role ('all' returns all heroes in JSON order). */
export function filterCounterHeroesByRole(
  role: string,
  data: CounterItemsData = COUNTER_ITEMS
): string[] {
  const heroes = Object.keys(data.heroes)
  const target = role.trim().toLowerCase()
  if (!target || target === 'all') return heroes
  return heroes.filter((hero) => (data.heroProfiles?.[hero]?.role ?? '').trim().toLowerCase() === target)
}

/** Every distinct item name that appears in the hero lists or profiles, in first-seen order. */
export function collectHeroCounterItemNames(data: CounterItemsData = COUNTER_ITEMS): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  const add = (name: string): void => {
    if (!name || seen.has(name)) return
    seen.add(name)
    out.push(name)
  }
  for (const items of Object.values(data.heroes)) {
    for (const raw of items) {
      const entry = coerceEntry(raw)
      if (entry) add(entry.item)
    }
  }
  for (const profile of Object.values(data.heroProfiles ?? {})) {
    for (const name of profile.buyFirst) add(name)
    for (const threat of profile.threats) {
      for (const name of threat.items) add(name)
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

export type CounterFileUpgrade =
  | { action: 'seed'; data: CounterItemsData }
  | { action: 'upgrade'; fromVersion: number; backupRaw: string; data: CounterItemsData }
  | { action: 'load'; data: CounterItemsData }
  | { action: 'keep'; data: null }

/**
 * Decide how to handle an editable user Counter Sheet file on startup:
 * - missing file -> seed bundled sheet
 * - older file version than bundled -> back up old text and upgrade to bundled
 * - same or newer valid file -> normalize and load user's file
 * - malformed JSON -> keep last good data
 */
export function resolveCounterFileUpgrade(
  rawText: string | null,
  bundled: CounterItemsData = COUNTER_ITEMS
): CounterFileUpgrade {
  if (rawText === null) return { action: 'seed', data: bundled }
  try {
    const parsed: unknown = JSON.parse(rawText)
    if (!isObj(parsed)) return { action: 'keep', data: null }
    const fileVersion = typeof parsed.version === 'number' ? parsed.version : 1
    const bundledVersion = bundled.version ?? 1
    if (fileVersion < bundledVersion) {
      return { action: 'upgrade', fromVersion: fileVersion, backupRaw: rawText, data: bundled }
    }
    return { action: 'load', data: normalizeCounterData(parsed, bundled) }
  } catch {
    return { action: 'keep', data: null }
  }
}
