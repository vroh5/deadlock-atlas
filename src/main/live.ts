import { EventEmitter } from 'node:events'
import type {
  ActiveMatch,
  CounterItemAssetMap,
  HeroInfo,
  LiveMatchView,
  LiveState,
  MatchClock,
  ModeKey,
  Settings
} from '@shared/types'
import { deriveLiveMatch, type DerivedLive } from '@shared/live'
import {
  COUNTER_HEROES,
  liveCounterEnemies,
  normalizeEnemySelection,
  resolveCounterHero
} from '@shared/counterItems'
import {
  activeMatchFromRoster,
  bridgeRosterToRows,
  latestCompleteRoster,
  type LiveRosterRow,
  type LogMatchInfo
} from '@shared/gameLog'
import { pollGameLog, readCurrentBridge, type GameLogSnapshot } from './gameLog'
import { fetchLiveRoster, RosterError } from './liveRoster'
import {
  fetchActiveMatches,
  getCounterHeroImages,
  getCounterItemAssets,
  getHeroes,
  getSteamProfiles
} from './atlas'

const STATIC_RETRY_MS = 60_000
const ROSTER_FETCH_TIMEOUT_MS = 12_000

function emptyLog(): GameLogSnapshot {
  return {
    level: 'missing',
    path: null,
    state: { searching: false, searchingSinceSec: null, match: null },
    changed: false
  }
}

export class LiveService extends EventEmitter {
  private state!: LiveState
  private refreshTimer: NodeJS.Timeout | null = null
  private fastTimer: NodeJS.Timeout | null = null
  private polling = false
  private pendingRefresh = false
  private stopped = false
  private demo = false
  private demoTimer: NodeJS.Timeout | null = null
  private demoView: LiveMatchView | null = null
  private demoClock: MatchClock | null = null

  private log: GameLogSnapshot = emptyLog()

  private tracked: LiveState['tracked'] = null
  private paused = false
  private apiError: string | null = null
  private lastPolledAt = 0
  private fetchedAt: number | null = null
  private lastEndedAt: number | null = null

  private rosterView: LiveMatchView | null = null
  private apiView: LiveMatchView | null = null
  private rosterCache: { matchId: number; rows: LiveRosterRow[]; at: number } | null = null
  private rosterFetch: { matchId: number } | null = null
  private rosterBackoff: { matchId: number; retryAt: number; failures: number } | null = null

  private assets: CounterItemAssetMap = {}
  private heroImages: Record<string, string> = {}
  private heroMap = new Map<number, HeroInfo>()
  private assetsLoading = false
  private imagesLoading = false
  private heroMapLoading = false
  private assetsAttemptAt = 0
  private imagesAttemptAt = 0
  private heroMapAttemptAt = 0

  private lastSignature = ''
  private lastQuickRefreshAt = 0

  constructor(private readonly getSettings: () => Settings) {
    super()
    this.recompute(Date.now(), true)
  }

  getState(): LiveState {
    return structuredClone(this.state)
  }

  start(): void {
    this.stopped = false
    this.fastTick()
    if (this.fastTimer) clearInterval(this.fastTimer)
    this.fastTimer = setInterval(() => this.fastTick(), 1000)
    void this.refreshNow('start')
  }

  stop(): void {
    this.stopped = true
    if (this.refreshTimer) clearTimeout(this.refreshTimer)
    if (this.fastTimer) clearInterval(this.fastTimer)
    if (this.demoTimer) clearTimeout(this.demoTimer)
    this.refreshTimer = null
    this.fastTimer = null
    this.demoTimer = null
  }

  private schedule(): void {
    if (this.stopped) return
    if (this.refreshTimer) clearTimeout(this.refreshTimer)
    const interval = Math.max(15000, this.getSettings().pollIntervalMs || 30000)
    this.refreshTimer = setTimeout(() => {
      void this.refreshNow('interval')
    }, interval)
  }

  private trackedFromSettings(settings: Settings): LiveState['tracked'] {
    if (!settings.accountId) return null
    return {
      accountId: settings.accountId,
      name: settings.accountName,
      avatar: settings.accountAvatar
    }
  }

  // ------------------------------------------------------------ fast log tick

