import type {
  ApiResult,
  CounterItemView,
  HeroCountersPayload,
  HeroDetailView,
  HeroGameView,
  HeroInfo,
  HeroStatsPayload,
  HeroStatView,
  HeroTrendsPayload,
  ItemDetailView,
  ItemStatsPayload,
  LiveState,
  MatchDetailView,
  ModeKey,
  PatchImpactView,
  PatchNote,
  PlayerHeroInsightsView,
  PlayerLaningView,
  PlayerPerformanceView,
  PlayerProfileView,
  PlayerSearchHit,
  PlayerSocialView,
  Settings
} from '@shared/types'
import {
  COUNTER_ITEMS,
  getMatchupBreakdown,
  itemIconSrc,
  normalizeCounterData,
  type CounterItemsData
} from '@shared/counterItems'
import { api, invoke } from './bridge'

export interface HomePayload {
  mode: ModeKey
  top: HeroStatView[]
  mostPicked: HeroStatView[]
  totalMatches: number
  updatedAt: number
}

export interface ResolvedPlayer {
  accountId: number
  name: string
  avatar: string
  profileUrl: string
}

let heroesPromise: Promise<HeroInfo[]> | null = null

export function getHeroesCached(): Promise<HeroInfo[]> {
  if (!heroesPromise) {
    heroesPromise = api<HeroInfo[]>('data:heroes').catch((err) => {
      heroesPromise = null
      throw err
    })
  }
  return heroesPromise
}

export function getHome(mode: ModeKey): Promise<HomePayload> {
  return api<HomePayload>('data:home', mode)
}

export function getHeroStats(mode: ModeKey): Promise<HeroStatsPayload> {
  return api<HeroStatsPayload>('data:heroStats', mode)
}

export function getHeroTrends(mode: ModeKey): Promise<HeroTrendsPayload> {
  return api<HeroTrendsPayload>('data:heroTrends', mode)
}

export function getLatestPatch(): Promise<PatchNote | null> {
  return api<PatchNote | null>('data:latestPatch')
}

export function getPatchImpact(mode: ModeKey): Promise<PatchImpactView> {
  return api<PatchImpactView>('data:patchImpact', mode)
}

export function getHeroDetail(heroId: number, mode: ModeKey): Promise<HeroDetailView> {
  return api<HeroDetailView>('data:heroDetail', { heroId, mode })
}

export function getHeroGame(heroId: number): Promise<HeroGameView> {
  return api<HeroGameView>('data:heroGame', heroId)
}

export function getItemDetail(itemId: number, mode: ModeKey): Promise<ItemDetailView> {
  return api<ItemDetailView>('data:itemDetail', { itemId, mode })
}

export async function getCounterSheet(): Promise<CounterItemsData> {
  try {
    const res = await invoke<ApiResult<CounterItemsData>>('counters:getData')
    if (res?.ok && res.data) return normalizeCounterData(res.data, COUNTER_ITEMS)
  } catch {
    /* fallback to bundled */
  }
  return COUNTER_ITEMS
}

export async function getHeroCounters(): Promise<HeroCountersPayload> {
  const [heroes, sheet, live] = await Promise.all([
    getHeroesCached(),
    getCounterSheet(),
    invoke<LiveState>('live:get').catch(() => null)
  ])
  const assets = live?.counterAssets ?? {}
  const out: HeroCountersPayload = {}
  for (const h of heroes) {
    const breakdown = getMatchupBreakdown(h.name, sheet)
    if (!breakdown) continue
    const mapItems = (list: typeof breakdown.stages.lane): CounterItemView[] =>
      list.slice(0, 3).map((entry, idx) => {
        const asset = assets[entry.item]
        return {
          itemId: asset?.id ?? idx + 1,
          name: entry.item,
          image: asset?.image || itemIconSrc(entry.item),
          slot: asset?.slot || (entry.color === 'purple' ? 'spirit' : 'vitality'),
          tier: asset?.tier ?? 0,
          cost: asset?.cost ?? 0,
          reason: entry.reason
        }
      })
    out[h.id] = {
      weakPoints: breakdown.threats.map((t) => t.name),
      rows: {
        early: mapItems(breakdown.stages.lane),
        mid: mapItems(breakdown.stages.mid),
        late: mapItems(breakdown.stages.late)
      }
    }
  }
  return out
}

export function getItemStats(mode: ModeKey): Promise<ItemStatsPayload> {
  return api<ItemStatsPayload>('data:itemStats', mode)
}

export function searchPlayers(query: string): Promise<PlayerSearchHit[]> {
  return api<PlayerSearchHit[]>('data:searchPlayers', query)
}

export function resolvePlayer(query: string): Promise<ResolvedPlayer> {
  return api<ResolvedPlayer>('data:resolvePlayer', query)
}

export function getPlayerProfile(accountId: number): Promise<PlayerProfileView> {
  return api<PlayerProfileView>('data:playerProfile', accountId)
}

export function getPlayerPerformance(accountId: number, mode: ModeKey): Promise<PlayerPerformanceView> {
  return api<PlayerPerformanceView>('data:playerPerformance', { accountId, mode })
}

export function getPlayerLaning(accountId: number, mode: ModeKey): Promise<PlayerLaningView> {
  return api<PlayerLaningView>('data:playerLaning', { accountId, mode })
}

export function getPlayerHeroInsights(accountId: number, heroId: number, mode: ModeKey): Promise<PlayerHeroInsightsView> {
  return api<PlayerHeroInsightsView>('data:playerHeroInsights', { accountId, heroId, mode })
}

export function getPlayerSocial(accountId: number, mode: ModeKey): Promise<PlayerSocialView> {
  return api<PlayerSocialView>('data:playerSocial', { accountId, mode })
}

export function getMatchDetail(matchId: number): Promise<MatchDetailView> {
  return api<MatchDetailView>('data:matchDetail', matchId)
}

export async function requestDemoOverlay(): Promise<void> {
  await invoke('overlay:test')
}

export async function stopDemoOverlay(): Promise<void> {
  await invoke('overlay:stopDemo')
}

export async function toggleOverlay(): Promise<void> {
  await invoke('overlay:toggle')
}

export async function resetOverlayPosition(): Promise<void> {
  await invoke('overlay:resetPosition')
}

export async function hideOverlay(): Promise<void> {
  await invoke('window:hideOverlay')
}

export async function updateSettingsRaw(patch: Record<string, unknown>): Promise<{ settings: Settings; hotkeyErrors: string[] }> {
  return invoke('settings:update', patch)
}
