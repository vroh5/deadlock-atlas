import { useCallback, useEffect, useRef, useState } from 'react'
import {
  DEMO_HEROES,
  liveCounterEnemies,
  resolveCounterHero,
  type CounterItemsData
} from '@/shared/counterItems'
import {
  fetchActiveMatches,
  getHeroesMap,
  resolveSteamInputToAccountId,
  type ActiveMatch,
  type HeroAsset,
  type ModeKey,
  type PlayerSearchHit
} from './deadlockApi'

export type LiveTrackerPhase = 'idle' | 'connecting' | 'searching' | 'inMatch' | 'demo' | 'error'

export interface LiveEnemyView {
  accountId: number
  heroId: number
  heroName: string
  abandoned: boolean
}

/** Normalised live match data used by the website's Live tab. */
export interface LiveMatchView {
  matchId: number
  startTime: number
  snapshotAt: number
  elapsedS: number
  mode: ModeKey
  modeLabel: string
  region: string
  myHeroId: number
  myHeroName: string
  myTeam: 0 | 1
  enemies: LiveEnemyView[]
}

export interface SavedLiveAccount {
  accountId: number
  label: string
}

export interface LiveTrackerController {
  phase: LiveTrackerPhase
  account: SavedLiveAccount | null
  match: LiveMatchView | null
  error: string | null
  lastCheckedAt: number | null
  resolving: boolean
  candidates: PlayerSearchHit[] | null
  /** Resolve a Steam name, account ID, SteamID64, or profile URL and start tracking. */
  track: (input: string) => Promise<void>
  /** Start tracking a known account (for example a chosen search candidate). */
  trackAccount: (accountId: number, label?: string) => void
  /** Run the built-in sample match instead of calling the live feed. */
  startDemo: () => void
  /** Stop tracking and return to the setup screen. */
  stop: () => void
  /** Check the live feed immediately (or reset the demo clock). */
  refresh: () => void
}

export const LIVE_POLL_MS = 15_000
export const LIVE_ACCOUNT_STORAGE_KEY = 'deadlock-atlas.live-account.v1'
export const DEMO_ELAPSED_S = 26 * 60

const DEMO_ENEMY_NAMES = ['Bebop', 'Seven', 'Abrams', 'Wraith', 'Kelvin', 'Shiv'] as const

const REGION_LABELS: Record<string, string> = {
  row: 'Rest of World',
  europe: 'Europe',
  se_asia: 'SE Asia',
  s_america: 'South America',
  russia: 'Russia',
  oceania: 'Oceania'
}

function teamOfPlayer(player: { team?: number | null; team_parsed?: string | null }): 0 | 1 | null {
  if (player.team === 0 || player.team === 1) return player.team
  if (player.team_parsed === 'Team0') return 0
  if (player.team_parsed === 'Team1') return 1
  return null
}

export function liveModeFromMatch(match: ActiveMatch): ModeKey {
  const game = (match.game_mode_parsed ?? '').toLowerCase()
  if (game.includes('brawl')) return 'brawl'
  const mode = (match.match_mode_parsed ?? '').toLowerCase()
  if (mode.includes('unranked')) return 'unranked'
  if (mode.includes('ranked')) return 'ranked'
  return 'unranked'
}

export function liveModeLabel(match: ActiveMatch): string {
  const mode = liveModeFromMatch(match)
  if (mode === 'brawl') return 'Street Brawl'
  const raw = match.match_mode_parsed
  if (!raw) return 'Unranked'
  const label = raw.replace(/([a-z])([A-Z])/g, '$1 $2')
  if (mode === 'ranked' && label.toLowerCase() === 'ranked') return 'Ranked'
  return label
}