  private fastTick(): void {
    if (this.stopped) return
    const now = Date.now()
    this.log = pollGameLog(now)
    const prevPhase = this.state.phase
    const prevMatchId = this.state.match?.matchId ?? null
    const changed = this.recompute(now)
    if (changed) {
      this.publish()
      const nextMatchId = this.state.match?.matchId ?? null
      if (this.state.phase !== prevPhase || nextMatchId !== prevMatchId) {
        void this.refreshNow('phase-change')
      }
    }
    const logMatch = this.log.level === 'live' ? this.log.state.match : null
    if (logMatch && !(this.rosterView && this.rosterView.matchId === logMatch.matchId) && !this.demo) {
      if (now - this.lastQuickRefreshAt >= 3000) {
        this.lastQuickRefreshAt = now
        void this.refreshNow('roster-wait')
      }
    }
  }

  async refreshNow(reason = 'manual'): Promise<LiveState> {
    if (this.stopped) return this.getState()
    if (this.polling) {
      this.pendingRefresh = true
      return this.getState()
    }
    this.polling = true
    try {
      await this.poll(reason)
    } catch (err) {
      console.error('[live] poll failed unexpectedly:', err)
    } finally {
      this.polling = false
      this.schedule()
      if (this.pendingRefresh && !this.stopped) {
        this.pendingRefresh = false
        setTimeout(() => void this.refreshNow('queued'), 0)
      }
    }
    return this.getState()
  }

  private publish(): void {
    this.emit('state', this.getState())
  }

  // -------------------------------------------------------------- static data

  private async getHeroMapCached(): Promise<Map<number, HeroInfo>> {
    if (this.heroMap.size > 0) return this.heroMap
    if (this.heroMapLoading) {
      return this.heroMap
    }
    const now = Date.now()
    if (now - this.heroMapAttemptAt < STATIC_RETRY_MS) return this.heroMap
    this.heroMapAttemptAt = now
    this.heroMapLoading = true
    try {
      const heroes = await getHeroes()
      this.heroMap = new Map(heroes.map((h) => [h.id, h]))
      return this.heroMap
    } catch {
      return this.heroMap
    } finally {
      this.heroMapLoading = false
    }
  }

  /** Kick off the cached assets/portraits/hero map fetch without blocking a poll. */
  private ensureStaticData(): void {
    const now = Date.now()
    if (!this.assetsLoading && Object.keys(this.assets).length === 0 && now - this.assetsAttemptAt >= STATIC_RETRY_MS) {
      this.assetsAttemptAt = now
      this.assetsLoading = true
      getCounterItemAssets()
        .then((map) => {
          if (Object.keys(map).length) {
            this.assets = map
            this.staticDataChanged()
          }
        })
        .catch(() => undefined)
        .finally(() => {
          this.assetsLoading = false
        })
    }
    if (!this.imagesLoading && Object.keys(this.heroImages).length === 0 && now - this.imagesAttemptAt >= STATIC_RETRY_MS) {
      this.imagesAttemptAt = now
      this.imagesLoading = true
      getCounterHeroImages()
        .then((images) => {
          if (Object.keys(images).length) {
            this.heroImages = images
            this.staticDataChanged()
          }
        })
        .catch(() => undefined)
        .finally(() => {
          this.imagesLoading = false
        })
    }
    if (!this.heroMapLoading && this.heroMap.size === 0 && now - this.heroMapAttemptAt >= STATIC_RETRY_MS) {
      this.heroMapAttemptAt = now
      this.heroMapLoading = true
      getHeroes()
        .then((heroes) => {
          this.heroMap = new Map(heroes.map((h) => [h.id, h]))
          if (Object.keys(this.heroImages).length === 0) {
            const images: Record<string, string> = {}
            for (const h of heroes) {
              const img = h.image || h.card
              if (img) images[h.name.trim().toLowerCase()] = img
            }
            if (Object.keys(images).length) this.heroImages = images
          }
        })
        .catch(() => undefined)
        .finally(() => {
          this.heroMapLoading = false
        })
    }
  }

  private staticDataChanged(): void {
    if (this.stopped) return
    if (this.recompute(Date.now())) this.publish()
  }

  // --------------------------------------------------------------------- poll

