// Shared types used by the Electron main process, preload bridge and renderer.

export type ModeKey = 'ranked' | 'unranked' | 'brawl'
export type Tier = 'S' | 'A' | 'B' | 'C' | 'D'

export const MODE_LABELS: Record<ModeKey, string> = {
  ranked: 'Ranked',
  unranked: 'Unranked',
  brawl: 'Street Brawl'
}

export interface HeroInfo {
  id: number
  name: string
  role: string
  description: string
  image: string
  card: string
  minimap: string
  complexity: number
  tags: string[]
  hue: number
}

export interface ItemInfo {
  id: number
  name: string
  type: 'upgrade' | 'ability' | 'weapon' | 'unknown'
  slot: string
  tier: number
  cost: number
  image: string
  description: string
  shopable: boolean
}

export interface HeroStatView {
  heroId: number
  name: string
  role: string
  image: string
  card: string
  matches: number
  wins: number
  losses: number
  winRate: number
  pickRate: number
  tier: Tier
  kda: number
  rank: number
}

export interface HeroStatsPayload {
  mode: ModeKey
  list: HeroStatView[]
  totalMatches: number
  updatedAt: number
  minMatches: number
}

export interface MatchupView {
  heroId: number
  name: string
  image: string
  winRate: number
  matches: number
}

export interface BuildItemView {
  id: number
  name: string
  image: string
}

export interface BuildView {
  buildId: number
  name: string
  description: string
  winRate: number
  matches: number
  wins: number
  items: BuildItemView[]
}

export interface AbilityOrderView {
  abilities: Array<{ id: number; name: string; image: string }>
  winRate: number
  matches: number
  avgUpgradeTimes: number[]
}

export interface ItemPerfView {
  itemId: number
  name: string
  image: string
  slot: string
  tier: number
  cost: number
  winRate: number
  pickRate: number
  matches: number
  avgBuyTimeS: number | null
  winDelta?: number | null
}

export interface HeroDetailView {
  mode: ModeKey
  hero: HeroInfo
  stats: HeroStatView
  counters: MatchupView[]
  favored: MatchupView[]
  builds: BuildView[]
  abilities: AbilityOrderView[]
  items: ItemPerfView[]
  updatedAt: number
}

export type CounterStage = 'early' | 'mid' | 'late'

export interface CounterItemView {
  itemId: number
  name: string
  image: string
  slot: string
  tier: number
  cost: number
  reason: string
}

export interface HeroCounterItemsView {
  /** Weak points to exploit, strongest first, as short labels. */
  weakPoints: string[]
  rows: Record<CounterStage, CounterItemView[]>
}

/** Counter item icons per hero id. */
export type HeroCountersPayload = Record<number, HeroCounterItemsView>

export interface ItemStatsPayload {
  mode: ModeKey
  list: ItemPerfView[]
  totalMatches: number
  updatedAt: number
}

export interface PlayerSearchHit {
  accountId: number
  name: string
  avatar: string
  profileUrl: string
  matches30d: number | null
}

export interface PlayerHeroStat {
  heroId: number
  name: string
  image: string
  matches: number
  wins: number
  winRate: number
  kda: number
  lastPlayed: number | null
}

export interface PlayerMatchRow {
  matchId: number
  heroId: number
  heroName: string
  heroImage: string
  mode: ModeKey
  modeLabel: string
  result: 'win' | 'loss' | 'unknown'
  kills: number
  deaths: number
  assists: number
  netWorth: number
  lastHits: number
  denies: number
  durationS: number
  startTime: number
  playerTeam: number
  rankedBadge: number | null
  rankedDelta: number | null
}

export interface PlayerProfileView {
  accountId: number
  name: string
  avatar: string
  profileUrl: string
  countryCode: string | null
  rankBadge: number
  rankLabel: string
  heroStats: PlayerHeroStat[]
  matches: PlayerMatchRow[]
  totals: { matches: number; wins: number; losses: number; winRate: number; kda: number }
  fetchedAt: number
}

export interface MatchItemView {
  id: number
  name: string
  image: string
  tier: number
  cost: number
  sold: boolean
}

export interface MatchPlayerView {
  accountId: number
  name: string
  avatar: string
  heroId: number
  heroName: string
  heroImage: string
  team: number
  kills: number
  deaths: number
  assists: number
  netWorth: number
  lastHits: number
  denies: number
  level: number
  items: MatchItemView[]
}

export interface MatchDetailView {
  matchId: number
  durationS: number
  winningTeam: number | null
  modeLabel: string
  mode: ModeKey
  startTime: number
  players: MatchPlayerView[]
  teamNetWorth: [number, number]
  teamKills: [number, number]
}

export interface PatchNote {
  id: string
  title: string
  date: number
  url: string
  excerpt: string
  content: string
  feed?: string
}

