import { parseSteamInput, steam64ToAccountId, accountIdToProfileUrl } from '@/shared/steam'
import { decodeRank, type RankInfo } from '@/shared/ranks'

export const API_BASE = 'https://api.deadlock-api.com'
export const GITHUB_REPO = 'vroh5/deadlock-atlas'
export const GITHUB_URL = `https://github.com/${GITHUB_REPO}`

export type ModeKey = 'ranked' | 'unranked' | 'brawl'

export interface HeroAsset {
  id: number
  name: string
  role: string
  image: string
  card: string
  hue: number
}

export interface SteamProfile {
  accountId: number
  name: string
  avatar: string
  profileUrl: string
  countryCode: string | null
}

export interface PlayerSearchHit {
  accountId: number
  name: string
  avatar: string
  profileUrl: string
  matches30d: number | null
}

export interface RawMatchHistoryRow {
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

export interface ActiveMatchPlayer {
  account_id: number
  team?: number | null
  team_parsed?: string | null
  hero_id?: number | null
  abandoned?: boolean | null
}

export interface ActiveTeamStats {
  team?: number | null
  team_parsed?: string | null
  net_worth?: number | null
  brawl_score?: number | null
}

export interface ActiveMatch {
  match_id: number
  start_time: number
  players?: ActiveMatchPlayer[]
  team_stats?: ActiveTeamStats[]
  net_worth_team_0?: number | null
  net_worth_team_1?: number | null
  spectators?: number | null
  match_mode_parsed?: string | null
  game_mode_parsed?: string | null
  region_mode_parsed?: string | null
}

export interface WrappedBundle {
  profile: SteamProfile
  rank: RankInfo | null
  heroes: Map<number, HeroAsset>
  history: RawMatchHistoryRow[]
}

export interface LatestRelease {
  tag: string
  name: string
  url: string
  downloadUrl: string | null
}

export class AtlasApiError extends Error {
  status: number
  code: 'rate_limit' | 'not_found' | 'network' | 'api'
  constructor(message: string, status: number, code: AtlasApiError['code']) {
    super(message)
    this.name = 'AtlasApiError'
    this.status = status
    this.code = code
  }
}

const memCache = new Map<string, { exp: number; data: unknown }>()

function buildUrl(path: string, query?: Record<string, string | number | undefined>): string {
  const url = new URL(`${API_BASE}${path}`)
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === '') continue
      url.searchParams.set(k, String(v))
    }
  }
  return url.toString()
}

async function fetchJson<T>(url: string, ttlMs = 5 * 60_000, timeoutMs = 18_000): Promise<T> {
  const cached = memCache.get(url)
  if (cached && cached.exp > Date.now()) {
    return cached.data as T
  }

  let res: Response
  try {
    res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs)
    })
  } catch (err) {
    throw new AtlasApiError(
      err instanceof Error && err.name === 'TimeoutError'
        ? 'The Deadlock API timed out. Please try again in a moment.'
        : 'Could not reach api.deadlock-api.com. Check your connection or try again shortly.',
      0,
      'network'
    )
  }

  if (res.status === 429) {
    const retryAfter = res.headers.get('retry-after')
    const hint = retryAfter ? ` Please wait ${retryAfter}s and try again.` : ' Please wait a moment and try again.'
    throw new AtlasApiError(`Rate limited by the Deadlock API (HTTP 429).${hint}`, 429, 'rate_limit')
  }

  if (res.status === 404) {
    throw new AtlasApiError('Player or resource was not found on the Deadlock API.', 404, 'not_found')
  }

  if (!res.ok) {
    throw new AtlasApiError(`Deadlock API returned an error (HTTP ${res.status}).`, res.status, 'api')
  }

  const data = (await res.json()) as T
  memCache.set(url, { exp: Date.now() + ttlMs, data })
  return data
}

interface RawHero {
  id: number
  name: string
  description?: { role?: string }
  images?: Record<string, string>
  player_selectable?: boolean
}

export async function getHeroesMap(): Promise<Map<number, HeroAsset>> {
  const raw = await fetchJson<RawHero[]>(
    buildUrl('/v1/assets/heroes', { only_active: 'true', language: 'english' }),
    60 * 60_000
  )
  const map = new Map<number, HeroAsset>()
  for (const h of raw) {
    if (!h || !h.name) continue
    const images = h.images ?? {}
    map.set(h.id, {
      id: h.id,
      name: h.name,
      role: h.description?.role ?? '',
      image: images.icon_image_small_webp || images.icon_image_small || '',
      card: images.icon_hero_card_webp || images.hero_card_critical_webp || images.icon_hero_card || '',
      hue: (h.id * 47 + 13) % 360
    })
  }
  return map
}

/** Live matches for one tracked Steam account. Kept uncached so the lineup stays fresh. */
export async function fetchActiveMatches(accountId: number): Promise<ActiveMatch[]> {
  const raw = await fetchJson<ActiveMatch[]>(
    buildUrl('/v1/matches/active', { account_id: accountId }),
    0,
    12_000
  )
  return Array.isArray(raw) ? raw : []
}

interface RawSteamProfile {
  account_id: number
  personaname?: string
  profileurl?: string
  avatar?: string
  avatarmedium?: string
  avatarfull?: string
  countrycode?: string | null
  matches_played_last_30d?: number | null
}

