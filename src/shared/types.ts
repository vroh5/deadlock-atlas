// Shared types used by the Electron main process, preload bridge and renderer.

import { DEFAULT_SCOREBOARD_SETTINGS, type ScoreboardSettings } from './scoreboard'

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
  /** Short archetype from the game data: mystic, marksman, brawler, healer or assassin. */
  heroType: string
  playstyle: string
  lore: string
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
  heroType: string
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
  activation?: string
  isActive?: boolean
  description?: string
  isCounter?: boolean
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

export interface PatchNote {
  id: string
  title: string
  /** Unix seconds of the patch announcement (from the big-days list when available). */
  date: number
  url: string
}

export interface PatchMover {
  heroId: number
  name: string
  image: string
  before: number
  after: number
  delta: number
  matches: number
}

export interface PatchImpactView {
  patch: PatchNote | null
  heroRisers: PatchMover[]
  heroFallers: PatchMover[]
  sampleAfter: number
  computedAt: number
}

export interface HeroTrendView {
  heroId: number
  name: string
  image: string
  /** Win rate over the last 7 days. */
  winRate: number
  /** Win rate over the 7 days before that. */
  priorWinRate: number
  /** winRate minus priorWinRate, in percentage points. Null when either week is too small. */
  delta: number | null
  /** Daily win rate, oldest first. Days with no games are skipped. */
  series: number[]
  matches: number
}

export interface HeroTrendsPayload {
  mode: ModeKey
  days: number
  /** Minimum games needed in each 7-day window for a delta. */
  minWindowMatches: number
  byHero: Record<number, HeroTrendView>
  risers: HeroTrendView[]
  fallers: HeroTrendView[]
  updatedAt: number
}

export interface PlayerSearchHit {
  accountId: number
  name: string
  avatar: string
  profileUrl: string
  matches30d: number | null
}

// ---------------------------------------------------------------- game intel

export interface HeroAbilityUpgradeView {
  label: string
  bonus: string
}

export interface HeroAbilityView {
  id: number
  name: string
  image: string
  slot: string
  /** signature, ultimate, innate, melee or another game tag. */
  kind: string
  kindLabel: string
  description: string
  quip: string
  cooldown: string | null
  stats: Array<{ label: string; value: string }>
  upgrades: Array<{ tier: number; description: string; changes: HeroAbilityUpgradeView[] }>
}

export interface HeroBaseStatView {
  label: string
  value: string
}

export interface HeroPopularItemView {
  itemId: number
  name: string
  image: string
  pickPct: number
  winRatePct: number
}

export interface HeroPopularStageView {
  stage: 'early' | 'mid' | 'late'
  label: string
  items: HeroPopularItemView[]
}

export interface PatchChangeView {
  patchTitle: string
  url: string
  date: number
  lines: string[]
}

export interface HeroGameView {
  heroId: number
  baseStats: HeroBaseStatView[]
  abilities: HeroAbilityView[]
  popularStages: HeroPopularStageView[]
  patchChanges: PatchChangeView[]
}

export interface ItemStatView {
  label: string
  value: string
  section: string
}

export interface ItemEffectView {
  kind: string
  text: string
}

export interface ItemBonusView {
  label: string
  bonus: string
}

export interface ItemGameView {
  itemId: number
  name: string
  image: string
  slot: string
  tier: number
  cost: number
  activation: string
  isActive: boolean
  description: string
  effects: ItemEffectView[]
  stats: ItemStatView[]
  cooldown: string | null
  bonuses: ItemBonusView[]
  patchChanges: PatchChangeView[]
}

export interface ItemBestHeroView {
  heroId: number
  name: string
  image: string
  winRate: number
  pickRate: number
  matches: number
}

export interface ItemDetailView {
  mode: ModeKey
  item: ItemGameView
  perf: ItemPerfView | null
  bestHeroes: ItemBestHeroView[]
  updatedAt: number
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
  heroLevel: number
  rankedBadge: number | null
  rankedDelta: number | null
  /** Patch note that was live when the match started, when known. */
  patchTitle: string | null
  patchDate: number | null
  abandoned: boolean
  lowPri: boolean
}

