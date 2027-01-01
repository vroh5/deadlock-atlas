import { apiGet, httpText } from './api'
import { getCounterData } from './counters'
import type {
  AbilityOrderView,
  ActiveMatch,
  BuildItemView,
  BuildView,
  CounterItemAssetMap,
  HeroAbilityView,
  HeroBaseStatView,
  HeroDetailView,
  HeroGameView,
  HeroInfo,
  HeroPopularItemView,
  HeroPopularStageView,
  HeroStatView,
  HeroStatsPayload,
  HeroTrendView,
  HeroTrendsPayload,
  ItemBestHeroView,
  ItemBonusView,
  ItemDetailView,
  ItemEffectView,
  ItemGameView,
  ItemInfo,
  HeroInsightAbilityEvent,
  HeroInsightItem,
  ItemPerfView,
  ItemStatView,
  ItemStatsPayload,
  MetricMap,
  MetricSummary,
  MatchDetailView,
  MatchItemView,
  MatchPlayerView,
  MatchupView,
  ModeKey,
  PatchChangeView,
  PatchImpactView,
  PatchMover,
  PatchNote,
  PlayerHeroInsightsView,
  PlayerHeroStat,
  PlayerLaningView,
  PlayerMatchRow,
  PlayerPatchView,
  PlayerPerformanceView,
  PlayerProfileView,
  PlayerRankView,
  PlayerSocialEntry,
  PlayerSocialView,
  PlayerSearchHit,
  Tier
} from '@shared/types'
import { parseSteamInput, steam64ToAccountId } from '@shared/steam'
import { tierFromWinRate } from '@shared/tiers'
import { decodeRank } from '@shared/ranks'
import { COUNTER_HEROES, collectHeroCounterItemNames } from '@shared/counterItems'

const DAY = 86400
const HOUR = 3600
const MINUTE = 60

function roundWindow(days: number): number {
  const raw = Math.floor(Date.now() / 1000) - days * DAY
  return Math.floor(raw / 1800) * 1800
}

function modeParams(mode: ModeKey, extra: Record<string, string | number | boolean | undefined> = {}) {
  const base: Record<string, string | number | boolean | undefined> =
    mode === 'ranked'
      ? { game_mode: 'normal', match_mode: 'ranked' }
      : mode === 'unranked'
        ? { game_mode: 'normal', match_mode: 'unranked' }
        : { game_mode: 'street_brawl' }
  return { ...base, ...extra }
}

function toNum(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : fallback
}

function safePercent(part: number, total: number): number {
  if (!total) return 0
  return (part / total) * 100
}

function kdaOf(kills: number, deaths: number, assists: number): number {
  return (kills + assists) / Math.max(1, deaths)
}

function decodeEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
}

/** Turn Steam news BBCode / HTML fragments into readable plain text. */
function cleanHtmlToText(input: string): string {
  return decodeEntities(
    (input ?? '')
      // Steam BBCode media blocks (inline images, YouTube previews, videos).
      .replace(/\[img[^\]]*\][\s\S]*?\[\/img\]/gi, ' ')
      .replace(/\[img[^\]]*\]/gi, ' ')
      .replace(/\[previewyoutube[^\]]*\][\s\S]*?\[\/previewyoutube\]/gi, ' ')
      .replace(/\[video[^\]]*\][\s\S]*?\[\/video\]/gi, ' ')
      // Steam asset placeholders such as {STEAM_CLAN_IMAGE}/45164767/abc.png
      .replace(/\{STEAM_[A-Z0-9_]+\}(?:\/[^\s[]*)?/g, ' ')
      // Links keep their visible label.
      .replace(/\[url=[^\]]*\]([\s\S]*?)\[\/url\]/gi, '$1')
      .replace(/\[url\]([\s\S]*?)\[\/url\]/gi, '$1')
      // Headings, lists, quotes and rules become line breaks / bullets.
      .replace(/\[h[1-6]\]([\s\S]*?)\[\/h[1-6]\]/gi, '\n$1\n')
      .replace(/\[list\]|\[\/list\]|\[hr\]|\[\/hr\]|\[quote[^\]]*\]|\[\/quote\]/gi, '\n')
      .replace(/\[\*\]/gi, '• ')
      .replace(/\[\/?[a-z0-9=#,_\-\s]+\]/gi, '')
      // Simple HTML fragments that sometimes sneak into the feed.
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:p|div|li|h[1-6])>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/\r/g, '')
      .replace(/[ \t]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  )
}

// ---------------------------------------------------------------------- heroes

interface RawHeroPopularItem {
  item_id?: number
  class_name?: string
  pick_pct?: number
  winrate_pct?: number
}

interface RawHero {
  id: number
  name: string
  description?: { role?: string; playstyle?: string; lore?: string }
  images?: Record<string, string>
  complexity?: number
  tags?: string[]
  hero_type?: string
  items?: Record<string, string>
  starting_stats?: Record<string, { value?: unknown; display_stat_name?: string }>
  popular_items?: {
    timestamp?: number
    early_game?: RawHeroPopularItem[]
    mid_game?: RawHeroPopularItem[]
    late_game?: RawHeroPopularItem[]
  }
  player_selectable?: boolean
  disabled?: boolean
  in_development?: boolean
}

let heroesPromise: Promise<HeroInfo[]> | null = null

export function getHeroes(): Promise<HeroInfo[]> {
  if (!heroesPromise) {
    heroesPromise = loadHeroes().catch((err) => {
      heroesPromise = null
      throw err
    })
  }
  return heroesPromise
}

let rawHeroesPromise: Promise<RawHero[]> | null = null

/** Full cached hero assets (abilities, base stats, popular items). */
function getRawHeroes(): Promise<RawHero[]> {
  if (!rawHeroesPromise) {
    rawHeroesPromise = apiGet<RawHero[]>(
      '/v1/assets/heroes',
      { only_active: true, language: 'english' },
      { ttlMs: 24 * HOUR * 1000, disk: true }
    ).catch((err) => {
      rawHeroesPromise = null
      throw err
    })
  }
  return rawHeroesPromise
}

