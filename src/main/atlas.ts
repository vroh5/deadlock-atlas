import { apiGet, httpJson, httpText } from './api'
import type {
  AbilityOrderView,
  ActiveMatch,
  BuildItemView,
  BuildView,
  CounterItemAssetMap,
  CounterItemView,
  HeroCounterItemsView,
  HeroDetailView,
  HeroInfo,
  HeroStatView,
  HeroStatsPayload,
  ItemInfo,
  ItemPerfView,
  ItemStatsPayload,
  MatchDetailView,
  MatchItemView,
  MatchPlayerView,
  MatchupView,
  ModeKey,
  PatchImpactView,
  PatchMover,
  PatchNote,
  PlayerHeroStat,
  PlayerMatchRow,
  PlayerProfileView,
  PlayerSearchHit,
  Tier
} from '@shared/types'
import { parseSteamInput, steam64ToAccountId } from '@shared/steam'
import { tierFromWinRate } from '@shared/tiers'
import { decodeRank } from '@shared/ranks'
import { COUNTER_HEROES, collectHeroCounterItemNames } from '@shared/counterItems'
import {
  filterShopItems,
  heroThreats,
  planCounters,
  STAGES,
  THREAT_LABEL,
  type RawApiHero,
  type RawApiItem,
  type ShopItem
} from '@shared/counter'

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