export interface PlayerPatchView {
  title: string
  date: number
  url: string
}

export interface PlayerRankView {
  badge: number
  tier: number
  subrank: number
  label: string
  lastMatch: {
    matchId: number
    startTime: number
    delta: number | null
    initialProgress: number | null
    finalProgress: number | null
    calibrationGames: number | null
    demotionProtectionGames: number | null
    consumedDemotionProtection: boolean | null
  } | null
}

export interface PlayerProfileView {
  accountId: number
  name: string
  avatar: string
  profileUrl: string
  countryCode: string | null
  rankBadge: number
  rankLabel: string
  rank: PlayerRankView | null
  heroStats: PlayerHeroStat[]
  matches: PlayerMatchRow[]
  /** Patch notes that were live during at least one loaded match, newest first. */
  patches: PlayerPatchView[]
  /** Rolling window used for the last-30-days views. */
  windowDays: number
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
  /** Match clock in seconds when the item was bought. */
  timeS: number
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
  /** Rank badge at the start of the match, when the game data has it. */
  rankBadge: number | null
  /** Hero damage dealt in the match, when the game data has it. */
  damage: number | null
  /** Healing done to heroes in the match, when the game data has it. */
  healing: number | null
  /** Net worth over the match clock, one point per game snapshot. */
  timeline: Array<{ t: number; netWorth: number }>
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

// ------------------------------------------------------------- player intel

export interface MetricSummary {
  avg: number
  median: number
  p25: number
  p75: number
  p90: number
}

export type MetricMap = Record<string, MetricSummary | null>

export interface PlayerPerformanceView {
  mode: ModeKey
  windowDays: number
  /** Average and percentile values per metric over the player's matches in the window. */
  overall: MetricMap
  /** The same metrics split by hero id. */
  byHero: Record<number, MetricMap>
  updatedAt: number
}

export interface PlayerLaningView {
  mode: ModeKey
  /** Number of recent matches that had a usable game snapshot. */
  sampleMatches: number
  /** Average state at the snapshot nearest 10 minutes. */
  atTen: {
    timeS: number
    netWorth: number | null
    creepKills: number | null
    denies: number | null
    playerDamage: number | null
    healing: number | null
    level: number | null
    deaths: number | null
  } | null
  /** Per-minute averages over the whole match from the same sample. */
  perMin: {
    netWorth: number | null
    playerDamage: number | null
    healing: number | null
    creepKills: number | null
    denies: number | null
  } | null
  updatedAt: number
}

export interface HeroInsightItem {
  itemId: number
  name: string
  image: string
  tier: number
  cost: number
  /** How many of the sampled matches bought this item. */
  matches: number
  avgBuyTimeS: number | null
}

export interface HeroInsightAbilityEvent {
  abilityId: number
  name: string
  image: string
  kindLabel: string
  timeS: number
  /** 1 = first point, then 2, 3 ... */
  level: number
}

export interface PlayerHeroInsightsView {
  accountId: number
  heroId: number
  mode: ModeKey
  matchesSampled: number
  items: HeroInsightItem[]
  abilityOrder: HeroInsightAbilityEvent[]
  abilityOrderMatchId: number | null
  updatedAt: number
}

export interface PlayerSocialEntry {
  accountId: number
  name: string
  avatar: string
  matches: number
  wins: number
  winRate: number
  /** True when at least one shared match was played in the same party. */
  party: boolean
  lastMatchId: number | null
}

export interface PlayerSocialView {
  mode: ModeKey
  windowDays: number
  mates: PlayerSocialEntry[]
  enemies: PlayerSocialEntry[]
  mateCount: number
  enemyCount: number
  updatedAt: number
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

export type LivePhase = 'paused' | 'standby' | 'searching' | 'inMatch'

/** Soul cost, tier, slot, and shop icon for a counter item, from the cached /v1/assets/items data. */
export interface CounterItemAsset {
  id: number
  name: string
  cost: number
  image: string
  slot?: string
  tier?: number
}

/** Keyed by the exact item name used in counter-items.json. */
export type CounterItemAssetMap = Record<string, CounterItemAsset>

export interface MatchClock {
  /** Seconds elapsed in the match at `atMs`. */
  seconds: number
  atMs: number
  /** False while the lobby is formed but gameplay has not started (clock stays at 0:00). */
  running: boolean
}

export interface LiveState {
  phase: LivePhase
  match: LiveMatchView | null
  /** Match clock shared by game log and the player, independent of roster availability. */
  matchClock: MatchClock | null
  tracked: { accountId: number; name: string | null; avatar: string | null } | null
  fetchedAt: number | null
  polledAt: number
  error: string | null
  demo: boolean
  lastEndedAt: number | null
  /** State of Deadlock's local console.log, used to find the player's own match. */
  gameLog: 'missing' | 'stale' | 'ready' | 'live'
  /** Soul costs and shop icons from the cached deadlock-api.com items asset. */
  counterAssets: CounterItemAssetMap
  /** Hero portraits keyed by lowercased hero name, for manual picks without a live roster. */
  heroImages: Record<string, string>
  /** Enemy hero names detected from live match (canonical counter-sheet names). */
  overlayEnemies: readonly string[]
}

export interface CounterPanelSettings {
  /** Enemy heroes picked manually as a fallback when no live lineup is available (max six). */
  selectedHeroes: string[]
}

export interface OverlaySettings {
  enabled: boolean
  /** Show the overlay by itself when a match starts. When off, use the hotkey or test button. */
  autoShow: boolean
  opacity: number
  /** Panel scale (0.05–1.00) applied to the 640 px wide overlay design. */
  scale: number
  /** Settings version for scale migrations. */
  scaleRev: number
  /** Text size inside the popup (0.80–1.40). Does not change the popup footprint. */
  textScale: number
  /** In-game popup overscaling: scales the overlay window and its content only. */
  overscale: number
  /** True once the user moves the scale slider themselves (keeps a chosen 100%). */
  scaleCustom?: boolean
  /** Saved top-left corner of the overlay panel; null = centered near the top. */
  position: { x: number; y: number } | null
  /** Sidebar is collapsed to the narrow enemy-icon rail. Saved across restarts. */
  collapsed: boolean
  panel: CounterPanelSettings
}

/** The overlay lays out at 640 CSS px wide; the window is this width times the scale. */
export const OVERLAY_DESIGN_WIDTH = 640
/** Collapsed sidebar rail width in design px (56 px on screen at the 50% default scale). */
export const OVERLAY_SIDEBAR_COLLAPSED_WIDTH = 112
/** Time the sidebar takes to slide between expanded and collapsed, in ms. */
export const OVERLAY_SIDEBAR_ANIM_MS = 200
/** Initial window height until the renderer reports the real content height. */
export const OVERLAY_DEFAULT_HEIGHT = 760
export const OVERLAY_SCALE_MIN = 0.05
export const OVERLAY_SCALE_MAX = 1
export const OVERLAY_SCALE_REV = 4
/** Smallest default size: 50% = 320 px wide. The overlay scale is separate from the app zoom. */
export const OVERLAY_SCALE_DEFAULT = 0.5
export const OVERLAY_TEXT_MIN = 0.8
export const OVERLAY_TEXT_MAX = 2
export const OVERLAY_TEXT_DEFAULT = 1.8
export const OVERLAY_MIN_OPACITY = 0.2
export const OVERLAY_MAX_OPACITY = 1
/** Application overscaling: main app window zoom. The overlay has its own overscaling. */
export const APP_ZOOM_MIN = 0.5
export const APP_ZOOM_MAX = 2
export const APP_ZOOM_DEFAULT = 1
/** In-game popup overscaling: overlay window zoom multiplier on top of the overlay scale. */
export const OVERLAY_OVERSCALE_MIN = 0.5
export const OVERLAY_OVERSCALE_MAX = 2
export const OVERLAY_OVERSCALE_DEFAULT = 1
/** Settings version for the overscaling defaults migration. */
export const OVERSCALE_REV = 2

export type SettingsPatch = Partial<Omit<Settings, 'overlay' | 'hotkeys' | 'scoreboard'>> & {
  overlay?: Partial<OverlaySettings>
  hotkeys?: Partial<Settings['hotkeys']>
  scoreboard?: Partial<ScoreboardSettings>
}

export interface Settings {
  accountId: number | null
  accountName: string | null
  accountAvatar: string | null
  hasOnboarded: boolean
  theme: 'dark' | 'light'
  appZoom: number
  overscaleRev: number
  overlay: OverlaySettings
  hotkeys: { toggle: string; sidebar: string }
  /** Automatic enemy detection from the in-game scoreboard (Tab screen). */
  scoreboard: ScoreboardSettings
  launchAtLogin: boolean
  /** Start with no main window; Atlas stays in the tray until opened. */
  startMinimized: boolean
  minimizeToTray: boolean
  /** Hide the main window while a match is live and show it again after. */
  hideMainInMatch: boolean
  /** Reduce interface animations. */
  reduceMotion: boolean
  /** Show a Windows notification when a match starts and ends. */
  notifications: boolean
  /** Game mode used on launch and when this setting changes. */
  defaultMode: ModeKey
  pollIntervalMs: number
  paused: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  accountId: null,
  accountName: null,
  accountAvatar: null,
  hasOnboarded: false,
  theme: 'dark',
  appZoom: APP_ZOOM_DEFAULT,
  overscaleRev: OVERSCALE_REV,
  overlay: {
    enabled: true,
    autoShow: true,
    opacity: 1,
    scale: OVERLAY_SCALE_DEFAULT,
    scaleCustom: false,
    scaleRev: OVERLAY_SCALE_REV,
    textScale: OVERLAY_TEXT_DEFAULT,
    overscale: OVERLAY_OVERSCALE_DEFAULT,
    position: null,
    collapsed: false,
    panel: { selectedHeroes: [] }
  },
  hotkeys: { toggle: 'CommandOrControl+Shift+O', sidebar: 'F8' },
  scoreboard: DEFAULT_SCOREBOARD_SETTINGS,
  launchAtLogin: false,
  startMinimized: false,
  minimizeToTray: true,
  hideMainInMatch: false,
  reduceMotion: false,
  notifications: true,
  defaultMode: 'ranked',
  pollIntervalMs: 30000,
  paused: false
}

export interface ConnectionStatus {
  /** console.log found on this machine, or null when none was found. */
  logPath: string | null
  logState: LiveState['gameLog']
  /** Default paths that Atlas searches for Deadlock's console.log. */
  searchedPaths: string[]
  /** True when Mod Manager's live scoreboard bridge lines were found in the log tail. */
  bridgeDetected: boolean
  phase: LivePhase
  demo: boolean
  trackedName: string | null
  activeMatchId: number | null
  activeHero: string | null
  polledAt: number
  fetchedAt: number | null
  error: string | null
  checkedAt: number
}

export interface MemoryInfo {
  workingSetMB: number
  privateMB: number
  processCount: number
  cacheBytes: number
  cacheFiles: number
  sampledAt: number
}

export interface CacheInfo {
  bytes: number
  files: number
  dir: string
}

export interface UpdateInfo {
  current: string
  latest: string | null
  url: string | null
  publishedAt: number | null
  hasUpdate: boolean
  error: string | null
  checkedAt: number
}

export interface DiagnosticsResult {
  saved: boolean
  path?: string
  error?: string
}

export interface Bootstrap {
  settings: Settings
  live: LiveState
  version: string
  platform: string
  /** False for a development build; some Windows features (startup entry) need the installed app. */
  packaged: boolean
  hotkeyErrors: string[]
}

export interface OverlayConfig {
  opacity: number
  enabled: boolean
  demo: boolean
  forceShown: boolean
  scale: number
}

export interface ApiResult<T> {
  ok: boolean
  data?: T
  error?: string
}