async function loadHeroes(): Promise<HeroInfo[]> {
  const raw = await getRawHeroes()
  const list = raw
    .filter((h) => h && h.name && (h.player_selectable ?? true) !== false)
    .map<HeroInfo>((h) => {
      const images = h.images ?? {}
      return {
        id: h.id,
        name: h.name,
        role: cleanHtmlToText(h.description?.role ?? '').replace(/\s+/g, ' ').trim(),
        heroType: h.hero_type ?? '',
        playstyle: cleanHtmlToText(h.description?.playstyle ?? ''),
        lore: cleanHtmlToText(h.description?.lore ?? ''),
        description: cleanHtmlToText(h.description?.playstyle ?? '') || cleanHtmlToText(h.description?.lore ?? ''),
        image: images.icon_image_small_webp || images.icon_image_small || '',
        card: images.icon_hero_card_webp || images.hero_card_critical_webp || images.icon_hero_card || '',
        minimap: images.minimap_image_webp || images.minimap_image || '',
        complexity: toNum(h.complexity, 0),
        tags: Array.isArray(h.tags) ? h.tags : [],
        hue: (h.id * 47 + 13) % 360
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
  if (!list.length) throw new Error('Hero assets came back empty')
  return list
}

export async function getHeroMap(): Promise<Map<number, HeroInfo>> {
  const heroes = await getHeroes()
  return new Map(heroes.map((h) => [h.id, h]))
}

// ----------------------------------------------------------------------- items

interface RawItemProperty {
  value?: unknown
  label?: string
  postfix?: string
  css_class?: string
  tooltip_section?: string
  tooltip_is_important?: boolean
  tooltip_is_elevated?: boolean
}

interface RawItemTooltipSection {
  section_type?: string
  section_attributes?: Array<{
    loc_string?: string
    properties?: string[]
    important_properties?: string[]
    elevated_properties?: string[]
  }>
}

interface RawItemUpgrade {
  property_upgrades?: Array<{ name?: string; bonus?: unknown }>
}

interface RawItem {
  id: number
  name?: string
  type?: string
  class_name?: string
  item_slot_type?: string
  item_tier?: number
  cost?: number
  image?: string
  image_webp?: string
  shop_image?: string
  shop_image_webp?: string
  shopable?: boolean
  description?: unknown
  disabled?: boolean
  activation?: string
  ability_type?: string
  is_active_item?: boolean
  properties?: Record<string, RawItemProperty>
  tooltip_sections?: RawItemTooltipSection[]
  upgrades?: RawItemUpgrade[]
}

export interface ItemCatalog {
  upgrades: ItemInfo[]
  byId: Map<number, ItemInfo>
  rawById: Map<number, RawItem>
  rawByClassName: Map<string, RawItem>
}

let catalogPromise: Promise<ItemCatalog> | null = null

export function getItemCatalog(): Promise<ItemCatalog> {
  if (!catalogPromise) {
    catalogPromise = loadItems().catch((err) => {
      catalogPromise = null
      throw err
    })
  }
  return catalogPromise
}

function descriptionText(desc: unknown): string {
  if (typeof desc === 'string') return cleanHtmlToText(desc)
  if (desc && typeof desc === 'object') {
    const obj = desc as Record<string, unknown>
    for (const key of ['description', 'desc', 'lore']) {
      if (typeof obj[key] === 'string') return cleanHtmlToText(obj[key] as string)
    }
  }
  return ''
}

async function loadItems(): Promise<ItemCatalog> {
  const raw = await apiGet<RawItem[]>('/v1/assets/items', { language: 'english' }, { ttlMs: 24 * HOUR * 1000, disk: true })
  const byId = new Map<number, ItemInfo>()
  const rawById = new Map<number, RawItem>()
  const rawByClassName = new Map<string, RawItem>()
  const upgrades: ItemInfo[] = []
  for (const r of raw) {
    if (!r || typeof r.id !== 'number' || !r.name) continue
    if (r.type !== 'upgrade' && r.type !== 'ability') continue
    const info: ItemInfo = {
      id: r.id,
      name: r.name,
      type: r.type,
      slot: r.item_slot_type ?? '',
      tier: toNum(r.item_tier, 0),
      cost: toNum(r.cost, 0),
      image: r.image_webp || r.image || r.shop_image_webp || r.shop_image || '',
      description: descriptionText(r.description),
      shopable: Boolean(r.shopable) || r.type === 'ability'
    }
    byId.set(r.id, info)
    rawById.set(r.id, r)
    if (typeof r.class_name === 'string' && r.class_name) rawByClassName.set(r.class_name, r)
    if (r.type === 'upgrade' && !r.disabled) upgrades.push(info)
  }
  upgrades.sort((a, b) => a.tier - b.tier || a.cost - b.cost || a.name.localeCompare(b.name))
  return { upgrades, byId, rawById, rawByClassName }
}

// ------------------------------------------------- counter-item assets (popup)

let counterItemAssetsPromise: Promise<CounterItemAssetMap> | null = null

/**
 * Soul costs and shop icons for the items named in counter-items.json, taken
 * from the cached deadlock-api.com `/v1/assets/items` response (24h disk cache).
 */
export function getCounterItemAssets(): Promise<CounterItemAssetMap> {
  if (!counterItemAssetsPromise) {
    counterItemAssetsPromise = loadCounterItemAssets().catch((err) => {
      counterItemAssetsPromise = null
      throw err
    })
  }
  return counterItemAssetsPromise
}

async function loadCounterItemAssets(): Promise<CounterItemAssetMap> {
  const raw = await apiGet<RawItem[]>(
    '/v1/assets/items',
    { language: 'english' },
    { ttlMs: 24 * HOUR * 1000, disk: true }
  )
  const byName = new Map<string, RawItem>()
  for (const r of raw) {
    if (!r || r.type !== 'upgrade' || typeof r.name !== 'string' || r.disabled) continue
    const key = r.name.toLowerCase()
    if (!byName.has(key)) byName.set(key, r)
  }
  const map: CounterItemAssetMap = {}
  for (const name of collectHeroCounterItemNames()) {
    const r = byName.get(name.toLowerCase())
    const cost = toNum(r?.cost, 0)
    if (!r || cost <= 0) continue
    map[name] = {
      id: toNum(r.id, 0),
      name: r.name ?? name,
      cost,
      slot: r.item_slot_type ?? '',
      tier: toNum(r.item_tier, 0),
      // Prefer the shop image, which is square and reads well at icon size.
      image: r.shop_image_webp || r.shop_image || r.image_webp || r.image || ''
    }
  }
  return map
}

let counterHeroImagesPromise: Promise<Record<string, string>> | null = null

/** Hero portraits keyed by lowercased counter-items.json hero name. */
export function getCounterHeroImages(): Promise<Record<string, string>> {
  if (!counterHeroImagesPromise) {
    counterHeroImagesPromise = loadCounterHeroImages().catch((err) => {
      counterHeroImagesPromise = null
      throw err
    })
  }
  return counterHeroImagesPromise
}

async function loadCounterHeroImages(): Promise<Record<string, string>> {
  const heroes = await getHeroes()
  const byName = new Map(heroes.map((h) => [h.name.trim().toLowerCase(), h] as const))
  const out: Record<string, string> = {}
  for (const name of COUNTER_HEROES) {
    const hero = byName.get(name.trim().toLowerCase())
    const image = hero?.image || hero?.card || ''
    if (image) out[name.toLowerCase()] = image
  }
  return out
}

// ------------------------------------------------------------------ hero stats

interface RawHeroStat {
  hero_id: number
  wins?: number
  losses?: number
  matches?: number
  total_kills?: number
  total_deaths?: number
  total_assists?: number
  total_net_worth?: number
  total_player_damage?: number
  total_player_damage_taken?: number
  [key: string]: unknown
}

async function fetchHeroStatsRaw(
  mode: ModeKey,
  window: { minUnix: number; maxUnix?: number }
): Promise<RawHeroStat[]> {
  return apiGet<RawHeroStat[]>(
    '/v1/analytics/hero-stats',
    modeParams(mode, {
      min_unix_timestamp: window.minUnix,
      max_unix_timestamp: window.maxUnix,
      bucket: 'no_bucket'
    }),
    { ttlMs: 10 * MINUTE * 1000, disk: true }
  )
}

function mapHeroStats(raw: RawHeroStat[], heroes: HeroInfo[], minMatches: number): { list: HeroStatView[]; totalMatches: number } {
  const byId = new Map(heroes.map((h) => [h.id, h]))
  const totalMatches = raw.reduce((sum, r) => sum + toNum(r.matches, 0), 0)
  const list = raw
    .filter((r) => byId.has(r.hero_id) && toNum(r.matches, 0) >= minMatches)
    .map<HeroStatView>((r) => {
      const hero = byId.get(r.hero_id)!
      const matches = toNum(r.matches, 0)
      const wins = toNum(r.wins, 0)
      const wr = safePercent(wins, matches)
      return {
        heroId: r.hero_id,
        name: hero.name,
        role: hero.role,
        heroType: hero.heroType,
        image: hero.image,
        card: hero.card,
        matches,
        wins,
        losses: toNum(r.losses, Math.max(0, matches - wins)),
        winRate: wr,
        pickRate: safePercent(matches, totalMatches),
        tier: tierFromWinRate(wr),
        kda: kdaOf(toNum(r.total_kills), toNum(r.total_deaths), toNum(r.total_assists)),
        rank: 0
      }
    })
    .sort((a, b) => b.winRate - a.winRate || b.matches - a.matches)
  list.forEach((row, i) => {
    row.rank = i + 1
  })
  return { list, totalMatches }
}

export async function getHeroStats(mode: ModeKey, minMatches?: number): Promise<HeroStatsPayload> {
  const threshold = minMatches ?? (mode === 'brawl' ? 20 : 50)
  const [raw, heroes] = await Promise.all([fetchHeroStatsRaw(mode, { minUnix: roundWindow(30) }), getHeroes()])
  const { list, totalMatches } = mapHeroStats(raw, heroes, threshold)
  return { mode, list, totalMatches, updatedAt: Date.now(), minMatches: threshold }
}

// ------------------------------------------------------------------ hero trends

const TREND_DAYS = 14
const TREND_PERIOD_DAYS = 7

/**
 * Daily win rate for the last 14 days, plus the change between the last 7 days
 * and the 7 days before. Uses one hero-stats call with a daily bucket.
 */
export async function getHeroTrends(mode: ModeKey): Promise<HeroTrendsPayload> {
  const now = Math.floor(Date.now() / 1000)
  const start = roundWindow(TREND_DAYS)
  const split = now - TREND_PERIOD_DAYS * DAY
  const minWindowMatches = mode === 'brawl' ? 40 : 200
  const [raw, heroes] = await Promise.all([
    apiGet<RawHeroStat[]>(
      '/v1/analytics/hero-stats',
      modeParams(mode, {
        min_unix_timestamp: start,
        max_unix_timestamp: now,
        bucket: 'start_time_day'
      }),
      { ttlMs: 10 * MINUTE * 1000, disk: true }
    ),
    getHeroes()
  ])

  interface Acc {
    days: Map<number, { wins: number; matches: number }>
    recentWins: number
    recentMatches: number
    priorWins: number
    priorMatches: number
  }
  const acc = new Map<number, Acc>()
  for (const r of raw) {
    const matches = toNum(r.matches)
    if (!Number.isFinite(r.hero_id) || matches <= 0) continue
    const heroId = r.hero_id
    const wins = toNum(r.wins)
    const bucket = toNum(r.bucket)
    let a = acc.get(heroId)
    if (!a) {
      a = { days: new Map(), recentWins: 0, recentMatches: 0, priorWins: 0, priorMatches: 0 }
      acc.set(heroId, a)
    }
    if (bucket >= start) {
      const day = a.days.get(bucket) ?? { wins: 0, matches: 0 }
      day.wins += wins
      day.matches += matches
      a.days.set(bucket, day)
    }
    if (bucket >= split) {
      a.recentWins += wins
      a.recentMatches += matches
    } else {
      a.priorWins += wins
      a.priorMatches += matches
    }
  }

  const heroMap = new Map(heroes.map((h) => [h.id, h]))
  const byHero: Record<number, HeroTrendView> = {}
  const movers: HeroTrendView[] = []
  for (const [heroId, a] of acc) {
    const hero = heroMap.get(heroId)
    if (!hero) continue
    const series = [...a.days.entries()]
      .sort((x, y) => x[0] - y[0])
      .map(([, d]) => safePercent(d.wins, d.matches))
    if (series.length < 3) continue
    const comparable = a.recentMatches >= minWindowMatches && a.priorMatches >= minWindowMatches
    const winRate = safePercent(a.recentWins, a.recentMatches)
    const priorWinRate = safePercent(a.priorWins, a.priorMatches)
    const view: HeroTrendView = {
      heroId,
      name: hero.name,
      image: hero.image,
      winRate,
      priorWinRate,
      delta: comparable ? winRate - priorWinRate : null,
      series,
      matches: a.recentMatches + a.priorMatches
    }
    byHero[heroId] = view
    if (view.delta !== null) movers.push(view)
  }

  const risers = movers
    .filter((m) => (m.delta ?? 0) > 0.05)
    .sort((a, b) => (b.delta ?? 0) - (a.delta ?? 0))
    .slice(0, 5)
  const fallers = movers
    .filter((m) => (m.delta ?? 0) < -0.05)
    .sort((a, b) => (a.delta ?? 0) - (b.delta ?? 0))
    .slice(0, 5)

  return {
    mode,
    days: TREND_DAYS,
    minWindowMatches,
    byHero,
    risers,
    fallers,
    updatedAt: Date.now()
  }
}

// -------------------------------------------------------- counter / synergy data

export interface CounterCell {
  wins: number
  matches: number
}

const matrixCache = new Map<string, { exp: number; data: Map<string, CounterCell> }>()

export async function getCounterMatrix(mode: ModeKey): Promise<Map<string, CounterCell>> {
  const cached = matrixCache.get(mode)
  if (cached && cached.exp > Date.now()) return cached.data
  interface RawCounter {
    hero_id: number
    enemy_hero_id: number
    wins?: number
    matches_played?: number
  }
  const raw = await apiGet<RawCounter[]>(
    '/v1/analytics/hero-counter-stats',
    modeParams(mode, {
      min_matches: mode === 'brawl' ? 25 : 50,
      min_unix_timestamp: roundWindow(30)
    }),
    { ttlMs: 12 * HOUR * 1000, disk: true, timeoutMs: 25_000 }
  )
  const map = new Map<string, CounterCell>()
  for (const r of raw) {
    if (typeof r.hero_id !== 'number' || typeof r.enemy_hero_id !== 'number') continue
    map.set(`${r.hero_id}:${r.enemy_hero_id}`, {
      wins: toNum(r.wins),
      matches: toNum(r.matches_played)
    })
  }
  matrixCache.set(mode, { exp: Date.now() + 12 * HOUR * 1000, data: map })
  return map
}

// ------------------------------------------------------------------ hero detail

interface RawBuildStat {
  hero_id: number
  hero_build_id: number
  wins?: number
  losses?: number
  matches?: number
}

interface RawAbilityOrder {
  abilities?: number[]
  avg_upgrade_times_s?: number[]
  wins?: number
  losses?: number
  matches?: number
}

interface RawBuildDetail {
  hero_build?: {
    hero_build_id?: number
    name?: string
    description?: string
    details?: {
      mod_categories?: Array<{ name?: string; mods?: Array<{ ability_id?: number }> }>
    }
  }
}

async function loadBuildDetail(heroId: number, buildId: number): Promise<RawBuildDetail | null> {
  try {
    return await apiGet<RawBuildDetail>(`/v1/builds/${heroId}/${buildId}`, undefined, {
      ttlMs: 12 * HOUR * 1000,
      disk: true,
      timeoutMs: 12_000
    })
  } catch {
    return null
  }
}

async function fetchBuildViews(heroId: number, mode: ModeKey): Promise<BuildView[]> {
  const raw = await apiGet<RawBuildStat[]>(
    '/v1/analytics/hero-build-stats',
    modeParams(mode, {
      hero_ids: heroId,
      min_matches: mode === 'brawl' ? 15 : 30,
      min_unix_timestamp: roundWindow(30)
    }),
    { ttlMs: 30 * MINUTE * 1000, disk: true }
  )
  const top = [...raw]
    .filter((b) => toNum(b.matches, 0) > 0)
    .sort((a, b) => toNum(b.matches) - toNum(a.matches))
    .slice(0, 4)
  const catalog = await getItemCatalog()
  const details = await Promise.all(top.map((b) => loadBuildDetail(heroId, b.hero_build_id)))
  return top.map<BuildView>((b, i) => {
    const detail = details[i]
    const mods = detail?.hero_build?.details?.mod_categories?.flatMap((c) => c.mods ?? []) ?? []
    const items: BuildItemView[] = []
    const seen = new Set<number>()
    for (const mod of mods) {
      const id = mod.ability_id
      if (typeof id !== 'number' || seen.has(id)) continue
      const asset = catalog.byId.get(id)
      if (!asset) continue
      seen.add(id)
      items.push({ id, name: asset.name, image: asset.image })
    }
    const matches = toNum(b.matches)
    const wins = toNum(b.wins)
    return {
      buildId: b.hero_build_id,
      name: detail?.hero_build?.name?.trim() || `Community build #${b.hero_build_id}`,
      description: cleanHtmlToText(detail?.hero_build?.description ?? '').slice(0, 180),
      winRate: safePercent(wins, matches),
      matches,
      wins,
      items
    }
  })
}

async function fetchAbilityOrders(heroId: number, mode: ModeKey, heroMatches: number): Promise<AbilityOrderView[]> {
  const raw = await apiGet<RawAbilityOrder[]>(
    '/v1/analytics/ability-order-stats',
    modeParams(mode, {
      hero_id: heroId,
      min_matches: mode === 'brawl' ? 20 : 40,
      min_unix_timestamp: roundWindow(30)
    }),
    { ttlMs: 60 * MINUTE * 1000, disk: true, timeoutMs: 30_000 }
  )
  const catalog = await getItemCatalog()
  const minSamples = Math.max(mode === 'brawl' ? 20 : 40, Math.floor(heroMatches * 0.01))
  const top = raw
    .filter((r) => toNum(r.matches) >= minSamples && Array.isArray(r.abilities) && r.abilities.length > 0)
    .sort((a, b) => {
      const wrA = safePercent(toNum(a.wins), toNum(a.matches))
      const wrB = safePercent(toNum(b.wins), toNum(b.matches))
      return wrB - wrA || toNum(b.matches) - toNum(a.matches)
    })
    .slice(0, 3)
  return top.map<AbilityOrderView>((r) => {
    const matches = toNum(r.matches)
    const abilities = (r.abilities ?? []).map((id) => {
      const asset = catalog.byId.get(id)
      return { id, name: asset?.name ?? 'Ability', image: asset?.image ?? '' }
    })
    return {
      abilities,
      winRate: safePercent(toNum(r.wins), matches),
      matches,
      avgUpgradeTimes: Array.isArray(r.avg_upgrade_times_s) ? r.avg_upgrade_times_s.map((n) => toNum(n)) : []
    }
  })
}

interface RawItemStat {
  item_id: number
  wins?: number
  losses?: number
  matches?: number
  sold?: number
  avg_buy_time_s?: number
}

async function fetchItemPerfForHero(heroId: number, mode: ModeKey, heroMatches: number): Promise<ItemPerfView[]> {
  const raw = await apiGet<RawItemStat[]>(
    '/v1/analytics/item-stats',
    modeParams(mode, {
      hero_ids: heroId,
      min_matches: mode === 'brawl' ? 25 : 60,
      min_unix_timestamp: roundWindow(30)
    }),
    { ttlMs: 30 * MINUTE * 1000, disk: true, timeoutMs: 25_000 }
  )
  const catalog = await getItemCatalog()
  return raw
    .map<ItemPerfView | null>((r) => {
      const asset = catalog.byId.get(r.item_id)
      if (!asset || asset.type !== 'upgrade') return null
      const matches = toNum(r.matches)
      if (matches <= 0) return null
      return {
        itemId: r.item_id,
        name: asset.name,
        image: asset.image,
        slot: asset.slot,
        tier: asset.tier,
        cost: asset.cost,
        winRate: safePercent(toNum(r.wins), matches),
        pickRate: safePercent(matches, heroMatches),
        matches,
        avgBuyTimeS: r.avg_buy_time_s ?? null
      }
    })
    .filter((x): x is ItemPerfView => x !== null)
    .sort((a, b) => b.winRate - a.winRate || b.matches - a.matches)
    .slice(0, 9)
}

export async function getHeroDetail(heroId: number, mode: ModeKey): Promise<HeroDetailView> {
  const [statsPayload, heroes, matrix, builds, abilities, items] = await Promise.all([
    getHeroStats(mode, mode === 'brawl' ? 20 : 50),
    getHeroes(),
    getCounterMatrix(mode),
    fetchBuildViews(heroId, mode).catch(() => [] as BuildView[]),
    Promise.resolve<AbilityOrderView[]>([]),
    Promise.resolve<ItemPerfView[]>([])
  ])
  void abilities
  void items

  const hero = heroes.find((h) => h.id === heroId)
  if (!hero) throw new Error(`Unknown hero id ${heroId}`)
  const stat =
    statsPayload.list.find((s) => s.heroId === heroId) ??
    ({
      heroId,
      name: hero.name,
      role: hero.role,
      heroType: hero.heroType,
      image: hero.image,
      card: hero.card,
      matches: 0,
      wins: 0,
      losses: 0,
      winRate: 0,
      pickRate: 0,
      tier: 'D',
      kda: 0,
      rank: 0
    } satisfies HeroStatView)

  const byId = new Map(heroes.map((h) => [h.id, h]))
  const minMatchup = mode === 'brawl' ? 25 : 50
  const counters: MatchupView[] = []
  const favored: MatchupView[] = []
  for (const other of heroes) {
    if (other.id === heroId) continue
    const vsMe = matrix.get(`${other.id}:${heroId}`)
    if (vsMe && vsMe.matches >= minMatchup) {
      counters.push({
        heroId: other.id,
        name: other.name,
        image: other.image,
        winRate: safePercent(vsMe.wins, vsMe.matches),
        matches: vsMe.matches
      })
    }
    const mineVs = matrix.get(`${heroId}:${other.id}`)
    if (mineVs && mineVs.matches >= minMatchup) {
      favored.push({
        heroId: other.id,
        name: other.name,
        image: other.image,
        winRate: safePercent(mineVs.wins, mineVs.matches),
        matches: mineVs.matches
      })
    }
  }
  counters.sort((a, b) => b.winRate - a.winRate)
  favored.sort((a, b) => b.winRate - a.winRate)

  const [abilityOrders, itemPerf] = await Promise.all([
    fetchAbilityOrders(heroId, mode, stat.matches).catch(() => [] as AbilityOrderView[]),
    fetchItemPerfForHero(heroId, mode, stat.matches).catch(() => [] as ItemPerfView[])
  ])

  void byId
  return {
    mode,
    hero,
    stats: stat,
    counters: counters.slice(0, 6),
    favored: favored.slice(0, 6),
    builds,
    abilities: abilityOrders,
    items: itemPerf,
    updatedAt: Date.now()
  }
}

// ------------------------------------------------------------------ item stats

// ------------------------------------------------------------------ patch notes

interface RawPatch {
  title?: string
  pub_date?: string
  link?: string
  guid?: { text?: string }
}

/** Patch title looks like "09-29-2026" or "09-16-2026 Update". */
function patchTitleDate(title: string): number {
  const m = title.match(/(\d{1,2})-(\d{1,2})-(\d{4})/)
  if (!m) return 0
  const ms = Date.parse(`${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}T00:00:00Z`)
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0
}

/** Real update times from deadlock-api's manually kept big-days list, newest first. */
async function getBigDays(): Promise<number[]> {
  try {
    const raw = await apiGet<string[]>('/v1/patches/big-days', undefined, {
      ttlMs: 30 * MINUTE * 1000,
      disk: true,
      timeoutMs: 15_000
    })
    return raw
      .map((iso) => Math.floor(Date.parse(iso) / 1000))
      .filter((n) => Number.isFinite(n) && n > 0)
      .sort((a, b) => b - a)
  } catch {
    return []
  }
}

/** Latest Deadlock patch from deadlock-api's patch feed. */
export async function getLatestPatch(): Promise<PatchNote | null> {
  const [raw, bigDays] = await Promise.all([
    apiGet<RawPatch[]>('/v1/patches', undefined, { ttlMs: 30 * MINUTE * 1000, disk: true, timeoutMs: 15_000 }),
    getBigDays()
  ])
  if (!Array.isArray(raw) || raw.length === 0) return null
  const sorted = raw
    .filter((p) => p && typeof p.title === 'string' && p.title.trim())
    .sort((a, b) => (Date.parse(b.pub_date ?? '') || 0) - (Date.parse(a.pub_date ?? '') || 0))
  const latest = sorted[0]
  if (!latest) return null
  const titleDate = patchTitleDate(latest.title ?? '')
  // The forum post can go up later than the update. Prefer the announcement time
  // from big-days when it lands near the date in the title.
  const bigDay = bigDays.find((d) => titleDate > 0 && Math.abs(d - titleDate) <= 2 * DAY)
  const date = bigDay ?? titleDate ?? Math.floor((Date.parse(latest.pub_date ?? '') || 0) / 1000)
  if (!date) return null
  const title = (latest.title ?? '').trim()
  return {
    id: latest.guid?.text || latest.link || title || String(date),
    title,
    date,
    url: latest.link ?? ''
  }
}

const impactCache = new Map<string, { exp: number; data: PatchImpactView }>()
const PATCH_MIN_MATCHES = 30

/**
 * Hero win rates in the 14 days before the latest patch compared with up to
 * 7 days after it. This is a before/after comparison, not a cause analysis.
 */
export async function getPatchImpact(mode: ModeKey): Promise<PatchImpactView> {
  const patch = await getLatestPatch()
  if (!patch) throw new Error('No patch notes are available yet.')
  const key = `${mode}:${patch.date}`
  const cached = impactCache.get(key)
  if (cached && cached.exp > Date.now()) return cached.data

  const now = Math.floor(Date.now() / 1000)
  const beforeStart = patch.date - 14 * DAY
  const beforeEnd = patch.date
  const afterStart = patch.date
  const afterEnd = Math.min(now, patch.date + 7 * DAY)
  if (afterEnd - afterStart < 6 * HOUR) {
    throw new Error('This patch is too new to measure its impact yet. Check back in a few hours.')
  }

  const [beforeRaw, afterRaw, heroes] = await Promise.all([
    fetchHeroStatsRaw(mode, { minUnix: beforeStart, maxUnix: beforeEnd }),
    fetchHeroStatsRaw(mode, { minUnix: afterStart, maxUnix: afterEnd }),
    getHeroes()
  ])
  const heroMap = new Map(heroes.map((h) => [h.id, h]))
  const beforeMap = new Map<number, { wins: number; matches: number }>()
  for (const r of beforeRaw) beforeMap.set(r.hero_id, { wins: toNum(r.wins), matches: toNum(r.matches) })
  const movers: PatchMover[] = []
  for (const r of afterRaw) {
    const hero = heroMap.get(r.hero_id)
    const before = beforeMap.get(r.hero_id)
    if (!hero || !before) continue
    const afterMatches = toNum(r.matches)
    if (before.matches < PATCH_MIN_MATCHES || afterMatches < PATCH_MIN_MATCHES) continue
    const beforeWr = safePercent(before.wins, before.matches)
    const afterWr = safePercent(toNum(r.wins), afterMatches)
    movers.push({
      heroId: hero.id,
      name: hero.name,
      image: hero.image,
      before: beforeWr,
      after: afterWr,
      delta: afterWr - beforeWr,
      matches: afterMatches
    })
  }
  const heroRisers = movers
    .filter((m) => m.delta > 0.05)
    .sort((a, b) => b.delta - a.delta)
    .slice(0, 5)
  const heroFallers = movers
    .filter((m) => m.delta < -0.05)
    .sort((a, b) => a.delta - b.delta)
    .slice(0, 5)

  const result: PatchImpactView = {
    patch,
    heroRisers,
    heroFallers,
    sampleAfter: afterRaw.reduce((sum, r) => sum + toNum(r.matches), 0),
    computedAt: Date.now()
  }
  impactCache.set(key, { exp: Date.now() + 60 * MINUTE * 1000, data: result })
  return result
}

export async function getItemStats(mode: ModeKey): Promise<ItemStatsPayload> {
  const [raw, catalog, heroStats] = await Promise.all([
    apiGet<RawItemStat[]>(
      '/v1/analytics/item-stats',
      modeParams(mode, {
        min_matches: mode === 'brawl' ? 60 : 250,
        min_unix_timestamp: roundWindow(30)
      }),
      { ttlMs: 30 * MINUTE * 1000, disk: true, timeoutMs: 30_000 }
    ),
    getItemCatalog(),
    getHeroStats(mode, 0)
  ])
  const totalMatches = heroStats.totalMatches || 1
  const counterNames = new Set(collectHeroCounterItemNames(getCounterData()).map((n) => n.trim().toLowerCase()))
  // One row per shop item from the full item catalog, with stats when present.
  // Items below the analytics sample size stay in the list with zero matches.
  const statsById = new Map<number, RawItemStat>()
  for (const r of raw) {
    if (r && typeof r.item_id === 'number') statsById.set(r.item_id, r)
  }
  const list: ItemPerfView[] = []
  for (const asset of catalog.upgrades) {
    if (asset.type !== 'upgrade' || !asset.shopable) continue
    const slot = asset.slot.toLowerCase()
    if (slot !== 'weapon' && slot !== 'vitality' && slot !== 'spirit') continue
    if (!(asset.cost > 0)) continue
    const r = statsById.get(asset.id)
    const matches = r ? toNum(r.matches) : 0
    const rawItem = catalog.rawById.get(asset.id)
    const activation = rawItem?.activation ?? ''
    const isActive = Boolean(rawItem?.is_active_item)
    const desc = (rawItem?.description ?? {}) as { desc?: string }
    list.push({
      itemId: asset.id,
      name: asset.name,
      image: asset.image,
      slot: asset.slot,
      tier: asset.tier,
      cost: asset.cost,
      activation,
      isActive,
      description: cleanGameHtml(typeof desc.desc === 'string' ? desc.desc : '') || asset.description,
      isCounter: counterNames.has(asset.name.trim().toLowerCase()),
      winRate: r && matches > 0 ? safePercent(toNum(r.wins), matches) : 0,
      pickRate: r && matches > 0 ? safePercent(matches, totalMatches) : 0,
      matches,
      avgBuyTimeS: r?.avg_buy_time_s ?? null
    })
  }
  list.sort((a, b) => b.winRate - a.winRate || b.pickRate - a.pickRate || a.name.localeCompare(b.name))
  return { mode, list, totalMatches, updatedAt: Date.now() }
}

// ---------------------------------------------------------------------- game intel

const SMALL_WORDS = new Set(['of', 'and', 'the', 'to', 'in', 'per', 'from', 'for', 'on', 'a', 'an'])

/** Turn a game token such as "max_move_speed" or "BonusFireRate" into a readable label. */
function humanizeToken(token: string): string {
  const spaced = token
    .replace(/Percent(?![a-z])/g, ' %')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!spaced) return ''
  return spaced
    .split(' ')
    .map((word, i) => {
      const lower = word.toLowerCase()
      if (lower === 'ooc') return 'OOC'
      if (lower === 'dps') return 'DPS'
      if (lower === 'hp') return 'HP'
      if (lower === 'npc') return 'NPC'
      if (i > 0 && SMALL_WORDS.has(lower)) return lower
      return word.charAt(0).toUpperCase() + word.slice(1)
    })
    .join(' ')
}

function trimNumber(n: number): string {
  if (!Number.isFinite(n)) return ''
  return String(Math.round(n * 1000) / 1000)
}

/** Game text sometimes carries long floats such as +25.199999; round them for display. */
function tidyNumbers(text: string): string {
  return text.replace(/\b(\d+\.\d{3,})\b/g, (m) => String(Math.round(Number(m) * 100) / 100))
}

/** Game ability/item HTML: drop inline SVG icons, keep real <br> line breaks, then clean. */
function cleanGameHtml(input: string): string {
  const stripped = (input ?? '')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/[ \t]*\n[ \t]*/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
  return tidyNumbers(cleanHtmlToText(stripped))
}

function withPostfix(value: unknown, postfix?: string): string {
  const s = value === null || value === undefined ? '' : String(value).trim()
  if (!s) return ''
  if (!postfix) return s
  // Values that already carry a unit ("7m") are shown as they are.
  return /[a-zA-Z%]$/.test(s) ? s : `${s}${postfix}`
}

function formatBonus(raw: unknown, postfix?: string): string {
  if (typeof raw === 'number') return `${raw > 0 ? '+' : ''}${trimNumber(raw)}${postfix ?? ''}`
  const s = raw === null || raw === undefined ? '' : String(raw).trim()
  if (!s) return ''
  const n = Number(s)
  if (Number.isFinite(n)) return `${n > 0 ? '+' : ''}${s}${postfix ?? ''}`
  return /^[0-9]/.test(s) ? `+${s}` : s
}

function abilityKindLabel(kind: string): string {
  if (kind === 'signature') return 'Ability'
  if (kind === 'ultimate') return 'Ultimate'
  if (kind === 'innate') return 'Innate'
  if (kind === 'melee') return 'Melee'
  return kind ? humanizeToken(kind) : 'Ability'
}

/** The four signature abilities. Melee, dash, parry, jump, slide, mantle and zipline slots are left out. */
const HERO_ABILITY_SLOTS = ['signature1', 'signature2', 'signature3', 'signature4']

function buildAbilityView(slot: string, ab: RawItem | undefined): HeroAbilityView | null {
  if (!ab || ab.type !== 'ability') return null
  const name = (ab.name ?? '').trim()
  if (!name || name.startsWith('citadel_ability_')) return null
  const desc = (ab.description ?? {}) as { desc?: string; quip?: string; t1_desc?: string; t2_desc?: string; t3_desc?: string }
  const props = ab.properties ?? {}
  const kind = ab.ability_type ?? ''
  const cooldownProp = props.AbilityCooldown
  const cooldownValue = cooldownProp ? Number(cooldownProp.value) : 0
  const cooldown = cooldownProp && Number.isFinite(cooldownValue) && cooldownValue > 0 ? withPostfix(cooldownProp.value, cooldownProp.postfix ?? 's') : null

  const stats: Array<{ label: string; value: string }> = []
  const coreKeys = ['AbilityCharges', 'AbilityDuration', 'AbilityCastRange', 'AbilityCastDelay', 'AbilityCastRange', 'AbilityResourceCost']
  const seenKeys = new Set<string>()
  for (const key of coreKeys) {
    if (seenKeys.has(key)) continue
    seenKeys.add(key)
    const prop = props[key]
    if (!prop) continue
    const num = Number(prop.value)
    if (!prop.value || (Number.isFinite(num) && num === 0)) continue
    const label = prop.label || humanizeToken(key)
    const value = withPostfix(prop.value, prop.postfix)
    if (!value) continue
    stats.push({ label, value })
  }

  const tierTexts = [desc.t1_desc, desc.t2_desc, desc.t3_desc]
  const rawUpgrades = Array.isArray(ab.upgrades) ? ab.upgrades : []
  const upgrades: HeroAbilityView['upgrades'] = []
  for (let i = 0; i < 3; i++) {
    const description = cleanGameHtml(tierTexts[i] ?? '')
    const changes = (rawUpgrades[i]?.property_upgrades ?? [])
      .map((pu) => {
        const label = humanizeToken(pu.name ?? '')
        const bonus = formatBonus(pu.bonus, pu.name ? props[pu.name]?.postfix : undefined)
        return label && bonus ? { label, bonus } : null
      })
      .filter((x): x is { label: string; bonus: string } => x !== null)
    if (description || changes.length > 0) upgrades.push({ tier: i + 1, description, changes })
  }

  return {
    id: ab.id,
    name,
    image: ab.image_webp || ab.image || '',
    slot,
    kind,
    kindLabel: abilityKindLabel(kind),
    description: cleanGameHtml(desc.desc ?? ''),
    quip: cleanGameHtml(desc.quip ?? '').replace(/\s+/g, ' '),
    cooldown,
    stats,
    upgrades
  }
}

interface RawFeedPatch {
  title?: string
  pub_date?: string
  link?: string
  content?: string
}

interface PatchLine {
  subject: string
  text: string
}

/** Split a patch note body into "Name: change" lines. */
function patchChangeLines(html: string): PatchLine[] {
  const text = decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
      .replace(/<li[^>]*>/gi, '- ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\u00a0/g, ' ')
    // Some notes put several "- Name: change" entries inside one paragraph.
    .replace(/\s+[-–]\s+(?=[A-Z][^:\n]{1,80}:)/g, '\n- ')
    .replace(/\r/g, '')
  const out: PatchLine[] = []
  for (const rawLine of text.split('\n')) {
    const line = rawLine.replace(/[ \t]+/g, ' ').trim()
    if (!line) continue
    const m = line.match(/^[-–•]\s*([^:]{1,90}?)\s*:\s*(.+)$/)
    if (!m) continue
    const subject = m[1].trim()
    const body = m[2].trim()
    if (!subject || !body) continue
    out.push({ subject, text: `${subject}: ${body}` })
  }
  return out
}

let patchFeedCache: { exp: number; promise: Promise<Array<PlayerPatchView & { content: string }>> } | null = null

/** Patch posts newest first: title, unix date, link and cleaned content. */
function getPatchFeed(): Promise<Array<PlayerPatchView & { content: string }>> {
  if (!patchFeedCache || patchFeedCache.exp <= Date.now()) {
    const promise = apiGet<RawFeedPatch[]>('/v2/patches', undefined, {
      ttlMs: 30 * MINUTE * 1000,
      disk: true,
      timeoutMs: 20_000
    })
      .then((feed) =>
        [...(feed ?? [])]
          .filter((p) => p && typeof p.title === 'string')
          .map((p) => {
            const ts = Date.parse(p.pub_date ?? '')
            return {
              title: decodeEntities(p.title ?? '').replace(/\s+/g, ' ').trim() || 'Patch notes',
              date: Number.isFinite(ts) ? Math.floor(ts / 1000) : 0,
              url: p.link ?? '',
              content: typeof p.content === 'string' ? p.content : ''
            }
          })
          .filter((p) => p.date > 0)
          .sort((a, b) => b.date - a.date)
      )
      .catch((err) => {
        patchFeedCache = null
        throw err
      })
    patchFeedCache = { exp: Date.now() + 30 * MINUTE * 1000, promise }
  }
  return patchFeedCache.promise
}

/** The patch post that was live at a unix time, or null when the feed starts later. */
function patchAt(patches: PlayerPatchView[], timeS: number): PlayerPatchView | null {
  for (const p of patches) {
    if (p.date <= timeS) return p
  }
  return null
}

let patchIndexCache: { exp: number; promise: Promise<Map<string, PatchChangeView[]>> } | null = null

async function loadPatchIndex(): Promise<Map<string, PatchChangeView[]>> {
  const feed = await getPatchFeed()
  const index = new Map<string, PatchChangeView[]>()
  const patches = feed.filter((p) => p.content.length > 0)
  for (const patch of patches) {
    const title = patch.title
    const date = patch.date
    const grouped = new Map<string, string[]>()
    for (const { subject, text } of patchChangeLines(patch.content ?? '')) {
      const key = subject.toLowerCase()
      const list = grouped.get(key) ?? []
      if (list.length < 12) list.push(text)
      grouped.set(key, list)
    }
    for (const [key, texts] of grouped) {
      const entries = index.get(key) ?? []
      if (entries.length >= 4) continue
      entries.push({ patchTitle: title, url: patch.url, date, lines: texts })
      index.set(key, entries)
    }
  }
  return index
}

/** Changes from patch notes, grouped by the name the note uses. Cached for 30 minutes. */
function getPatchChangeIndex(): Promise<Map<string, PatchChangeView[]>> {
  if (!patchIndexCache || patchIndexCache.exp <= Date.now()) {
    const promise = loadPatchIndex().catch((err) => {
      patchIndexCache = null
      throw err
    })
    patchIndexCache = { exp: Date.now() + 30 * MINUTE * 1000, promise }
  }
  return patchIndexCache.promise
}

export async function getHeroGame(heroId: number): Promise<HeroGameView> {
  const [rawHeroes, catalog, patchIndex] = await Promise.all([
    getRawHeroes(),
    getItemCatalog(),
    getPatchChangeIndex().catch(() => new Map<string, PatchChangeView[]>())
  ])
  const raw = rawHeroes.find((h) => h.id === heroId)
  if (!raw) throw new Error(`Unknown hero id ${heroId}`)

  const baseStats: HeroBaseStatView[] = []
  for (const [key, entry] of Object.entries(raw.starting_stats ?? {})) {
    const value = entry && typeof entry === 'object' ? (entry as { value?: unknown }).value : entry
    if (typeof value !== 'number' || !Number.isFinite(value)) continue
    const label = humanizeToken(key)
    if (!label) continue
    baseStats.push({ label, value: trimNumber(value) })
  }

  const slotEntries = Object.entries(raw.items ?? {}).filter(
    ([slot, cls]) => typeof cls === 'string' && cls && HERO_ABILITY_SLOTS.includes(slot)
  )
  const rankOf = (slot: string): number => HERO_ABILITY_SLOTS.indexOf(slot)
  slotEntries.sort((a, b) => rankOf(a[0]) - rankOf(b[0]) || a[0].localeCompare(b[0]))
  const abilities: HeroAbilityView[] = []
  for (const [slot, cls] of slotEntries) {
    const view = buildAbilityView(slot, catalog.rawByClassName.get(cls))
    if (view) abilities.push(view)
  }

  const pop = raw.popular_items ?? {}
  const stageDefs: Array<['early_game' | 'mid_game' | 'late_game', 'early' | 'mid' | 'late', string]> = [
    ['early_game', 'early', 'Early game'],
    ['mid_game', 'mid', 'Mid game'],
    ['late_game', 'late', 'Late game']
  ]
  const popularStages: HeroPopularStageView[] = []
  for (const [key, stage, label] of stageDefs) {
    const rows = Array.isArray(pop[key]) ? pop[key]! : []
    const items: HeroPopularItemView[] = []
    for (const row of rows) {
      const byId = row.item_id !== undefined ? catalog.byId.get(toNum(row.item_id)) : undefined
      const rawItem = row.class_name ? catalog.rawByClassName.get(row.class_name) : undefined
      const itemId = byId?.id ?? (row.item_id !== undefined ? toNum(row.item_id) : (rawItem?.id ?? 0))
      const name = byId?.name ?? rawItem?.name ?? ''
      if (!itemId || !name) continue
      const image = byId?.image || rawItem?.shop_image_webp || rawItem?.image_webp || rawItem?.image || ''
      items.push({
        itemId,
        name,
        image,
        pickPct: toNum(row.pick_pct),
        winRatePct: toNum(row.winrate_pct)
      })
    }
    items.sort((a, b) => b.pickPct - a.pickPct)
    if (items.length > 0) popularStages.push({ stage, label, items })
  }

  const patchChanges = patchIndex.get(raw.name.trim().toLowerCase()) ?? []
  return { heroId, baseStats, abilities, popularStages, patchChanges }
}

function itemActivation(raw: RawItem): { label: string; isActive: boolean } {
  const a = (raw.activation ?? '').toLowerCase()
  const active = Boolean(raw.is_active_item) || a === 'press' || a.startsWith('instant_cast')
  if (active) return { label: a.includes('toggle') ? 'Active (toggle)' : 'Active', isActive: true }
  if (a === 'innate') return { label: 'Innate', isActive: false }
  return { label: 'Passive', isActive: false }
}

function buildItemGame(raw: RawItem, patchChanges: PatchChangeView[]): ItemGameView {
  const desc = (raw.description ?? {}) as { desc?: string }
  const description = cleanGameHtml(typeof desc.desc === 'string' ? desc.desc : '')
  const { label: activation, isActive } = itemActivation(raw)
  const props = raw.properties ?? {}

  const effects: ItemEffectView[] = []
  const seenEffects = new Set<string>(description ? [description] : [])
  for (const section of raw.tooltip_sections ?? []) {
    const type = (section.section_type ?? '').toLowerCase()
    if (type !== 'passive' && type !== 'active') continue
    for (const attr of section.section_attributes ?? []) {
      const text = cleanGameHtml(attr.loc_string ?? '')
      if (!text || seenEffects.has(text)) continue
      seenEffects.add(text)
      effects.push({ kind: type === 'active' ? 'Active' : 'Passive', text })
    }
  }

  const stats: ItemStatView[] = []
  const seenStats = new Set<string>()
  const cooldownProp = props.AbilityCooldown
  const cooldownNum = cooldownProp ? Number(cooldownProp.value) : 0
  const cooldown = cooldownProp && Number.isFinite(cooldownNum) && cooldownNum > 0 ? withPostfix(cooldownProp.value, cooldownProp.postfix ?? 's') : null
  for (const [key, prop] of Object.entries(props)) {
    if (key === 'AbilityCooldown' || !prop || typeof prop.label !== 'string' || !prop.label.trim()) continue
    // Zero-valued properties are placeholders the game fills in for every item; hide them.
    const numeric = Number(prop.value)
    if (Number.isFinite(numeric) && numeric === 0) continue
    const value = withPostfix(prop.value, prop.postfix)
    if (!value) continue
    const statKey = `${prop.label.trim()}|${value}`
    if (seenStats.has(statKey)) continue
    seenStats.add(statKey)
    stats.push({ label: prop.label.trim(), value, section: prop.tooltip_section ?? '' })
  }

  const bonuses: ItemBonusView[] = []
  const seenBonuses = new Set<string>()
  for (const upgrade of raw.upgrades ?? []) {
    for (const pu of upgrade.property_upgrades ?? []) {
      const label = humanizeToken(pu.name ?? '')
      const bonus = formatBonus(pu.bonus, pu.name ? props[pu.name]?.postfix : undefined)
      if (!label || !bonus) continue
      const key = `${label}|${bonus}`
      if (seenBonuses.has(key)) continue
      seenBonuses.add(key)
      bonuses.push({ label, bonus })
    }
  }

  const image = raw.shop_image_webp || raw.image_webp || raw.shop_image || raw.image || ''
  return {
    itemId: raw.id,
    name: (raw.name ?? '').trim(),
    image,
    slot: raw.item_slot_type ?? '',
    tier: toNum(raw.item_tier, 0),
    cost: toNum(raw.cost, 0),
    activation,
    isActive,
    description,
    effects,
    stats,
    cooldown,
    bonuses,
    patchChanges
  }
}

interface RawItemHeroStat {
  item_id?: number
  bucket?: number
  wins?: number
  matches?: number
  avg_buy_time_s?: number | null
}

const itemDetailCache = new Map<string, { exp: number; data: ItemDetailView }>()

export async function getItemDetail(itemId: number, mode: ModeKey): Promise<ItemDetailView> {
  const cacheKey = `${mode}:${itemId}`
  const cached = itemDetailCache.get(cacheKey)
  if (cached && cached.exp > Date.now()) return cached.data

  const [catalog, patchIndex, heroes] = await Promise.all([
    getItemCatalog(),
    getPatchChangeIndex().catch(() => new Map<string, PatchChangeView[]>()),
    getHeroes()
  ])
  const raw = catalog.rawById.get(itemId)
  if (!raw || raw.type !== 'upgrade') throw new Error(`Unknown item id ${itemId}`)
  const item = buildItemGame(raw, patchIndex.get((raw.name ?? '').trim().toLowerCase()) ?? [])

  const minHeroMatches = mode === 'brawl' ? 25 : 60
  const [statsPayload, heroRows, heroStats] = await Promise.all([
    getItemStats(mode).catch(() => null),
    apiGet<RawItemHeroStat[]>(
      '/v1/analytics/item-stats',
      modeParams(mode, {
        bucket: 'hero',
        include_item_ids: itemId,
        min_matches: minHeroMatches,
        min_unix_timestamp: roundWindow(30)
      }),
      { ttlMs: 30 * MINUTE * 1000, disk: true, timeoutMs: 25_000 }
    ).catch(() => [] as RawItemHeroStat[]),
    getHeroStats(mode, 0).catch(() => null)
  ])

  const perf = statsPayload?.list.find((it) => it.itemId === itemId) ?? null
  const heroMap = new Map(heroes.map((h) => [h.id, h]))
  const heroTotals = new Map<number, number>()
  for (const s of heroStats?.list ?? []) heroTotals.set(s.heroId, s.matches)

  const bestHeroes: ItemBestHeroView[] = []
  for (const row of heroRows) {
    if (row.item_id !== itemId) continue
    const hero = heroMap.get(toNum(row.bucket))
    const matches = toNum(row.matches)
    if (!hero || matches < minHeroMatches) continue
    const total = heroTotals.get(hero.id) ?? 0
    bestHeroes.push({
      heroId: hero.id,
      name: hero.name,
      image: hero.image,
      winRate: safePercent(toNum(row.wins), matches),
      pickRate: total > 0 ? safePercent(matches, total) : 0,
      matches
    })
  }
  bestHeroes.sort((a, b) => b.winRate - a.winRate || b.matches - a.matches)

  const result: ItemDetailView = {
    mode,
    item,
    perf,
    bestHeroes: bestHeroes.slice(0, 6),
    updatedAt: Date.now()
  }
  itemDetailCache.set(cacheKey, { exp: Date.now() + 10 * MINUTE * 1000, data: result })
  return result
}

// ---------------------------------------------------------------------- players

interface RawSteamProfile {
  account_id: number
  personaname?: string
  profileurl?: string
  avatar?: string
  avatarmedium?: string
  avatarfull?: string
  countrycode?: string | null
  matches_played_last_30d?: number | null
  last_team_avg_badge?: number | null
  last_updated?: string | null
}

interface RawSteamSearchHit extends RawSteamProfile {
  matches_played_last_30d?: number | null
}

export async function searchPlayers(query: string): Promise<PlayerSearchHit[]> {
  const q = query.trim()
  if (!q) return []
  const raw = await apiGet<RawSteamSearchHit[]>(
    '/v1/players/steam-search',
    { search_query: q, limit: 10 },
    { ttlMs: 60 * 1000, disk: false }
  )
  return raw.map((p) => ({
    accountId: p.account_id,
    name: p.personaname || `Player ${p.account_id}`,
    avatar: p.avatarfull || p.avatarmedium || p.avatar || '',
    profileUrl: p.profileurl || `https://steamcommunity.com/profiles/${p.account_id}`,
    matches30d: p.matches_played_last_30d ?? null
  }))
}

export interface ResolvedPlayer {
  accountId: number
  name: string
  avatar: string
  profileUrl: string
}

export async function getSteamProfiles(accountIds: number[]): Promise<Map<number, RawSteamProfile>> {
  const ids = [...new Set(accountIds.filter((n) => Number.isFinite(n) && n > 0))]
  const out = new Map<number, RawSteamProfile>()
  if (!ids.length) return out
  const chunks: number[][] = []
  for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100))
  const results = await Promise.all(
    chunks.map((chunk) =>
      apiGet<RawSteamProfile[]>(
        '/v1/players/steam',
        { account_ids: chunk.join(',') },
        { ttlMs: 6 * HOUR * 1000, disk: true }
      ).catch(() => [] as RawSteamProfile[])
    )
  )
  for (const list of results) for (const p of list) out.set(p.account_id, p)
  return out
}

export async function resolvePlayer(rawInput: string): Promise<ResolvedPlayer> {
  const parsed = parseSteamInput(rawInput)
  let accountId: number | null = null

  if (parsed.kind === 'accountId' || parsed.kind === 'steam64' || parsed.kind === 'profileUrl') {
    accountId = parsed.accountId
  } else if (parsed.kind === 'vanity') {
    try {
      const xml = await httpText(`https://steamcommunity.com/id/${encodeURIComponent(parsed.vanity)}?xml=1`, 10_000)
      const match = xml.match(/<steamID64>(\d{16,18})<\/steamID64>/)
      if (match) accountId = steam64ToAccountId(match[1])
    } catch {
      accountId = null
    }
    if (accountId === null) {
      const hits = await searchPlayers(parsed.vanity)
      if (hits.length) accountId = hits[0].accountId
    }
  } else {
    const hits = await searchPlayers(parsed.name)
    if (hits.length) accountId = hits[0].accountId
  }

  if (accountId === null) throw new Error('Could not find a Steam account for that search. Try a SteamID64, profile link, or exact name.')

  const profiles = await getSteamProfiles([accountId])
  const profile = profiles.get(accountId)
  return {
    accountId,
    name: profile?.personaname || `Player ${accountId}`,
    avatar: profile?.avatarfull || profile?.avatarmedium || profile?.avatar || '',
    profileUrl: profile?.profileurl || `https://steamcommunity.com/profiles/${accountId}`
  }
}

interface RawPlayerHeroStat {
  account_id: number
  hero_id: number
  matches_played?: number
  wins?: number
  kills?: number
  deaths?: number
  assists?: number
  last_played?: number | null
}

interface RawMatchHistoryRow {
  account_id: number
  match_id: number
  hero_id: number
  hero_level?: number
  start_time: number
  game_mode?: number
  match_mode?: number
  player_match_outcome?: number
  player_kills?: number
  player_deaths?: number
  player_assists?: number
  net_worth?: number
  last_hits?: number
  denies?: number
  match_duration_s?: number
  player_team?: number
  abandoned_time_s?: number | null
  low_pri_pool?: boolean | null
  ranked_display_badge?: number | null
  ranked_delta?: number | null
}

interface RawRankResponse {
  badge?: number
  rank?: number
  subrank?: number
  last_match?: {
    match_id?: number
    start_time?: number
    player_rank_desired_progress_change?: number | null
    player_rank_initial_flat_progress?: number | null
    player_rank_final_flat_progress?: number | null
    player_rank_initial_calibration_games?: number | null
    player_rank_initial_demotion_protection_games?: number | null
    player_rank_consumed_demotion_protection?: boolean | null
  } | null
}

const PLAYER_MATCH_LIMIT = 250
const PLAYER_WINDOW_DAYS = 30

function modeFromNumeric(gameMode?: number, matchMode?: number): ModeKey {
  if (gameMode === 4 || gameMode === 5) return 'brawl'
  if (matchMode === 4) return 'ranked'
  return 'unranked'
}

function modeLabelShort(mode: ModeKey): string {
  return mode === 'ranked' ? 'Ranked' : mode === 'unranked' ? 'Unranked' : 'Street Brawl'
}

export async function getPlayerProfile(accountId: number): Promise<PlayerProfileView> {
  const [profiles, rankRaw, heroRaw, historyRaw, heroes, patchFeed] = await Promise.all([
    getSteamProfiles([accountId]),
    apiGet<RawRankResponse>(`/v1/players/${accountId}/rank`, undefined, {
      ttlMs: 10 * MINUTE * 1000,
      disk: true
    }).catch(() => null),
    apiGet<RawPlayerHeroStat[]>('/v1/players/hero-stats', { account_ids: accountId }, { ttlMs: 10 * MINUTE * 1000, disk: true }),
    apiGet<RawMatchHistoryRow[]>(`/v1/players/${accountId}/match-history`, undefined, {
      ttlMs: 3 * MINUTE * 1000,
      disk: true,
      timeoutMs: 20_000
    }),
    getHeroes(),
    getPatchFeed().catch(() => [] as Array<PlayerPatchView & { content: string }>)
  ])

  const profile = profiles.get(accountId)
  const heroMap = new Map(heroes.map((h) => [h.id, h]))
  const rank = decodeRank(rankRaw?.badge ?? 0)
  const lastRank = rankRaw?.last_match && toNum(rankRaw.last_match.match_id) > 0 ? rankRaw.last_match : null
  const rankView: PlayerRankView | null =
    rank.badge > 0
      ? {
          badge: rank.badge,
          tier: rank.tier,
          subrank: rank.subrank,
          label: rank.label,
          lastMatch: lastRank
            ? {
                matchId: toNum(lastRank.match_id),
                startTime: toNum(lastRank.start_time),
                delta: typeof lastRank.player_rank_desired_progress_change === 'number' ? lastRank.player_rank_desired_progress_change : null,
                initialProgress:
                  typeof lastRank.player_rank_initial_flat_progress === 'number' ? lastRank.player_rank_initial_flat_progress : null,
                finalProgress:
                  typeof lastRank.player_rank_final_flat_progress === 'number' ? lastRank.player_rank_final_flat_progress : null,
                calibrationGames:
                  typeof lastRank.player_rank_initial_calibration_games === 'number'
                    ? lastRank.player_rank_initial_calibration_games
                    : null,
                demotionProtectionGames:
                  typeof lastRank.player_rank_initial_demotion_protection_games === 'number'
                    ? lastRank.player_rank_initial_demotion_protection_games
                    : null,
                consumedDemotionProtection:
                  typeof lastRank.player_rank_consumed_demotion_protection === 'boolean'
                    ? lastRank.player_rank_consumed_demotion_protection
                    : null
              }
            : null
        }
      : null

  const heroStats: PlayerHeroStat[] = heroRaw
    .filter((r) => r.matches_played && r.matches_played > 0 && heroMap.has(r.hero_id))
    .map<PlayerHeroStat>((r) => {
      const hero = heroMap.get(r.hero_id)!
      const matches = toNum(r.matches_played)
      return {
        heroId: r.hero_id,
        name: hero.name,
        image: hero.image,
        matches,
        wins: toNum(r.wins),
        winRate: safePercent(toNum(r.wins), matches),
        kda: kdaOf(toNum(r.kills), toNum(r.deaths), toNum(r.assists)),
        lastPlayed: r.last_played ?? null
      }
    })
    .sort((a, b) => b.matches - a.matches)

  const sorted = [...historyRaw].sort((a, b) => toNum(b.start_time) - toNum(a.start_time))
  let wins = 0
  let losses = 0
  let k = 0
  let d = 0
  let a = 0
  for (const row of sorted) {
    // deadlock-api outcome codes: 0 invalid, 1 win, 2 loss, 3/4 penalized, 5 not scored.
    if (row.player_match_outcome === 1) wins++
    else if (row.player_match_outcome === 2) losses++
    k += toNum(row.player_kills)
    d += toNum(row.player_deaths)
    a += toNum(row.player_assists)
  }

  const matches: PlayerMatchRow[] = sorted.slice(0, PLAYER_MATCH_LIMIT).map((row) => {
    const hero = heroMap.get(row.hero_id)
    const mode = modeFromNumeric(row.game_mode, row.match_mode)
    const outcome = row.player_match_outcome
    const startTime = toNum(row.start_time)
    const patch = patchAt(patchFeed, startTime)
    return {
      matchId: row.match_id,
      heroId: row.hero_id,
      heroName: hero?.name ?? `Hero ${row.hero_id}`,
      heroImage: hero?.image ?? '',
      mode,
      modeLabel: modeLabelShort(mode),
      result: outcome === 1 ? 'win' : outcome === 2 ? 'loss' : 'unknown',
      kills: toNum(row.player_kills),
      deaths: toNum(row.player_deaths),
      assists: toNum(row.player_assists),
      netWorth: toNum(row.net_worth),
      lastHits: toNum(row.last_hits),
      denies: toNum(row.denies),
      durationS: toNum(row.match_duration_s),
      startTime,
      playerTeam: toNum(row.player_team),
      heroLevel: toNum(row.hero_level),
      rankedBadge: row.ranked_display_badge ?? null,
      rankedDelta: row.ranked_delta ?? null,
      patchTitle: patch?.title ?? null,
      patchDate: patch?.date ?? null,
      abandoned: toNum(row.abandoned_time_s) > 0,
      lowPri: row.low_pri_pool === true
    }
  })

  const patchMap = new Map<number, PlayerPatchView>()
  for (const m of matches) {
    if (m.patchDate !== null && m.patchTitle && !patchMap.has(m.patchDate)) {
      const feedPatch = patchFeed.find((p) => p.date === m.patchDate)
      patchMap.set(m.patchDate, { title: m.patchTitle, date: m.patchDate, url: feedPatch?.url ?? '' })
    }
  }
  const patches = [...patchMap.values()].sort((a, b) => b.date - a.date)

  return {
    accountId,
    name: profile?.personaname || `Player ${accountId}`,
    avatar: profile?.avatarfull || profile?.avatarmedium || profile?.avatar || '',
    profileUrl: profile?.profileurl || `https://steamcommunity.com/profiles/${accountId}`,
    countryCode: profile?.countrycode ?? null,
    rankBadge: rank.badge,
    rankLabel: rank.label,
    rank: rankView,
    heroStats,
    matches,
    patches,
    windowDays: PLAYER_WINDOW_DAYS,
    totals: {
      matches: sorted.length,
      wins,
      losses,
      winRate: safePercent(wins, wins + losses),
      kda: kdaOf(k, d, a)
    },
    fetchedAt: Date.now()
  }
}

interface RawMatchSnapshot {
  time_stamp_s?: number
  net_worth?: number
  creep_kills?: number
  denies?: number
  level?: number
  kills?: number
  deaths?: number
  player_damage?: number
  player_healing?: number
}

interface RawMetaPlayer {
  account_id: number
  hero_id: number
  team?: number
  kills?: number
  deaths?: number
  assists?: number
  net_worth?: number
  last_hits?: number
  denies?: number
  level?: number
  items?: Array<{ item_id: number; game_time_s?: number; sold_time_s?: number; upgrade_id?: number }>
  stats?: RawMatchSnapshot[]
  player_rank_data?: { initial_display_rank?: number | null } | null
}

interface RawMatchMeta {
  match_info?: {
    match_id?: number
    duration_s?: number
    winning_team?: number | null
    game_mode?: number
    match_mode?: number
    start_time?: number
    players?: RawMetaPlayer[]
  }
}

function getMatchMetadata(matchId: number): Promise<RawMatchMeta> {
  return apiGet<RawMatchMeta>(`/v1/matches/${matchId}/metadata`, undefined, {
    ttlMs: 30 * MINUTE * 1000,
    disk: true,
    timeoutMs: 25_000
  })
}

export async function getMatchDetail(matchId: number): Promise<MatchDetailView> {
  const [raw, catalog] = await Promise.all([getMatchMetadata(matchId), getItemCatalog()])
  const info = raw.match_info
  if (!info || !Array.isArray(info.players)) throw new Error('Match details are not available for this match yet.')

  const rawPlayers = info.players
  const profiles = await getSteamProfiles(rawPlayers.map((p) => p.account_id)).catch(() => new Map<number, RawSteamProfile>())

  const players: MatchPlayerView[] = rawPlayers.map((p) => {
    const hero = catalog.byId.get(p.hero_id)
    // heroes are not in the item catalog, resolve hero via hero map below
    const profile = profiles.get(p.account_id)
    const items: MatchItemView[] = (p.items ?? [])
      .slice()
      .sort((a, b) => toNum(a.game_time_s) - toNum(b.game_time_s))
      .flatMap((it) => {
        const asset = catalog.byId.get(it.item_id)
        // Ability upgrades are listed in the same array; keep shop items only.
        if (!asset || asset.type !== 'upgrade') return []
        return [
          {
            id: it.item_id,
            name: asset.name,
            image: asset.image,
            tier: asset.tier,
            cost: asset.cost,
            sold: toNum(it.sold_time_s) > 0,
            timeS: toNum(it.game_time_s)
          }
        ]
      })
    void hero
    const snapshots = (Array.isArray(p.stats) ? p.stats : [])
      .filter((s) => toNum(s.time_stamp_s) > 0)
      .sort((a, b) => toNum(a.time_stamp_s) - toNum(b.time_stamp_s))
    const timeline = snapshots.map((s) => ({ t: toNum(s.time_stamp_s), netWorth: toNum(s.net_worth) }))
    const lastSnap = snapshots.length > 0 ? snapshots[snapshots.length - 1] : null
    const rankBadgeRaw = toNum(p.player_rank_data?.initial_display_rank)
    return {
      accountId: p.account_id,
      name: profile?.personaname || `Player ${p.account_id}`,
      avatar: profile?.avatarfull || profile?.avatarmedium || '',
      heroId: p.hero_id,
      heroName: `Hero ${p.hero_id}`,
      heroImage: '',
      team: toNum(p.team),
      kills: toNum(p.kills),
      deaths: toNum(p.deaths),
      assists: toNum(p.assists),
      netWorth: toNum(p.net_worth),
      lastHits: toNum(p.last_hits),
      denies: toNum(p.denies),
      level: toNum(p.level),
      rankBadge: rankBadgeRaw > 0 ? rankBadgeRaw : null,
      damage: lastSnap && typeof lastSnap.player_damage === 'number' ? lastSnap.player_damage : null,
      healing: lastSnap && typeof lastSnap.player_healing === 'number' ? lastSnap.player_healing : null,
      timeline,
      items
    }
  })

  const heroes = await getHeroes().catch(() => [] as HeroInfo[])
  const heroMap = new Map(heroes.map((h) => [h.id, h]))
  for (const p of players) {
    const hero = heroMap.get(p.heroId)
    if (hero) {
      p.heroName = hero.name
      p.heroImage = hero.image
    }
  }

  const teamNetWorth: [number, number] = [0, 0]
  const teamKills: [number, number] = [0, 0]
  for (const p of players) {
    const t = p.team === 1 ? 1 : 0
    teamNetWorth[t] += p.netWorth
    teamKills[t] += p.kills
  }
  players.sort((a, b) => a.team - b.team || b.netWorth - a.netWorth)

  const mode = modeFromNumeric(info.game_mode, info.match_mode)
  return {
    matchId: toNum(info.match_id, matchId),
    durationS: toNum(info.duration_s),
    winningTeam: typeof info.winning_team === 'number' ? info.winning_team : null,
    modeLabel: modeLabelShort(mode),
    mode,
    startTime: toNum(info.start_time),
    players,
    teamNetWorth,
    teamKills
  }
}

// ------------------------------------------------------------- player intel

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(Math.max(1, limit), items.length) }, async () => {
    for (;;) {
      const i = next++
      if (i >= items.length) return
      out[i] = await fn(items[i])
    }
  })
  await Promise.all(workers)
  return out
}