export function liveRegionLabel(match: ActiveMatch): string {
  const raw = (match.region_mode_parsed ?? '').toLowerCase()
  if (!raw) return ''
  return REGION_LABELS[raw] ?? raw.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

/**
 * Find the tracked player's active match, determine their team, and return the
 * opposing heroes using the canonical names from counter-items.json.
 */
export function deriveLiveMatch(
  match: ActiveMatch,
  trackedAccountId: number,
  heroes: ReadonlyMap<number, HeroAsset>,
  data: CounterItemsData,
  nowSec = Math.floor(Date.now() / 1000)
): LiveMatchView | null {
  const players = Array.isArray(match.players) ? match.players : []
  const me = players.find((p) => p.account_id === trackedAccountId)
  if (!me) return null

  const myTeam = teamOfPlayer(me) ?? 0
  const enemyTeam: 0 | 1 = myTeam === 0 ? 1 : 0
  const heroNameOf = (heroId: number | null | undefined): string => {
    if (heroId === null || heroId === undefined) return ''
    const name = heroes.get(heroId)?.name
    return name ? (resolveCounterHero(name, data) ?? name) : ''
  }

  const enemies: LiveEnemyView[] = players
    .filter((p) => teamOfPlayer(p) === enemyTeam)
    .sort((a, b) => a.account_id - b.account_id)
    .flatMap((p) => {
      const heroName = resolveCounterHero(heroNameOf(p.hero_id), data)
      if (!heroName) return []
      return [
        {
          accountId: p.account_id,
          heroId: p.hero_id ?? 0,
          heroName,
          abandoned: Boolean(p.abandoned)
        }
      ]
    })

  const myHeroName = heroNameOf(me.hero_id)
  return {
    matchId: match.match_id,
    startTime: match.start_time,
    snapshotAt: nowSec,
    elapsedS: Math.max(0, nowSec - match.start_time),
    mode: liveModeFromMatch(match),
    modeLabel: liveModeLabel(match),
    region: liveRegionLabel(match),
    myHeroId: me.hero_id ?? 0,
    myHeroName,
    myTeam,
    enemies
  }
}

/** A self-contained demo match so the Live tab can be tried without waiting in queue. */
export function buildDemoMatch(
  data: CounterItemsData,
  nowSec = Math.floor(Date.now() / 1000)
): LiveMatchView {
  const enemies: LiveEnemyView[] = []
  for (const rawName of DEMO_ENEMY_NAMES) {
    const heroName = resolveCounterHero(rawName, data)
    if (!heroName || enemies.some((enemy) => enemy.heroName === heroName)) continue
    enemies.push({
      accountId: 910000 + enemies.length,
      heroId: 0,
      heroName,
      abandoned: false
    })
  }
  const myHeroName = resolveCounterHero(DEMO_HEROES[0], data) ?? DEMO_HEROES[0] ?? 'Haze'
  return {
    matchId: 0,
    startTime: nowSec - DEMO_ELAPSED_S,
    snapshotAt: nowSec,
    elapsedS: DEMO_ELAPSED_S,
    mode: 'ranked',
    modeLabel: 'Ranked',
    region: 'Europe',
    myHeroId: 0,
    myHeroName,
    myTeam: 0,
    enemies
  }
}

/** Canonical opponent names for a derived match, ready for rankTeamCounters. */
export function trackerEnemyNames(
  match: LiveMatchView | null,
  data: CounterItemsData
): string[] {
  return liveCounterEnemies(match?.enemies, data)
}

function persistAccount(account: SavedLiveAccount | null): void {
  if (typeof window === 'undefined') return
  try {
    if (account) window.localStorage.setItem(LIVE_ACCOUNT_STORAGE_KEY, JSON.stringify(account))
    else window.localStorage.removeItem(LIVE_ACCOUNT_STORAGE_KEY)
  } catch {
    // Private mode or storage disabled: tracking still works for this visit.
  }
}

function loadSavedAccount(): SavedLiveAccount | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(LIVE_ACCOUNT_STORAGE_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    const record = parsed as Record<string, unknown>
    const accountId = Number(record.accountId)
    if (!Number.isFinite(accountId) || accountId <= 0) return null
    const label =
      typeof record.label === 'string' && record.label.trim()
        ? record.label.trim()
        : `Account ${Math.trunc(accountId)}`
    return { accountId: Math.trunc(accountId), label }
  } catch {
    return null
  }
}

function labelForInput(input: string, accountId: number): string {
  const trimmed = input.trim()
  if (!trimmed || /^\d+$/.test(trimmed) || /steamcommunity\.com/i.test(trimmed)) {
    return `Account ${accountId}`
  }
  return trimmed
}

function trackerErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  return 'Could not reach the live match feed. Check your connection and try again.'
}

/**
 * Polls deadlock-api.com for the tracked player's active match while the
 * interactive panel is mounted. State survives tab switches because the hook
 * lives in CounterOverlay, above the tab panels.
 */