interface RawHero {
  id: number
  name: string
  description?: { role?: string; playstyle?: string; lore?: string }
  images?: Record<string, string>
  complexity?: number
  tags?: string[]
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

async function loadHeroes(): Promise<HeroInfo[]> {
  const raw = await apiGet<RawHero[]>(
    '/v1/assets/heroes',
    { only_active: true, language: 'english' },
    { ttlMs: 24 * HOUR * 1000, disk: true }
  )
  const list = raw
    .filter((h) => h && h.name && (h.player_selectable ?? true) !== false)
    .map<HeroInfo>((h) => {
      const images = h.images ?? {}
      return {
        id: h.id,
        name: h.name,
        role: h.description?.role ?? '',
        description: h.description?.playstyle ?? h.description?.lore ?? '',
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
}

export interface ItemCatalog {
  upgrades: ItemInfo[]
  byId: Map<number, ItemInfo>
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
    if (r.type === 'upgrade' && !r.disabled) upgrades.push(info)
  }
  upgrades.sort((a, b) => a.tier - b.tier || a.cost - b.cost || a.name.localeCompare(b.name))
  return { upgrades, byId }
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

// ------------------------------------------------------ hero counter items

interface CounterAssets {
  shopItems: ShopItem[]
  abilitiesByClass: Map<string, RawApiItem>
  heroes: RawApiHero[]
}

let counterAssetsPromise: Promise<CounterAssets> | null = null

/** Raw hero + item assets from the API. Fetched fresh on each app open. */
function getCounterAssets(): Promise<CounterAssets> {
  if (!counterAssetsPromise) {
    counterAssetsPromise = (async () => {
      const [rawItems, rawHeroes] = await Promise.all([
        apiGet<RawApiItem[]>('/v1/assets/items', { language: 'english' }, { ttlMs: 24 * HOUR * 1000, disk: true }),
        apiGet<RawApiHero[]>(
          '/v1/assets/heroes',
          { only_active: true, language: 'english' },
          { ttlMs: 24 * HOUR * 1000, disk: true }
        )
      ])
      const abilitiesByClass = new Map<string, RawApiItem>()
      for (const item of rawItems) {
        if (item && item.type === 'ability' && typeof item.class_name === 'string' && item.class_name) {
          abilitiesByClass.set(item.class_name, item)
        }
      }
      return { shopItems: filterShopItems(rawItems), abilitiesByClass, heroes: rawHeroes }
    })().catch((err) => {
      counterAssetsPromise = null
      throw err
    })
  }
  return counterAssetsPromise
}

let heroCountersPromise: Promise<Record<number, HeroCounterItemsView>> | null = null

/**
 * Counter item icons for every active hero, built from the API abilities and shop items.
 * Only normal shop stock: seasonal / holiday items, Street Brawl Legendary stock and
 * Enhanced / Corrupted copies are dropped by filterShopItems.
 */
export function getHeroCounters(): Promise<Record<number, HeroCounterItemsView>> {
  if (!heroCountersPromise) {
    heroCountersPromise = buildHeroCounters().catch((err) => {
      heroCountersPromise = null
      throw err
    })
  }
  return heroCountersPromise
}

async function buildHeroCounters(): Promise<Record<number, HeroCounterItemsView>> {
  const { shopItems, abilitiesByClass, heroes } = await getCounterAssets()
  const byId = new Map(shopItems.map((item) => [item.id, item]))
  const out: Record<number, HeroCounterItemsView> = {}
  for (const hero of heroes) {
    if (!hero || typeof hero.id !== 'number' || typeof hero.name !== 'string') continue
    if (hero.player_selectable === false) continue
    const enemyThreats = heroThreats(hero, abilitiesByClass)
    // Items this hero usually buys add to its threat profile, the same way the picker does.
    const bought = new Map<number, ShopItem>()
    for (const key of ['early_game', 'mid_game', 'late_game'] as const) {
      for (const row of hero.popular_items?.[key] ?? []) {
        if (typeof row?.item_id !== 'number' || toNum(row.pick_pct) < 10) continue
        const item = byId.get(row.item_id)
        if (item) bought.set(item.id, item)
      }
    }
    const plan = planCounters({
      myHero: null,
      myHeroId: 0,
      enemyHeroId: hero.id,
      enemyThreats,
      items: shopItems,
      boughtItems: [...bought.values()]
    })
    const rows = {} as HeroCounterItemsView['rows']
    for (const stage of STAGES) {
      rows[stage] = plan.rows[stage].map((pick) => ({
        itemId: pick.item.id,
        name: pick.item.name,
        image: pick.item.image,
        slot: pick.item.slot,
        tier: pick.item.tier,
        cost: pick.item.cost,
        reason: pick.reason
      }))
    }
    out[hero.id] = {
      weakPoints: plan.weakPoints.map((key) => THREAT_LABEL[key]),
      rows
    }
  }
  return out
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
  const list = raw
    .map<ItemPerfView | null>((r) => {
      const asset = catalog.byId.get(r.item_id)
      if (!asset || asset.type !== 'upgrade' || !asset.shopable) return null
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
        pickRate: safePercent(matches, totalMatches),
        matches,
        avgBuyTimeS: r.avg_buy_time_s ?? null
      }
    })
    .filter((x): x is ItemPerfView => x !== null)
    .sort((a, b) => b.winRate - a.winRate || b.pickRate - a.pickRate)
  return { mode, list, totalMatches, updatedAt: Date.now() }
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
  ranked_display_badge?: number | null
  ranked_delta?: number | null
}

function modeFromNumeric(gameMode?: number, matchMode?: number): ModeKey {
  if (gameMode === 4 || gameMode === 5) return 'brawl'
  if (matchMode === 4) return 'ranked'
  return 'unranked'
}

function modeLabelShort(mode: ModeKey): string {
  return mode === 'ranked' ? 'Ranked' : mode === 'unranked' ? 'Unranked' : 'Street Brawl'
}

export async function getPlayerProfile(accountId: number): Promise<PlayerProfileView> {
  const [profiles, rankRaw, heroRaw, historyRaw, heroes] = await Promise.all([
    getSteamProfiles([accountId]),
    apiGet<{ badge?: number }>(`/v1/players/${accountId}/rank`, undefined, {
      ttlMs: 10 * MINUTE * 1000,
      disk: true
    }).catch(() => null),
    apiGet<RawPlayerHeroStat[]>('/v1/players/hero-stats', { account_ids: accountId }, { ttlMs: 10 * MINUTE * 1000, disk: true }),
    apiGet<RawMatchHistoryRow[]>(`/v1/players/${accountId}/match-history`, undefined, {
      ttlMs: 3 * MINUTE * 1000,
      disk: true,
      timeoutMs: 20_000
    }),
    getHeroes()
  ])

  const profile = profiles.get(accountId)
  const heroMap = new Map(heroes.map((h) => [h.id, h]))
  const rank = decodeRank(rankRaw?.badge ?? 0)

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

  const matches: PlayerMatchRow[] = sorted.slice(0, 120).map((row) => {
    const hero = heroMap.get(row.hero_id)
    const mode = modeFromNumeric(row.game_mode, row.match_mode)
    const outcome = row.player_match_outcome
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
      startTime: toNum(row.start_time),
      playerTeam: toNum(row.player_team),
      rankedBadge: row.ranked_display_badge ?? null,
      rankedDelta: row.ranked_delta ?? null
    }
  })

  return {
    accountId,
    name: profile?.personaname || `Player ${accountId}`,
    avatar: profile?.avatarfull || profile?.avatarmedium || profile?.avatar || '',
    profileUrl: profile?.profileurl || `https://steamcommunity.com/profiles/${accountId}`,
    countryCode: profile?.countrycode ?? null,
    rankBadge: rank.badge,
    rankLabel: rank.label,
    heroStats,
    matches,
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
  items?: Array<{ item_id: number; game_time_s?: number; sold_time_s?: number }>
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

export async function getMatchDetail(matchId: number): Promise<MatchDetailView> {
  const [raw, catalog] = await Promise.all([
    apiGet<RawMatchMeta>(`/v1/matches/${matchId}/metadata`, undefined, {
      ttlMs: 30 * MINUTE * 1000,
      disk: true,
      timeoutMs: 25_000
    }),
    getItemCatalog()
  ])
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
      .map((it) => {
        const asset = catalog.byId.get(it.item_id)
        return {
          id: it.item_id,
          name: asset?.name ?? `Item ${it.item_id}`,
          image: asset?.image ?? '',
          tier: asset?.tier ?? 0,
          cost: asset?.cost ?? 0,
          sold: toNum(it.sold_time_s) > 0
        }
      })
      .filter((it) => !it.name.startsWith('Item '))
    void hero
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

// ----------------------------------------------------------------------- patches

interface RawNewsItem {
  gid?: string
  title?: string
  url?: string
  contents?: string
  date?: number
  feedlabel?: string
}

export async function getPatches(): Promise<PatchNote[]> {
  const data = await httpJson<{ appnews?: { newsitems?: RawNewsItem[] } }>(
    'https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=1422450&count=30&maxlength=0&format=json',
    { ttlMs: 10 * MINUTE * 1000, disk: true, timeoutMs: 15_000 }
  )
  const items = data?.appnews?.newsitems ?? []
  return items
    .map<PatchNote>((n, i) => {
      const content = cleanHtmlToText(n.contents ?? '')
      const gid = n.gid ?? String(i)
      return {
        id: gid,
        title: (n.title ?? 'Untitled update').trim(),
        date: toNum(n.date),
        url: `https://store.steampowered.com/news/app/1422450/view/${gid}`,
        excerpt: content.replace(/\s+/g, ' ').slice(0, 240),
        content: content.slice(0, 6000),
        feed: n.feedlabel
      }
    })
    .sort((a, b) => b.date - a.date)
}

const impactCache = new Map<number, { exp: number; data: PatchImpactView }>()

export async function getPatchImpact(patch: PatchNote): Promise<PatchImpactView> {
  const cached = impactCache.get(patch.date)
  if (cached && cached.exp > Date.now()) return cached.data

  const now = Math.floor(Date.now() / 1000)
  const beforeStart = patch.date - 14 * DAY
  const beforeEnd = patch.date
  const afterStart = patch.date
  const afterEnd = Math.min(now, patch.date + 7 * DAY)
  if (afterEnd - afterStart < 1800) throw new Error('This patch is too recent to measure its impact yet.')

  const [heroBeforeRaw, heroAfterRaw, itemBefore, itemAfter, heroes, catalog] = await Promise.all([
    fetchHeroStatsRaw('ranked', { minUnix: beforeStart, maxUnix: beforeEnd }),
    fetchHeroStatsRaw('ranked', { minUnix: afterStart, maxUnix: afterEnd }),
    apiGet<RawItemStat[]>(
      '/v1/analytics/item-stats',
      { game_mode: 'normal', match_mode: 'ranked', min_matches: 40, min_unix_timestamp: beforeStart, max_unix_timestamp: beforeEnd },
      { ttlMs: 60 * MINUTE * 1000, disk: true, timeoutMs: 30_000 }
    ).catch(() => [] as RawItemStat[]),
    apiGet<RawItemStat[]>(
      '/v1/analytics/item-stats',
      { game_mode: 'normal', match_mode: 'ranked', min_matches: 40, min_unix_timestamp: afterStart, max_unix_timestamp: afterEnd },
      { ttlMs: 60 * MINUTE * 1000, disk: true, timeoutMs: 30_000 }
    ).catch(() => [] as RawItemStat[]),
    getHeroes(),
    getItemCatalog()
  ])

  const heroMap = new Map(heroes.map((h) => [h.id, h]))
  const beforeMap = new Map<number, { wins: number; matches: number }>()
  for (const r of heroBeforeRaw) beforeMap.set(r.hero_id, { wins: toNum(r.wins), matches: toNum(r.matches) })
  const heroMoves: PatchMover[] = []
  for (const r of heroAfterRaw) {
    const hero = heroMap.get(r.hero_id)
    const before = beforeMap.get(r.hero_id)
    if (!hero || !before) continue
    const afterMatches = toNum(r.matches)
    if (before.matches < 30 || afterMatches < 30) continue
    const beforeWr = safePercent(before.wins, before.matches)
    const afterWr = safePercent(toNum(r.wins), afterMatches)
    heroMoves.push({
      id: hero.id,
      name: hero.name,
      image: hero.image,
      before: beforeWr,
      after: afterWr,
      delta: afterWr - beforeWr,
      matches: afterMatches
    })
  }
  const heroRisers = [...heroMoves].filter((m) => m.delta > 0).sort((a, b) => b.delta - a.delta).slice(0, 6)
  const heroFallers = [...heroMoves].filter((m) => m.delta < 0).sort((a, b) => a.delta - b.delta).slice(0, 6)

  const itemBeforeMap = new Map<number, { wins: number; matches: number }>()
  for (const r of itemBefore) itemBeforeMap.set(r.item_id, { wins: toNum(r.wins), matches: toNum(r.matches) })
  const itemMoves: PatchMover[] = []
  for (const r of itemAfter) {
    const asset = catalog.byId.get(r.item_id)
    const before = itemBeforeMap.get(r.item_id)
    if (!asset || asset.type !== 'upgrade' || !before) continue
    const afterMatches = toNum(r.matches)
    if (before.matches < 40 || afterMatches < 40) continue
    const beforeWr = safePercent(before.wins, before.matches)
    const afterWr = safePercent(toNum(r.wins), afterMatches)
    itemMoves.push({
      id: r.item_id,
      name: asset.name,
      image: asset.image,
      before: beforeWr,
      after: afterWr,
      delta: afterWr - beforeWr,
      matches: afterMatches
    })
  }
  const itemRisers = [...itemMoves].filter((m) => m.delta > 0).sort((a, b) => b.delta - a.delta).slice(0, 5)
  const itemFallers = [...itemMoves].filter((m) => m.delta < 0).sort((a, b) => a.delta - b.delta).slice(0, 5)

  const result: PatchImpactView = {
    patch,
    heroRisers,
    heroFallers,
    itemRisers,
    itemFallers,
    sampleAfter: heroAfterRaw.reduce((s, r) => s + toNum(r.matches), 0),
    computedAt: Date.now()
  }
  impactCache.set(patch.date, { exp: Date.now() + 60 * MINUTE * 1000, data: result })
  return result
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