function metricSummary(value: unknown): MetricSummary | null {
  if (!value || typeof value !== 'object') return null
  const m = value as Record<string, unknown>
  if (typeof m.avg !== 'number' || !Number.isFinite(m.avg)) return null
  const pick = (k: string): number => (typeof m[k] === 'number' && Number.isFinite(m[k] as number) ? (m[k] as number) : (m.avg as number))
  return { avg: m.avg, median: pick('percentile50'), p25: pick('percentile25'), p75: pick('percentile75'), p90: pick('percentile90') }
}

function mapMetrics(raw: unknown): MetricMap {
  const out: MetricMap = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (key === 'bucket') continue
    const summary = metricSummary(value)
    if (summary) out[key] = summary
  }
  return out
}

const performanceCache = new Map<string, { exp: number; data: PlayerPerformanceView }>()

/** Average and percentile per-match metrics for one player, overall and per hero. */
export async function getPlayerPerformance(accountId: number, mode: ModeKey): Promise<PlayerPerformanceView> {
  const key = `${accountId}:${mode}`
  const cached = performanceCache.get(key)
  if (cached && cached.exp > Date.now()) return cached.data
  const base = modeParams(mode, { account_ids: accountId, min_unix_timestamp: roundWindow(PLAYER_WINDOW_DAYS) })
  const opts = { ttlMs: 10 * MINUTE * 1000, disk: true, timeoutMs: 25_000 }
  const [overallRaw, heroRaw] = await Promise.all([
    apiGet<unknown>('/v1/analytics/player-stats/metrics', base, opts).catch(() => null),
    apiGet<Array<Record<string, unknown>>>('/v1/analytics/player-stats/metrics', { ...base, bucket: 'hero' }, opts).catch(() => null)
  ])
  const byHero: Record<number, MetricMap> = {}
  if (Array.isArray(heroRaw)) {
    for (const bucket of heroRaw) {
      const heroId = toNum(bucket?.bucket)
      if (heroId > 0) byHero[heroId] = mapMetrics(bucket)
    }
  }
  const data: PlayerPerformanceView = {
    mode,
    windowDays: PLAYER_WINDOW_DAYS,
    overall: mapMetrics(overallRaw),
    byHero,
    updatedAt: Date.now()
  }
  performanceCache.set(key, { exp: Date.now() + 10 * MINUTE * 1000, data })
  return data
}