  private async poll(reason: string): Promise<void> {
    const settings = this.getSettings()
    const now = Date.now()
    this.tracked = this.trackedFromSettings(settings)
    this.paused = settings.paused
    this.lastPolledAt = now
    this.fetchedAt = now
    let shouldPublish = true

    if (this.demo) {
      await this.buildDemo(this.tracked, now)
      this.recompute(now, true)
      this.publish()
      return
    }

    if (settings.paused) {
      this.apiError = null
      this.apiView = null
      this.recompute(now, true)
      this.publish()
      return
    }

    this.ensureStaticData()
    this.log = pollGameLog(now)

    const accountId = settings.accountId
    const logFresh = this.log.level !== 'missing' && this.log.level !== 'stale'
    const logMatch = logFresh && this.log.level === 'live' ? this.log.state.match : null
    const logSearching = logFresh && this.log.state.searching

    this.apiError = null
    if (logMatch) {
      this.apiView = null
      this.rosterView = await this.buildLogView(logMatch, now)
    } else if (logSearching) {
      this.apiView = null
      this.rosterView = null
    } else {
      this.rosterView = null
      if (accountId) {
        let matches: ActiveMatch[] = []
        let feedError: string | null = null
        try {
          matches = await fetchActiveMatches(accountId)
        } catch (err) {
          feedError = err instanceof Error ? err.message : 'Could not reach the Deadlock API'
        }
        if (this.getSettings().accountId !== accountId) {
          return
        }
        this.apiError = feedError
        this.apiView = await this.deriveFromFeed(matches, accountId, now)
      } else {
        this.apiView = null
      }
    }

    const changed = this.recompute(now, true)
    if (changed || shouldPublish) this.publish()
    void reason
  }

  private heroLookup = (id: number): { name: string; image: string } | undefined => {
    const h = this.heroMap.get(id)
    return h ? { name: h.name, image: h.image } : undefined
  }

  private async deriveFromFeed(matches: ActiveMatch[], accountId: number, now: number): Promise<LiveMatchView | null> {
    if (!matches.length) return null
    await this.getHeroMapCached()
    const nowSec = Math.floor(now / 1000)
    for (const match of matches) {
      const derived = deriveLiveMatch(match, { myAccountId: accountId, heroLookup: this.heroLookup, nowSec })
      if (derived) return this.toView(derived, accountId, now)
    }
    return null
  }

  private async buildLogView(logMatch: LogMatchInfo, now: number): Promise<LiveMatchView | null> {
    const accountId = this.tracked?.accountId ?? 0
    const nowSec = Math.floor(now / 1000)
    // 1) Local Mod Manager bridge lines in the log, when present.
    const bridge = readCurrentBridge()
    if (bridge) {
      const rows = bridgeRosterToRows(bridge, accountId)
      if (rows.length) {
        const heroMap = await this.getHeroMapCached()
        if (heroMap.size > 0 || bridge.enemies.every((e) => e.heroId > 0)) {
          const view = await this.deriveRows(logMatch, rows, accountId, nowSec, now)
          if (view) return view
        }
      }
    }
    // 2) Cached or freshly streamed community spectate roster.
    if (this.rosterCache && this.rosterCache.matchId === logMatch.matchId) {
      const view = await this.deriveRows(logMatch, this.rosterCache.rows, accountId, nowSec, now)
      if (view) return view
      return null
    }
    this.ensureRoster(logMatch.matchId)
    return null
  }

  private async deriveRows(
    logMatch: LogMatchInfo,
    rows: LiveRosterRow[],
    accountId: number,
    nowSec: number,
    now: number
  ): Promise<LiveMatchView | null> {
    const startTime = logMatch.gameStartedSec ?? logMatch.lobbyCreatedSec ?? nowSec
    const synthetic = activeMatchFromRoster({ matchId: logMatch.matchId, startTime, roster: rows })
    await this.getHeroMapCached()
    const derived = deriveLiveMatch(synthetic, { myAccountId: accountId, heroLookup: this.heroLookup, nowSec })
    return derived ? this.toView(derived, accountId, now) : null
  }