export function useLiveTracker(data: CounterItemsData): LiveTrackerController {
  const dataRef = useRef(data)
  dataRef.current = data

  const [account, setAccount] = useState<SavedLiveAccount | null>(() => loadSavedAccount())
  const [phase, setPhase] = useState<LiveTrackerPhase>(() =>
    loadSavedAccount() ? 'connecting' : 'idle'
  )
  const [match, setMatch] = useState<LiveMatchView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null)
  const [resolving, setResolving] = useState(false)
  const [candidates, setCandidates] = useState<PlayerSearchHit[] | null>(null)
  const [demo, setDemo] = useState(false)
  const [refreshToken, setRefreshToken] = useState(0)
  const requestRef = useRef(0)
  const accountId = account?.accountId ?? null

  useEffect(() => {
    if (demo || accountId === null) return
    let cancelled = false
    const seq = ++requestRef.current

    const run = async (): Promise<void> => {
      try {
        const [matches, heroes] = await Promise.all([fetchActiveMatches(accountId), getHeroesMap()])
        if (cancelled || requestRef.current !== seq) return
        const nowSec = Math.floor(Date.now() / 1000)
        let view: LiveMatchView | null = null
        for (const active of matches) {
          view = deriveLiveMatch(active, accountId, heroes, dataRef.current, nowSec)
          if (view) break
        }
        setMatch(view)
        setPhase(view ? 'inMatch' : 'searching')
        setError(null)
      } catch (err) {
        if (cancelled || requestRef.current !== seq) return
        setError(trackerErrorMessage(err))
        setPhase((prev) => (prev === 'inMatch' ? 'inMatch' : 'error'))
      } finally {
        if (!cancelled && requestRef.current === seq) setLastCheckedAt(Date.now())
      }
    }

    void run()
    const timer = window.setInterval(() => void run(), LIVE_POLL_MS)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [accountId, demo, refreshToken])

  const trackAccount = useCallback((accountIdInput: number, label?: string): void => {
    const safeId = Math.trunc(Number(accountIdInput))
    if (!Number.isFinite(safeId) || safeId <= 0) return
    const next: SavedLiveAccount = {
      accountId: safeId,
      label: label?.trim() || `Account ${safeId}`
    }
    requestRef.current += 1
    persistAccount(next)
    setCandidates(null)
    setError(null)
    setDemo(false)
    setMatch(null)
    setLastCheckedAt(null)
    setAccount(next)
    setPhase('connecting')
    setRefreshToken((value) => value + 1)
  }, [])

  const track = useCallback(async (input: string): Promise<void> => {
    const query = input.trim()
    if (!query) return
    const seq = ++requestRef.current
    setResolving(true)
    setCandidates(null)
    setError(null)
    try {
      const result = await resolveSteamInputToAccountId(query)
      if (requestRef.current !== seq) return
      if (result.kind === 'multiple') {
        setCandidates(result.hits)
        return
      }
      const next: SavedLiveAccount = {
        accountId: result.accountId,
        label: labelForInput(query, result.accountId)
      }
      persistAccount(next)
      setDemo(false)
      setMatch(null)
      setLastCheckedAt(null)
      setAccount(next)
      setPhase('connecting')
      setRefreshToken((value) => value + 1)
    } catch (err) {
      if (requestRef.current !== seq) return
      setError(trackerErrorMessage(err))
    } finally {
      if (requestRef.current === seq) setResolving(false)
    }
  }, [])

  const startDemo = useCallback((): void => {
    requestRef.current += 1
    setCandidates(null)
    setResolving(false)
    setError(null)
    setLastCheckedAt(Date.now())
    setMatch(buildDemoMatch(dataRef.current, Math.floor(Date.now() / 1000)))
    setDemo(true)
    setPhase('demo')
  }, [])

  const stop = useCallback((): void => {
    requestRef.current += 1
    persistAccount(null)
    setAccount(null)
    setDemo(false)
    setMatch(null)
    setError(null)
    setCandidates(null)
    setResolving(false)
    setLastCheckedAt(null)
    setPhase('idle')
  }, [])

  const refresh = useCallback((): void => {
    setError(null)
    if (demo) {
      setMatch(buildDemoMatch(dataRef.current, Math.floor(Date.now() / 1000)))
      setLastCheckedAt(Date.now())
      return
    }
    setRefreshToken((value) => value + 1)
  }, [demo])

  return {
    phase,
    account,
    match,
    error,
    lastCheckedAt,
    resolving,
    candidates,
    track,
    trackAccount,
    startDemo,
    stop,
    refresh
  }
}
