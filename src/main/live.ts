import { EventEmitter } from 'node:events'
import type {
  CounterHintView,
  HeroFormView,
  HintItemView,
  LiveMatchView,
  LiveState,
  ModeKey,
  Settings
} from '@shared/types'
import { deriveLiveMatch, rankHints, recentForm, type RawHintInput } from '@shared/live'
import { activeMatchFromRoster, bridgeRosterToRows, type LiveRosterRow } from '@shared/gameLog'
import { decodeRank } from '@shared/ranks'
import { apiGet } from './api'
import { readGameLogBridge, readGameLogStatus } from './gameLog'
import { fetchLiveRoster } from './liveRoster'
import {
  fetchActiveMatches,
  getCounterItems,
  getCounterMatrix,
  getHeroes,
  getHeroMap,
  getSteamProfiles
} from './atlas'

interface FormResult {
  form: HeroFormView
  rankBadge: number | null
  rankLabel: string | null
}

const FORM_TTL = 5 * 60 * 1000

export class LiveService extends EventEmitter {
  private state: LiveState
  private timer: NodeJS.Timeout | null = null
  private polling = false
  private demo = false
  private demoTimer: NodeJS.Timeout | null = null
  private formCache = new Map<string, { exp: number; data: FormResult }>()
  private currentlyLoadingKey: string | null = null
  private stopped = false
  private gameLog: LiveState['gameLog'] = 'missing'
  private rosterCache: { matchId: number; rows: LiveRosterRow[]; at: number } | null = null

  constructor(private readonly getSettings: () => Settings) {
    super()
    this.state = this.emptyState('standby')
  }

  private emptyState(phase: LiveState['phase']): LiveState {
    return {
      phase,
      match: null,
      tracked: null,
      fetchedAt: null,
      polledAt: 0,
      error: null,
      demo: false,
      lastEndedAt: null,
      gameLog: this.gameLog
    }
  }

  getState(): LiveState {
    return structuredClone(this.state)
  }

  start(): void {
    this.stopped = false
    void this.refreshNow('start')
  }

  stop(): void {
    this.stopped = true
    if (this.timer) clearTimeout(this.timer)
    if (this.demoTimer) clearTimeout(this.demoTimer)
    this.timer = null
    this.demoTimer = null
  }

  private schedule(): void {
    if (this.stopped) return
    if (this.timer) clearTimeout(this.timer)
    const interval = Math.max(15000, this.getSettings().pollIntervalMs || 30000)
    this.timer = setTimeout(() => {
      void this.refreshNow('interval')
    }, interval)
  }

  private publish(): void {
    this.emit('state', this.getState())
  }

  async refreshNow(reason = 'manual'): Promise<LiveState> {
    if (this.stopped) return this.getState()
    if (this.polling) return this.getState()
    this.polling = true
    try {
      await this.poll(reason)
    } catch (err) {
      console.error('[live] poll failed unexpectedly:', err)
    } finally {
      this.polling = false
      this.schedule()
    }
    return this.getState()
  }

  private trackedFromSettings(settings: Settings): LiveState['tracked'] {
    if (!settings.accountId) return null
    return {
      accountId: settings.accountId,
      name: settings.accountName,
      avatar: settings.accountAvatar
    }
  }