  private toView(derived: DerivedLive, accountId: number, now: number): LiveMatchView {
    return {
      matchId: derived.matchId,
      startTime: derived.startTime,
      snapshotAt: Math.floor(now / 1000),
      elapsedS: derived.elapsedS,
      modeLabel: derived.modeLabel,
      mode: derived.mode,
      region: derived.region,
      myAccountId: accountId,
      myHeroId: derived.myHeroId,
      myHeroName: derived.myHeroName,
      myHeroImage: derived.myHeroImage,
      myTeam: derived.myTeam,
      allies: derived.allies,
      enemies: derived.enemies,
      myTeamSouls: derived.myTeamSouls,
      enemyTeamSouls: derived.enemyTeamSouls,
      lead: derived.lead,
      brawl: derived.brawl,
      spectators: derived.spectators,
      hints: [],
      hintsLoading: false,
      form: null,
      rankBadge: null,
      rankLabel: null
    }
  }

  private ensureRoster(matchId: number): void {
    if (this.rosterCache && this.rosterCache.matchId === matchId) return
    if (this.rosterFetch && this.rosterFetch.matchId === matchId) return
    const now = Date.now()
    if (this.rosterBackoff && this.rosterBackoff.matchId === matchId && now < this.rosterBackoff.retryAt) return
    this.rosterFetch = { matchId }
    fetchLiveRoster(matchId, ROSTER_FETCH_TIMEOUT_MS)
      .then((rows) => {
        this.rosterFetch = null
        if (!rows.length || !latestCompleteRoster(rows)) {
          throw new RosterError('not_ready', 'Live roster incomplete', 10_000)
        }
        this.rosterCache = { matchId, rows, at: Date.now() }
        this.rosterBackoff = null
        if (this.stopped) return
        if (this.polling) {
          this.pendingRefresh = true
        } else {
          void this.refreshNow('roster-ready')
        }
      })
      .catch((err: unknown) => {
        this.rosterFetch = null
        const failures = this.rosterBackoff && this.rosterBackoff.matchId === matchId ? this.rosterBackoff.failures + 1 : 1
        const base =
          err instanceof RosterError && err.retryAfterMs !== null
            ? err.retryAfterMs
            : err instanceof RosterError && err.kind === 'rate_limited'
              ? 30_000
              : 15_000
        const exponential = Math.min(120_000, ROSTER_FETCH_TIMEOUT_MS * 2 ** Math.min(failures - 1, 3))
        const backoff = Math.min(5 * 60_000, Math.max(base, exponential))
        this.rosterBackoff = { matchId, retryAt: Date.now() + backoff, failures }
        if (failures === 1 || failures % 4 === 0) {
          console.warn('[live] live roster unavailable:', err instanceof Error ? err.message : err)
        }
      })
  }

  // ------------------------------------------------------------ state builder

  private minimalMatch(
    matchId: number,
    startTime: number,
    accountId: number,
    enemies: Array<{ heroId: number; heroName: string }>
  ): LiveMatchView {
    const mapped = enemies.map((e, index) => {
      const hero = this.heroMap.get(e.heroId)
      const canonical = resolveCounterHero(hero?.name) ?? resolveCounterHero(e.heroName)
      const name = canonical ?? (hero?.name || e.heroName || `Hero ${e.heroId}`)
      return {
        accountId: -(index + 1),
        heroId: e.heroId,
        heroName: name,
        heroImage: hero?.image ?? this.heroImages[name.trim().toLowerCase()] ?? '',
        isMe: false,
        abandoned: false
      }
    })
    return {
      matchId,
      startTime,
      snapshotAt: Math.floor(Date.now() / 1000),
      elapsedS: 0,
      modeLabel: 'Unranked',
      mode: 'unranked',
      region: '',
      myAccountId: accountId,
      myHeroId: 0,
      myHeroName: '',
      myHeroImage: '',
      myTeam: 0,
      allies: [],
      enemies: mapped,
      myTeamSouls: 0,
      enemyTeamSouls: 0,
      lead: 0,
      brawl: null,
      spectators: null,
      hints: [],
      hintsLoading: false,
      form: null,
      rankBadge: null,
      rankLabel: null
    }
  }

