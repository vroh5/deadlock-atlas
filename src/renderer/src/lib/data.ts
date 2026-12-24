import type {
  HeroCountersPayload,
  HeroDetailView,
  HeroInfo,
  HeroStatsPayload,
  HeroStatView,
  ItemStatsPayload,
  MatchDetailView,
  ModeKey,
  PatchImpactView,
  PatchNote,
  PlayerProfileView,
  PlayerSearchHit,
  Settings
} from '@shared/types'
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

export function getHeroDetail(heroId: number, mode: ModeKey): Promise<HeroDetailView> {
  return api<HeroDetailView>('data:heroDetail', { heroId, mode })
}

export function getHeroCounters(): Promise<HeroCountersPayload> {
  return api<HeroCountersPayload>('data:heroCounters')
}

export function getItemStats(mode: ModeKey): Promise<ItemStatsPayload> {
  return api<ItemStatsPayload>('data:itemStats', mode)
}

export function getPatches(): Promise<PatchNote[]> {
  return api<PatchNote[]>('data:patches')
}

export function getPatchImpact(patch: PatchNote): Promise<PatchImpactView> {
  // The main process caches by patch date; strip bulky body text from the payload.
  const light: PatchNote = {
    id: patch.id,
    title: patch.title,
    date: patch.date,
    url: patch.url,
    excerpt: patch.excerpt,
    content: ''
  }
  return api<PatchImpactView>('data:patchImpact', light)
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

export async function setOverlayLocked(locked: boolean): Promise<void> {
  await invoke('overlay:setLocked', locked)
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