  private async poll(reason: string): Promise<void> {
    const settings = this.getSettings()
    const tracked = this.trackedFromSettings(settings)
    const polledAt = Date.now()

    if (this.demo) {
      await this.buildDemo(tracked, polledAt)
      this.publish()
      return
    }

    if (settings.paused) {
      const next: LiveState = {
        ...this.emptyState('paused'),
        tracked,
        polledAt,
        lastEndedAt: this.state.lastEndedAt
      }
      this.state = next
      this.publish()
      return
    }

    if (!settings.accountId) {
      this.state = { ...this.emptyState('standby'), polledAt }
      this.publish()
      return
    }

    const accountId = settings.accountId
    let matches: Awaited<ReturnType<typeof fetchActiveMatches>> = []
    let feedError: string | null = null
    try {
      matches = await fetchActiveMatches(accountId)
    } catch (err) {
      feedError = err instanceof Error ? err.message : 'Could not reach the Deadlock API'
    }

    if (this.getSettings().accountId !== accountId) return

    // The Watch tab feed only covers the top ~200 matches. When Deadlock runs
    // with -condebug its console.log names our lobby, and the live spectate
    // stream then gives both teams for any match.
    const log = readGameLogStatus()
    this.gameLog = log.level

    let derived = null
    let logMatchWaiting = false
    const heroMap = await getHeroMap().catch(() => new Map())
    const heroLookup = (id: number) => {
      const h = heroMap.get(id)
      return h ? { name: h.name, image: h.image } : undefined
    }
    if (log.live) {
      // Prefer the Mod Manager live bridge in the log (local, every 2 seconds);
      // fall back to the community live spectate stream.
      const bridge = log.path ? readGameLogBridge(log.path) : null
      const roster = bridge
        ? bridgeRosterToRows(bridge, accountId)
        : await this.loadRoster(log.live.matchId)
      if (roster && roster.some((r) => r.accountId === accountId)) {
        const activeRow = matches.find((m) => m.match_id === log.live!.matchId) ?? null
        const synthetic = activeMatchFromRoster({
          matchId: log.live.matchId,
          startTime: log.live.startTime,
          roster,
          activeRow
        })
        derived = deriveLiveMatch(synthetic, { myAccountId: accountId, heroLookup })
      }
      if (!derived) logMatchWaiting = true
    }
    if (!derived) {
      for (const match of matches) {
        const d = deriveLiveMatch(match, { myAccountId: accountId, heroLookup })
        if (d) {
          derived = d
          break
        }
      }
    }

    const prev = this.state.match
    if (!derived) {
      const ended = Boolean(prev)
      this.hintsLoadingKey = null
      this.state = {
        ...this.emptyState('standby'),
        tracked,
        polledAt,
        fetchedAt: Date.now(),
        error: logMatchWaiting
          ? 'Match found in the game log, but the live lineups did not load yet. Atlas will retry.'
          : feedError,
        lastEndedAt: ended ? Date.now() : this.state.lastEndedAt
      }
      this.publish()
      return
    }

    const sameMatch = prev && prev.matchId === derived.matchId && prev.myHeroId === derived.myHeroId && prev.mode === derived.mode
    const baseView: LiveMatchView = {
      matchId: derived.matchId,
      startTime: derived.startTime,
      snapshotAt: Math.floor(Date.now() / 1000),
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
      hints: sameMatch ? prev.hints : [],
      hintsLoading: sameMatch ? prev.hintsLoading : true,
      form: sameMatch ? prev.form : null,
      rankBadge: sameMatch ? prev.rankBadge : null,
      rankLabel: sameMatch ? prev.rankLabel : null
    }
    this.state = {
      phase: 'inMatch',
      match: baseView,
      tracked,
      fetchedAt: Date.now(),
      polledAt,
      error: null,
      demo: false,
      lastEndedAt: this.state.lastEndedAt,
      gameLog: this.gameLog
    }
    this.publish()

    const key = `${derived.matchId}:${derived.myHeroId}:${derived.mode}`
    if (!sameMatch || baseView.hintsLoading || !baseView.form) {
      void this.enrich(key, accountId, derived.myHeroId, baseView)
    }
    void reason
  }

  private hintsLoadingKey: string | null = null

  private async loadRoster(matchId: number): Promise<LiveRosterRow[] | null> {
    const cached = this.rosterCache
    if (cached && cached.matchId === matchId && Date.now() - cached.at < 20_000) return cached.rows
    try {
      const rows = await fetchLiveRoster(matchId)
      if (rows.length) {
        this.rosterCache = { matchId, rows, at: Date.now() }
        return rows
      }
    } catch (err) {
      console.warn('[live] live roster unavailable:', err instanceof Error ? err.message : err)
    }
    if (cached && cached.matchId === matchId && Date.now() - cached.at < 10 * 60_000) return cached.rows
    return null
  }