  /** Fill an enemy-less match with the manually chosen enemy team, when available. */
  private applyManualEnemies(match: LiveMatchView, accountId: number): LiveMatchView {
    if (match.enemies.length > 0) return match
    const selected = normalizeEnemySelection(this.getSettings().overlay.panel.selectedHeroes)
    if (!selected.length) return match
    const byName = new Map<string, HeroInfo>()
    for (const hero of this.heroMap.values()) {
      const key = resolveCounterHero(hero.name)
      if (key) byName.set(key, hero)
    }
    const enemies = selected.map((name, index) => {
      const hero = byName.get(name)
      return {
        accountId: -(1000 + index),
        heroId: hero?.id ?? 0,
        heroName: name,
        heroImage: this.heroImages[name.toLowerCase()] ?? hero?.image ?? '',
        isMe: false,
        abandoned: false
      }
    })
    return { ...match, myAccountId: match.myAccountId || accountId, enemies }
  }

  /** Rebuild the public state from the latest log / feed signals. */
  private recompute(now: number, force = false): boolean {
    const logFresh = this.log.level !== 'missing' && this.log.level !== 'stale'
    const logMatch = logFresh && this.log.level === 'live' ? this.log.state.match : null
    const logStarted = logMatch && logMatch.gameStartedSec !== null ? logMatch : null
    const logPregame = logMatch && logMatch.gameStartedSec === null ? logMatch : null
    const logSearching = logFresh && this.log.state.searching
    const accountId = this.tracked?.accountId ?? 0
    const nowSec = Math.floor(now / 1000)

    let phase: LiveState['phase'] = 'standby'
    let match: LiveMatchView | null = null
    let clock: MatchClock | null = null

    if (this.paused) {
      phase = 'paused'
    } else if (this.demo && this.demoView) {
      phase = 'inMatch'
      const base = this.demoClock
      match = this.demoView
      clock = base
        ? {
            seconds: base.seconds + Math.max(0, Math.floor((now - base.atMs) / 1000)),
            atMs: now,
            running: base.running
          }
        : null
    } else if (logStarted) {
      phase = 'inMatch'
      if (this.rosterView && this.rosterView.matchId === logStarted.matchId) {
        match = this.rosterView
      } else {
        match = this.minimalMatch(
          logStarted.matchId,
          logStarted.gameStartedSec ?? nowSec,
          accountId,
          []
        )
      }
      clock = {
        seconds: Math.max(0, nowSec - logStarted.gameStartedSec!),
        atMs: now,
        running: true
      }
      match.elapsedS = clock.seconds
      match.snapshotAt = nowSec
    } else if (this.apiView && !logSearching && !logPregame) {
      phase = 'inMatch'
      match = this.apiView
      clock = { seconds: Math.max(0, nowSec - this.apiView.startTime), atMs: now, running: true }
      match.elapsedS = clock.seconds
      match.snapshotAt = nowSec
    } else if (logSearching || logPregame) {
      // Queue pill shows from matchmaking start through the draft, until gameplay begins.
      phase = 'searching'
    }

    if (match) match = this.applyManualEnemies(match, accountId)

    const prevPhase = (this.state as LiveState | undefined)?.phase
    if (prevPhase === 'inMatch' && phase !== 'inMatch' && !this.demo) {
      this.lastEndedAt = now
    }

    const next: LiveState = {
      phase,
      match,
      matchClock: clock,
      tracked: this.tracked,
      fetchedAt: this.fetchedAt,
      polledAt: this.lastPolledAt,
      error: phase === 'inMatch' || phase === 'searching' ? null : this.apiError,
      demo: this.demo,
      lastEndedAt: this.lastEndedAt,
      gameLog: this.log.level,
      counterAssets: this.assets,
      heroImages: this.heroImages,
      overlayEnemies: this.computeOverlayEnemies(match)
    }

    const signature = this.signatureOf(next)
    const changed = signature !== this.lastSignature
    this.state = next
    if (changed) this.lastSignature = signature
    return changed || force
  }

  /**
   * Canonical counter-sheet enemy names for the overlay's live tab: resolved
   * from the live match view's enemies. Empty when no live enemies are known.
   */
  private computeOverlayEnemies(match: LiveMatchView | null): readonly string[] {
    return liveCounterEnemies(match?.enemies)
  }