interface RawSnapList {
  dur: number
  ten: RawMatchSnapshot
  last: RawMatchSnapshot
}

async function snapshotsFor(accountId: number, matchIds: number[]): Promise<Array<RawSnapList | null>> {
  return mapLimit(matchIds, 2, async (matchId) => {
    try {
      const meta = await getMatchMetadata(matchId)
      const player = meta.match_info?.players?.find((p) => p.account_id === accountId)
      const snaps = (player?.stats ?? [])
        .filter((s) => toNum(s.time_stamp_s) > 0)
        .sort((a, b) => toNum(a.time_stamp_s) - toNum(b.time_stamp_s))
      const dur = toNum(meta.match_info?.duration_s)
      if (!snaps.length || dur <= 0) return null
      let ten = snaps[0]
      let best = Infinity
      for (const s of snaps) {
        const t = toNum(s.time_stamp_s)
        if (t > 720) break
        const d = Math.abs(t - 600)
        if (d < best) {
          best = d
          ten = s
        }
      }
      return { dur, ten, last: snaps[snaps.length - 1] }
    } catch {
      return null
    }
  })
}

function averageOf(values: Array<number | null | undefined>): number | null {
  let sum = 0
  let n = 0
  for (const v of values) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      sum += v
      n++
    }
  }
  return n > 0 ? sum / n : null
}