  private async enrich(key: string, accountId: number, myHeroId: number, view: LiveMatchView): Promise<void> {
    try {
      const [hints, formResult] = await Promise.all([
        view.hints.length ? Promise.resolve(view.hints) : this.loadHints(view),
        this.loadForm(accountId, myHeroId).catch(() => null)
      ])
      const cur = this.state.match
      if (!cur || cur.matchId !== view.matchId || cur.myHeroId !== myHeroId) return
      this.state = {
        ...this.state,
        match: {
          ...cur,
          hints,
          hintsLoading: false,
          form: formResult?.form ?? cur.form,
          rankBadge: formResult ? formResult.rankBadge : cur.rankBadge,
          rankLabel: formResult ? formResult.rankLabel : cur.rankLabel
        }
      }
      void key
      this.publish()
    } catch (err) {
      console.warn('[live] hint enrichment failed:', err)
      const cur = this.state.match
      if (cur && cur.matchId === view.matchId) {
        this.state = { ...this.state, match: { ...cur, hintsLoading: false } }
        this.publish()
      }
    }
  }

  private async loadHints(view: LiveMatchView): Promise<CounterHintView[]> {
    const matrix = await getCounterMatrix(view.mode).catch(() => null)
    const enemies = view.enemies
    const raw: RawHintInput[] = await Promise.all(
      enemies.map(async (enemy) => {
        const cell = matrix?.get(`${enemy.heroId}:${view.myHeroId}`)
        let items: HintItemView[] = []
        try {
          const got = await getCounterItems(view.myHeroId, enemy.heroId, view.mode)
          items = got.map((i) => ({ id: i.id, name: i.name, image: i.image, winRate: i.winRate, matches: i.matches }))
        } catch {
          items = []
        }
        return {
          enemyHeroId: enemy.heroId,
          enemyName: enemy.heroName,
          enemyImage: enemy.heroImage,
          enemyWins: cell ? cell.wins : null,
          enemyMatches: cell?.matches ?? 0,
          items
        }
      })
    )
    return rankHints(raw, 6)
  }

  private async loadForm(accountId: number, heroId: number): Promise<FormResult | null> {
    const key = `${accountId}:${heroId}`
    const cached = this.formCache.get(key)
    if (cached && cached.exp > Date.now()) return cached.data

    interface RawHeroStatRow {
      hero_id: number
      matches_played?: number
      wins?: number
    }
    interface RawHistoryRow {
      hero_id: number
      player_match_outcome?: number | null
      start_time?: number
    }

    const [heroRows, history, rankRaw, heroMap] = await Promise.all([
      apiGet<RawHeroStatRow[]>('/v1/players/hero-stats', { account_ids: accountId }, { ttlMs: FORM_TTL, disk: true }),
      apiGet<RawHistoryRow[]>(`/v1/players/${accountId}/match-history`, undefined, {
        ttlMs: FORM_TTL,
        disk: true,
        timeoutMs: 18_000
      }).catch(() => [] as RawHistoryRow[]),
      apiGet<{ badge?: number }>(`/v1/players/${accountId}/rank`, undefined, { ttlMs: FORM_TTL, disk: true }).catch(() => null),
      getHeroMap().catch(() => new Map())
    ])

    const hero = heroMap.get(heroId)
    const row = heroRows.find((r) => r.hero_id === heroId)
    const matches = Number(row?.matches_played ?? 0)
    const wins = Number(row?.wins ?? 0)
    const recent = recentForm(
      history
        .filter((h) => h.hero_id === heroId)
        .sort((a, b) => Number(b.start_time ?? 0) - Number(a.start_time ?? 0)),
      8
    )
    const rank = decodeRank(rankRaw?.badge ?? 0)
    const data: FormResult = {
      form: {
        heroId,
        heroName: hero?.name ?? `Hero ${heroId}`,
        heroImage: hero?.image ?? '',
        matches,
        wins,
        winRate: matches > 0 ? (wins / matches) * 100 : 0,
        recent
      },
      rankBadge: rank.badge || null,
      rankLabel: rank.badge ? rank.label : null
    }
    this.formCache.set(key, { exp: Date.now() + FORM_TTL, data })
    return data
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
    await this.refreshNow('demo-stop')
  }