export async function searchPlayersByName(query: string): Promise<PlayerSearchHit[]> {
  const q = query.trim()
  if (!q) return []
  const raw = await fetchJson<RawSteamProfile[]>(
    buildUrl('/v1/players/steam-search', { search_query: q, limit: 8 }),
    60_000
  )
  if (!Array.isArray(raw)) return []
  return raw.map((p) => ({
    accountId: p.account_id,
    name: p.personaname || `Player ${p.account_id}`,
    avatar: p.avatarfull || p.avatarmedium || p.avatar || '',
    profileUrl: p.profileurl || accountIdToProfileUrl(p.account_id),
    matches30d: p.matches_played_last_30d ?? null
  }))
}

export async function resolveSteamInputToAccountId(rawInput: string): Promise<
  | { kind: 'resolved'; accountId: number }
  | { kind: 'multiple'; hits: PlayerSearchHit[] }
> {
  const parsed = parseSteamInput(rawInput)

  if (parsed.kind === 'accountId' || parsed.kind === 'steam64' || parsed.kind === 'profileUrl') {
    return { kind: 'resolved', accountId: parsed.accountId }
  }

  const query = parsed.kind === 'vanity' ? parsed.vanity : parsed.name
  if (!query.trim()) {
    throw new AtlasApiError('Enter a Steam name, profile link, SteamID64, or account ID.', 400, 'not_found')
  }

  // Note: Steam vanity XML endpoints block browser CORS, so in static web hosting
  // we fall back directly to deadlock-api's steam-search endpoint.
  const hits = await searchPlayersByName(query)
  if (!hits.length) {
    throw new AtlasApiError(
      `No Steam player found for "${query}". Try a numeric account ID, SteamID64, or full profile URL.`,
      404,
      'not_found'
    )
  }

  // If the user gave a vanity URL or an exact case-insensitive match is unique, pick it directly.
  if (hits.length === 1) return { kind: 'resolved', accountId: hits[0].accountId }
  const exact = hits.filter((h) => h.name.toLowerCase() === query.trim().toLowerCase())
  if (exact.length === 1) return { kind: 'resolved', accountId: exact[0].accountId }

  return { kind: 'multiple', hits }
}

export async function fetchWrappedBundle(accountId: number): Promise<WrappedBundle> {
  const [profilesRaw, rankRaw, historyRaw, heroes] = await Promise.all([
    fetchJson<RawSteamProfile[]>(
      buildUrl('/v1/players/steam', { account_ids: accountId }),
      10 * 60_000
    ).catch(() => [] as RawSteamProfile[]),
    fetchJson<{ badge?: number }>(buildUrl(`/v1/players/${accountId}/rank`), 10 * 60_000).catch(
      () => null
    ),
    fetchJson<RawMatchHistoryRow[]>(
      buildUrl(`/v1/players/${accountId}/match-history`),
      3 * 60_000,
      25_000
    ),
    getHeroesMap()
  ])

  const found = Array.isArray(profilesRaw)
    ? profilesRaw.find((p) => p.account_id === accountId)
    : undefined

  // Some private/unknown IDs return empty arrays for both profile and match history.
  if (!found && (!Array.isArray(historyRaw) || historyRaw.length === 0)) {
    throw new AtlasApiError(
      `No Deadlock profile or match history found for account ${accountId}.`,
      404,
      'not_found'
    )
  }

  const profile: SteamProfile = {
    accountId,
    name: found?.personaname || `Player ${accountId}`,
    avatar: found?.avatarfull || found?.avatarmedium || found?.avatar || '',
    profileUrl: found?.profileurl || accountIdToProfileUrl(accountId),
    countryCode: found?.countrycode ?? null
  }

  const rankBadge = rankRaw?.badge ?? 0
  const rank = rankBadge >= 11 && rankBadge <= 116 ? decodeRank(rankBadge) : null

  return {
    profile,
    rank,
    heroes,
    history: Array.isArray(historyRaw) ? historyRaw : []
  }
}

export async function fetchLatestGitHubRelease(): Promise<LatestRelease | null> {
  const cacheKey = `gh-release:${GITHUB_REPO}`
  const cached = memCache.get(cacheKey)
  if (cached && cached.exp > Date.now()) return cached.data as LatestRelease | null

  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(6_000)
    })
    if (!res.ok) {
      memCache.set(cacheKey, { exp: Date.now() + 10 * 60_000, data: null })
      return null
    }
    const json = (await res.json()) as {
      tag_name?: string
      name?: string
      html_url?: string
      assets?: Array<{ name?: string; browser_download_url?: string }>
    }
    if (!json.tag_name || !json.html_url) return null
    const exeAsset = json.assets?.find((a) => a.name?.toLowerCase().endsWith('.exe'))
    const release: LatestRelease = {
      tag: json.tag_name,
      name: json.name || json.tag_name,
      url: json.html_url,
      downloadUrl: exeAsset?.browser_download_url ?? null
    }
    memCache.set(cacheKey, { exp: Date.now() + 10 * 60_000, data: release })
    return release
  } catch {
    return null
  }
}

export { steam64ToAccountId }