const laningCache = new Map<string, { exp: number; data: PlayerLaningView }>()

/** Laning and per-minute averages taken from game snapshots of up to 6 recent matches. */
export async function getPlayerLaning(accountId: number, mode: ModeKey): Promise<PlayerLaningView> {
  const key = `${accountId}:${mode}`
  const cached = laningCache.get(key)
  if (cached && cached.exp > Date.now()) return cached.data
  const profile = await getPlayerProfile(accountId)
  const rows = profile.matches.filter((m) => m.mode === mode && m.durationS > 0).slice(0, 6)
  const snaps = rows.length > 0 ? await snapshotsFor(accountId, rows.map((r) => r.matchId)) : []
  const valid = snaps.filter((s): s is RawSnapList => s !== null)
  let data: PlayerLaningView
  if (valid.length === 0) {
    data = { mode, sampleMatches: 0, atTen: null, perMin: null, updatedAt: Date.now() }
  } else {
    const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
    const perMinOf = (s: RawSnapList, pick: (snap: RawMatchSnapshot) => number | null): number | null => {
      const value = pick(s.last)
      return value === null ? null : (value / s.dur) * 60
    }
    data = {
      mode,
      sampleMatches: valid.length,
      atTen: {
        timeS: averageOf(valid.map((s) => toNum(s.ten.time_stamp_s))) ?? 0,
        netWorth: averageOf(valid.map((s) => num(s.ten.net_worth))),
        creepKills: averageOf(valid.map((s) => num(s.ten.creep_kills))),
        denies: averageOf(valid.map((s) => num(s.ten.denies))),
        playerDamage: averageOf(valid.map((s) => num(s.ten.player_damage))),
        healing: averageOf(valid.map((s) => num(s.ten.player_healing))),
        level: averageOf(valid.map((s) => num(s.ten.level))),
        deaths: averageOf(valid.map((s) => num(s.ten.deaths)))
      },
      perMin: {
        netWorth: averageOf(valid.map((s) => perMinOf(s, (x) => num(x.net_worth)))),
        playerDamage: averageOf(valid.map((s) => perMinOf(s, (x) => num(x.player_damage)))),
        healing: averageOf(valid.map((s) => perMinOf(s, (x) => num(x.player_healing)))),
        creepKills: averageOf(valid.map((s) => perMinOf(s, (x) => num(x.creep_kills)))),
        denies: averageOf(valid.map((s) => perMinOf(s, (x) => num(x.denies))))
      },
      updatedAt: Date.now()
    }
  }
  laningCache.set(key, { exp: Date.now() + 10 * MINUTE * 1000, data })
  return data
}