export interface PatchMover {
  id: number
  name: string
  image: string
  before: number
  after: number
  delta: number
  matches: number
}

export interface PatchImpactView {
  patch: PatchNote
  heroRisers: PatchMover[]
  heroFallers: PatchMover[]
  itemRisers: PatchMover[]
  itemFallers: PatchMover[]
  sampleAfter: number
  computedAt: number
}

// ---------------------------------------------------------------- live overlay

export interface ActiveMatchPlayer {
  account_id: number
  team?: number
  team_parsed?: string
  hero_id?: number | null
  abandoned?: unknown
}

export interface ActiveTeamStats {
  team: number
  team_parsed?: string
  net_worth?: number
  objectives_mask?: number
  brawl_score?: number
}

export interface ActiveMatch {
  match_id: number
  start_time: number
  duration_s?: number | null
  match_mode_parsed?: string | null
  game_mode_parsed?: string | null
  region_mode_parsed?: string | null
  region_mode?: number | null
  net_worth_team_0?: number | null
  net_worth_team_1?: number | null
  team_stats?: ActiveTeamStats[]
  players: ActiveMatchPlayer[]
  spectators?: number | null
  match_score?: number | null
  winning_team?: number | null
  lobby_id?: number | null
  low_pri_pool?: boolean | null
}

export interface OverlayLineupPlayer {
  accountId: number
  heroId: number
  heroName: string
  heroImage: string
  isMe: boolean
  abandoned: boolean
}

export interface HintItemView {
  id: number
  name: string
  image: string
  winRate: number
  matches: number
}

export interface CounterHintView {
  enemyHeroId: number
  enemyName: string
  enemyImage: string
  enemyWinRate: number | null
  enemyMatches: number
  threat: 'high' | 'medium' | 'low'
  items: HintItemView[]
}

export interface HeroFormView {
  heroId: number
  heroName: string
  heroImage: string
  matches: number
  wins: number
  winRate: number
  recent: Array<'W' | 'L'>
}

export interface LiveMatchView {
  matchId: number
  startTime: number
  snapshotAt: number
  elapsedS: number
  modeLabel: string
  mode: ModeKey
  region: string
  myAccountId: number
  myHeroId: number
  myHeroName: string
  myHeroImage: string
  myTeam: 0 | 1
  allies: OverlayLineupPlayer[]
  enemies: OverlayLineupPlayer[]
  myTeamSouls: number
  enemyTeamSouls: number
  lead: number
  brawl: { mine: number; theirs: number } | null
  spectators: number | null
  hints: CounterHintView[]
  hintsLoading: boolean
  form: HeroFormView | null
  rankBadge: number | null
  rankLabel: string | null
}

export interface LiveState {
  phase: 'paused' | 'standby' | 'inMatch'
  match: LiveMatchView | null
  tracked: { accountId: number; name: string | null; avatar: string | null } | null
  fetchedAt: number | null
  polledAt: number
  error: string | null
  demo: boolean
  lastEndedAt: number | null
  /** State of Deadlock's local console.log, used to find the player's own match. */
  gameLog: 'missing' | 'stale' | 'ready' | 'live'
}

export interface OverlaySettings {
  enabled: boolean
  opacity: number
  locked: boolean
  bounds: { x: number; y: number; width: number; height: number } | null
}

export type SettingsPatch = Partial<Omit<Settings, 'overlay' | 'hotkeys'>> & {
  overlay?: Partial<OverlaySettings>
  hotkeys?: Partial<Settings['hotkeys']>
}

export interface Settings {
  accountId: number | null
  accountName: string | null
  accountAvatar: string | null
  hasOnboarded: boolean
  theme: 'dark' | 'light'
  overlay: OverlaySettings
  hotkeys: { toggle: string; lock: string }
  launchAtLogin: boolean
  minimizeToTray: boolean
  pollIntervalMs: number
  paused: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  accountId: null,
  accountName: null,
  accountAvatar: null,
  hasOnboarded: false,
  theme: 'dark',
  overlay: { enabled: true, opacity: 1, locked: true, bounds: null },
  hotkeys: { toggle: 'CommandOrControl+Shift+O', lock: 'CommandOrControl+Shift+L' },
  launchAtLogin: false,
  minimizeToTray: true,
  pollIntervalMs: 30000,
  paused: false
}

export interface Bootstrap {
  settings: Settings
  live: LiveState
  version: string
  platform: string
  hotkeyErrors: string[]
}

export interface OverlayConfig {
  locked: boolean
  opacity: number
  enabled: boolean
  demo: boolean
  forceShown: boolean
  bounds: { x: number; y: number; width: number; height: number } | null
}

export interface ApiResult<T> {
  ok: boolean
  data?: T
  error?: string
}