  private signatureOf(s: LiveState): string {
    const m = s.match
    return [
      s.phase,
      s.demo ? 1 : 0,
      s.tracked?.accountId ?? '',
      s.gameLog,
      s.error ?? '',
      s.matchClock ? (s.matchClock.running ? 'r' : 'p') : '-',
      m
        ? `${m.matchId}:${m.myHeroId}:${m.myHeroName}:${m.mode}:${m.enemies
            .map((e) => `${e.heroId}:${e.heroName}`)
            .join(',')}`
        : '',
      Object.keys(s.counterAssets).sort().join(','),
      Object.keys(s.heroImages).sort().join(','),
      s.lastEndedAt ?? ''
    ].join('|')
  }

  // ------------------------------------------------------------------ demo mode

  async startDemo(): Promise<void> {
    this.demo = true
    if (this.demoTimer) clearTimeout(this.demoTimer)
    this.demoTimer = setTimeout(() => {
      void this.stopDemo()
    }, 90000)
    await this.refreshNow('demo')
  }

  async stopDemo(): Promise<void> {
    if (!this.demo) return
    this.demo = false
    if (this.demoTimer) clearTimeout(this.demoTimer)
    this.demoTimer = null
    this.demoView = null
    this.demoClock = null
    await this.refreshNow('demo-stop')
  }

  isDemo(): boolean {
    return this.demo
  }

  private async buildDemo(tracked: LiveState['tracked'], now: number): Promise<void> {
    this.ensureStaticData()
    const heroes = await getHeroes().catch(() => [] as HeroInfo[])
    const byName = new Map<string, HeroInfo>()
    for (const hero of heroes) {
      const key = resolveCounterHero(hero.name)
      if (key) byName.set(key, hero)
    }
    const enemyNames = ['Bebop', 'Seven', 'Abrams', 'Wraith', 'Kelvin', 'Shiv']
    const myHeroName = 'Haze'
    const imageOf = (name: string): string =>
      byName.get(name)?.image ?? this.heroImages[name.toLowerCase()] ?? ''
    const player = (name: string, accountId: number, isMe = false) => ({
      accountId,
      heroId: byName.get(name)?.id ?? 0,
      heroName: name,
      heroImage: imageOf(name),
      isMe,
      abandoned: false
    })
    const allyNames = [myHeroName, ...COUNTER_HEROES.filter((h) => h !== myHeroName && !enemyNames.includes(h)).slice(0, 5)]

    const nowSec = Math.floor(now / 1000)
    // 26:00 puts the demo in the late stage so every row shows the full four-item counter plan.
    const elapsed = 26 * 60
    const mode: ModeKey = 'ranked'
    const view: LiveMatchView = {
      matchId: 159342637,
      startTime: nowSec - elapsed,
      snapshotAt: nowSec,
      elapsedS: elapsed,
      modeLabel: 'Ranked',
      mode,
      region: 'Europe',
      myAccountId: tracked?.accountId ?? 0,
      myHeroId: byName.get(myHeroName)?.id ?? 0,
      myHeroName,
      myHeroImage: imageOf(myHeroName),
      myTeam: 0,
      allies: allyNames.map((name, i) => player(name, 900000 + i, i === 0)),
      enemies: enemyNames.map((name, i) => player(name, 910000 + i)),
      myTeamSouls: 154400,
      enemyTeamSouls: 133300,
      lead: 21100,
      brawl: null,
      spectators: 4,
      hints: [],
      hintsLoading: false,
      form: null,
      rankBadge: null,
      rankLabel: null
    }
    this.apiError = null
    this.demoView = view
    this.demoClock = { seconds: elapsed, atMs: now, running: true }
    if (!this.tracked) {
      this.tracked = tracked ?? { accountId: 0, name: 'Demo player', avatar: null }
    }
  }
}

export async function primeProfile(accountId: number): Promise<{ name: string; avatar: string } | null> {
  try {
    const profiles = await getSteamProfiles([accountId])
    const p = profiles.get(accountId)
    if (!p) return null
    return { name: p.personaname || `Player ${accountId}`, avatar: p.avatarfull || p.avatarmedium || p.avatar || '' }
  } catch {
    return null
  }
}