const heroInsightsCache = new Map<string, { exp: number; data: PlayerHeroInsightsView }>()
const HERO_INSIGHT_MATCHES = 3

/** Most-bought items and the latest ability order for one hero, from recent match details. */
export async function getPlayerHeroInsights(accountId: number, heroId: number, mode: ModeKey): Promise<PlayerHeroInsightsView> {
  const key = `${accountId}:${heroId}:${mode}`
  const cached = heroInsightsCache.get(key)
  if (cached && cached.exp > Date.now()) return cached.data
  const [profile, catalog] = await Promise.all([getPlayerProfile(accountId), getItemCatalog()])
  const rows = profile.matches.filter((m) => m.heroId === heroId && m.mode === mode).slice(0, HERO_INSIGHT_MATCHES)
  if (rows.length === 0) {
    const empty: PlayerHeroInsightsView = {
      accountId,
      heroId,
      mode,
      matchesSampled: 0,
      items: [],
      abilityOrder: [],
      abilityOrderMatchId: null,
      updatedAt: Date.now()
    }
    heroInsightsCache.set(key, { exp: Date.now() + 10 * MINUTE * 1000, data: empty })
    return empty
  }
  const metas = await mapLimit(rows, 2, async (row) => {
    try {
      const meta = await getMatchMetadata(row.matchId)
      const player = meta.match_info?.players?.find((p) => p.account_id === accountId)
      return player ? { row, player } : null
    } catch {
      return null
    }
  })
  const itemMap = new Map<number, { info: ItemInfo; matches: number; timeSum: number; timeCount: number }>()
  let abilityOrder: HeroInsightAbilityEvent[] = []
  let abilityOrderMatchId: number | null = null
  let sampled = 0
  for (const entry of metas) {
    if (!entry) continue
    sampled++
    for (const it of entry.player.items ?? []) {
      const asset = catalog.byId.get(it.item_id)
      if (!asset || asset.type !== 'upgrade') continue
      const cur = itemMap.get(asset.id) ?? { info: asset, matches: 0, timeSum: 0, timeCount: 0 }
      cur.matches++
      const t = toNum(it.game_time_s)
      if (t > 0) {
        cur.timeSum += t
        cur.timeCount++
      }
      itemMap.set(asset.id, cur)
    }
    if (abilityOrderMatchId === null) {
      abilityOrderMatchId = entry.row.matchId
      const events: Array<{ asset: ItemInfo; kind: string; timeS: number }> = []
      for (const it of entry.player.items ?? []) {
        const asset = catalog.byId.get(it.item_id)
        if (!asset || asset.type !== 'ability') continue
        events.push({ asset, kind: catalog.rawById.get(asset.id)?.ability_type ?? '', timeS: toNum(it.game_time_s) })
      }
      events.sort((a, b) => a.timeS - b.timeS)
      const levels = new Map<number, number>()
      abilityOrder = events.map((e) => {
        const level = (levels.get(e.asset.id) ?? 0) + 1
        levels.set(e.asset.id, level)
        return {
          abilityId: e.asset.id,
          name: e.asset.name,
          image: e.asset.image,
          kindLabel: abilityKindLabel(e.kind),
          timeS: e.timeS,
          level
        }
      })
    }
  }
  const items: HeroInsightItem[] = [...itemMap.values()]
    .map((x) => ({
      itemId: x.info.id,
      name: x.info.name,
      image: x.info.image,
      tier: x.info.tier,
      cost: x.info.cost,
      matches: x.matches,
      avgBuyTimeS: x.timeCount > 0 ? x.timeSum / x.timeCount : null
    }))
    .sort((a, b) => b.matches - a.matches || (a.avgBuyTimeS ?? Infinity) - (b.avgBuyTimeS ?? Infinity))
    .slice(0, 24)
  const data: PlayerHeroInsightsView = {
    accountId,
    heroId,
    mode,
    matchesSampled: sampled,
    items,
    abilityOrder,
    abilityOrderMatchId,
    updatedAt: Date.now()
  }
  heroInsightsCache.set(key, { exp: Date.now() + 10 * MINUTE * 1000, data })
  return data
}