  isDemo(): boolean {
    return this.demo
  }

  private async buildDemo(tracked: LiveState['tracked'], polledAt: number): Promise<void> {
    const heroes = await getHeroes().catch(() => [])
    if (!heroes.length) {
      this.state = { ...this.emptyState('standby'), tracked, polledAt, error: 'Demo mode needs the hero list (offline?)', demo: true }
      return
    }
    const myHero = heroes.find((h) => /haze/i.test(h.name)) ?? heroes[0]
    const others = heroes.filter((h) => h.id !== myHero.id)
    const enemyNames = ['Bebop', 'Seven', 'Abrams', 'Wraith', 'Kelvin', 'Shiv', 'Lash', 'Infernus']
    const enemyHeroes = enemyNames
      .map((n) => others.find((h) => h.name.toLowerCase() === n.toLowerCase()))
      .filter((h): h is (typeof heroes)[number] => Boolean(h))
    const enemyIds = new Set(enemyHeroes.map((h) => h.id))
    const pool = others.filter((h) => !enemyIds.has(h.id))
    const allies = [myHero, ...pool.slice(0, 5)]
    const enemies = (enemyHeroes.length ? enemyHeroes : others.slice(0, 6)).slice(0, 6)

    const now = Math.floor(Date.now() / 1000)
    const mySouls = 154_400
    const enemySouls = 133_300
    const mode: ModeKey = 'ranked'
    const view: LiveMatchView = {
      matchId: 159342637,
      startTime: now - 764,
      snapshotAt: now,
      elapsedS: 764,
      modeLabel: 'Ranked',
      mode,
      region: 'Europe',
      myAccountId: 0,
      myHeroId: myHero.id,
      myHeroName: myHero.name,
      myHeroImage: myHero.image,
      myTeam: 0,
      allies: allies.map((h, i) => ({
        accountId: 900000 + i,
        heroId: h.id,
        heroName: h.name,
        heroImage: h.image,
        isMe: i === 0,
        abandoned: false
      })),
      enemies: enemies.map((h, i) => ({
        accountId: 910000 + i,
        heroId: h.id,
        heroName: h.name,
        heroImage: h.image,
        isMe: false,
        abandoned: false
      })),
      myTeamSouls: mySouls,
      enemyTeamSouls: enemySouls,
      lead: mySouls - enemySouls,
      brawl: null,
      spectators: 4,
      hints: [],
      hintsLoading: true,
      form: {
        heroId: myHero.id,
        heroName: myHero.name,
        heroImage: myHero.image,
        matches: 21,
        wins: 12,
        winRate: (12 / 21) * 100,
        recent: ['W', 'L', 'W', 'W', 'L', 'W', 'W', 'L']
      },
      rankBadge: 83,
      rankLabel: decodeRank(83).label
    }
    this.state = {
      phase: 'inMatch',
      match: view,
      tracked: tracked ?? { accountId: 0, name: 'Demo player', avatar: null },
      fetchedAt: Date.now(),
      polledAt,
      error: null,
      demo: true,
      lastEndedAt: null,
      gameLog: this.gameLog
    }
    const hints = await this.loadHints(view).catch(() => [])
    const cur = this.state.match
    if (cur && this.demo) {
      this.state = { ...this.state, match: { ...cur, hints, hintsLoading: false } }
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