interface RawMateStat {
  mate_id?: number
  enemy_id?: number
  wins?: number
  matches_played?: number
  matches?: number[]
}

const socialCache = new Map<string, { exp: number; data: PlayerSocialView }>()
const SOCIAL_LIMIT = 12

/** Teammates (including same-party mates) and enemies from the last 30 days. */
export async function getPlayerSocial(accountId: number, mode: ModeKey): Promise<PlayerSocialView> {
  const key = `${accountId}:${mode}`
  const cached = socialCache.get(key)
  if (cached && cached.exp > Date.now()) return cached.data
  const params = modeParams(mode, { min_unix_timestamp: roundWindow(PLAYER_WINDOW_DAYS), min_matches_played: 1 })
  const opts = { ttlMs: 10 * MINUTE * 1000, disk: true, timeoutMs: 20_000 }
  const base = `/v1/players/${accountId}`
  const [matesRaw, partyRaw, enemiesRaw] = await Promise.all([
    apiGet<RawMateStat[]>(`${base}/mate-stats`, params, opts).catch(() => [] as RawMateStat[]),
    apiGet<RawMateStat[]>(`${base}/mate-stats`, { ...params, same_party: true }, opts).catch(() => [] as RawMateStat[]),
    apiGet<RawMateStat[]>(`${base}/enemy-stats`, params, opts).catch(() => [] as RawMateStat[])
  ])
  const partyIds = new Set<number>()
  for (const r of partyRaw) if (r.mate_id) partyIds.add(r.mate_id)

  const mateRows = matesRaw.filter((r) => toNum(r.mate_id) > 0 && toNum(r.matches_played) > 0)
  const enemyRows = enemiesRaw.filter((r) => toNum(r.enemy_id) > 0 && toNum(r.matches_played) > 0)
  const ids = [...new Set([...mateRows.map((r) => toNum(r.mate_id)), ...enemyRows.map((r) => toNum(r.enemy_id))])]
  const profiles = await getSteamProfiles(ids).catch(() => new Map<number, RawSteamProfile>())

  const toEntry = (raw: RawMateStat, id: number, party: boolean): PlayerSocialEntry => {
    const matches = toNum(raw.matches_played)
    const wins = toNum(raw.wins)
    const profile = profiles.get(id)
    return {
      accountId: id,
      name: profile?.personaname || `Player ${id}`,
      avatar: profile?.avatarfull || profile?.avatarmedium || profile?.avatar || '',
      matches,
      wins,
      winRate: safePercent(wins, matches),
      party,
      lastMatchId: Array.isArray(raw.matches) && raw.matches.length > 0 ? toNum(raw.matches[0]) : null
    }
  }
  const sortEntries = (a: PlayerSocialEntry, b: PlayerSocialEntry): number => b.matches - a.matches || b.winRate - a.winRate
  const mates = mateRows.map((r) => toEntry(r, toNum(r.mate_id), partyIds.has(toNum(r.mate_id)))).sort(sortEntries)
  const enemies = enemyRows.map((r) => toEntry(r, toNum(r.enemy_id), false)).sort(sortEntries)
  const data: PlayerSocialView = {
    mode,
    windowDays: PLAYER_WINDOW_DAYS,
    mates: mates.slice(0, SOCIAL_LIMIT),
    enemies: enemies.slice(0, SOCIAL_LIMIT),
    mateCount: mates.length,
    enemyCount: enemies.length,
    updatedAt: Date.now()
  }
  socialCache.set(key, { exp: Date.now() + 10 * MINUTE * 1000, data })
  return data
}

// ----------------------------------------------------- live counter item hints

const counterItemCache = new Map<string, { exp: number; data: Array<{ itemId: number; winRate: number; matches: number }> }>()

export async function getCounterItems(
  myHeroId: number,
  enemyHeroId: number,
  mode: ModeKey
): Promise<Array<{ id: number; name: string; image: string; winRate: number; matches: number }>> {
  const key = `${mode}:${myHeroId}:${enemyHeroId}`
  const cached = counterItemCache.get(key)
  let rows: Array<{ itemId: number; winRate: number; matches: number }>
  if (cached && cached.exp > Date.now()) {
    rows = cached.data
  } else {
    const raw = await apiGet<RawItemStat[]>(
      '/v1/analytics/item-stats',
      modeParams(mode, {
        hero_ids: myHeroId,
        enemy_hero_ids: enemyHeroId,
        min_matches: mode === 'brawl' ? 20 : 25,
        min_unix_timestamp: roundWindow(30)
      }),
      { ttlMs: 6 * HOUR * 1000, disk: true, timeoutMs: 15_000 }
    )
    rows = raw
      .map((r) => ({
        itemId: r.item_id,
        winRate: safePercent(toNum(r.wins), toNum(r.matches)),
        matches: toNum(r.matches)
      }))
      .filter((r) => r.matches >= 25 && r.winRate >= 48 && r.winRate <= 68)
      .sort((a, b) => b.winRate - a.winRate || b.matches - a.matches)
      .slice(0, 6)
    counterItemCache.set(key, { exp: Date.now() + 6 * HOUR * 1000, data: rows })
  }
  const catalog = await getItemCatalog()
  const out: Array<{ id: number; name: string; image: string; winRate: number; matches: number }> = []
  for (const row of rows) {
    const asset = catalog.byId.get(row.itemId)
    if (!asset || asset.type !== 'upgrade') continue
    out.push({ id: asset.id, name: asset.name, image: asset.image, winRate: row.winRate, matches: row.matches })
    if (out.length >= 4) break
  }
  return out
}

/** Used by the live service to find a tracked player's active match. */
export async function fetchActiveMatches(accountId: number): Promise<ActiveMatch[]> {
  const data = await apiGet<ActiveMatch[]>(
    '/v1/matches/active',
    { account_id: accountId },
    { ttlMs: 0, disk: false, timeoutMs: 12_000, retries: 0 }
  )
  return Array.isArray(data) ? data : []
}

export function heroLookupFrom(heroes: HeroInfo[]): (id: number) => { name: string; image: string } | undefined {
  const map = new Map(heroes.map((h) => [h.id, h]))
  return (id: number) => {
    const h = map.get(id)
    return h ? { name: h.name, image: h.image } : undefined
  }
}

export type { Tier }
