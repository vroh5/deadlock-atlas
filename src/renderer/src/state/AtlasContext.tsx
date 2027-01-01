import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'
import type {
  Bootstrap,
  LiveState,
  ModeKey,
  OverlayConfig,
  Settings,
  SettingsPatch
} from '@shared/types'
import { DEFAULT_SETTINGS } from '@shared/types'
import { invoke, on } from '@/lib/bridge'

const MODE_STORAGE_KEY = 'atlas.mode'

function readStoredMode(): ModeKey | null {
  try {
    const raw = window.localStorage.getItem(MODE_STORAGE_KEY)
    if (raw === 'ranked' || raw === 'unranked' || raw === 'brawl') return raw
  } catch {
    /* storage may be unavailable */
  }
  return null
}

export interface SettingsUpdateResult {
  settings: Settings
  hotkeyErrors: string[]
}

export interface AccountSetResult {
  ok: boolean
  settings?: Settings
  error?: string
}

interface AtlasContextValue {
  ready: boolean
  bootError: string | null
  version: string
  packaged: boolean
  settings: Settings
  live: LiveState
  hotkeyErrors: string[]
  overlayConfig: OverlayConfig | null
  mode: ModeKey
  setMode: (mode: ModeKey) => void
  updateSettings: (patch: SettingsPatch) => Promise<SettingsUpdateResult | null>
  setTheme: (theme: Settings['theme'], origin?: { x: number; y: number }) => Promise<SettingsUpdateResult | null>
  setAccount: (accountId: number) => Promise<AccountSetResult>
  clearAccount: () => Promise<void>
  refreshLive: () => Promise<LiveState>
}

const AtlasContext = createContext<AtlasContextValue | null>(null)

export function AtlasProvider({ children }: { children: ReactNode }): ReactNode {
  const [boot, setBoot] = useState<Bootstrap | null>(null)
  const [bootError, setBootError] = useState<string | null>(null)
  const [settings, setSettings] = useState<Settings>(() => structuredClone(DEFAULT_SETTINGS))
  const [live, setLive] = useState<LiveState>(() => ({
    phase: 'standby',
    match: null,
    matchClock: null,
    tracked: null,
    fetchedAt: null,
    polledAt: 0,
    error: null,
    demo: false,
    lastEndedAt: null,
    gameLog: 'missing',
    counterAssets: {},
    heroImages: {},
    overlayEnemies: []
  }))
  const [hotkeyErrors, setHotkeyErrors] = useState<string[]>([])
  const [packaged, setPackaged] = useState(false)
  const [overlayConfig, setOverlayConfig] = useState<OverlayConfig | null>(null)
  const [mode, setModeState] = useState<ModeKey>(() => readStoredMode() ?? 'ranked')
  const appliedDefaultMode = useRef<ModeKey | null>(null)
  const bootedRef = useRef(false)

  useEffect(() => {
    if (bootedRef.current) return
    bootedRef.current = true
    let cancelled = false
    invoke<Bootstrap>('app:bootstrap')
      .then((b) => {
        if (cancelled) return
        setBoot(b)
        setSettings(b.settings)
        setLive(b.live)
        setHotkeyErrors(b.hotkeyErrors)
        setPackaged(Boolean(b.packaged))
        // First launch: open in the default game mode chosen in Settings.
        if (readStoredMode() === null) setModeState(b.settings.defaultMode)
      })
      .catch((err) => {
        if (!cancelled) setBootError(err instanceof Error ? err.message : String(err))
      })
    invoke<OverlayConfig>('overlay:getConfig')
      .then((cfg) => {
        if (!cancelled) setOverlayConfig(cfg)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
      bootedRef.current = false
    }
  }, [])

  useEffect(() => {
    const offSettings = on<Settings>('settings:changed', (next) => {
      if (next) setSettings(next)
    })
    const offLive = on<LiveState>('live:state', (next) => {
      if (next) setLive(next)
    })
    const offOverlay = on<OverlayConfig>('overlay:config', (next) => {
      if (next) setOverlayConfig(next)
    })
    return () => {
      offSettings()
      offLive()
      offOverlay()
    }
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme === 'light' ? 'light' : 'dark'
  }, [settings.theme])

  useEffect(() => {
    document.documentElement.dataset.reduceMotion = settings.reduceMotion ? 'true' : 'false'
  }, [settings.reduceMotion])

  // Changing the default game mode in Settings applies to the current session too.
  useEffect(() => {
    if (!boot) return
    if (appliedDefaultMode.current === null) {
      appliedDefaultMode.current = settings.defaultMode
      return
    }
    if (appliedDefaultMode.current !== settings.defaultMode) {
      appliedDefaultMode.current = settings.defaultMode
      setModeState(settings.defaultMode)
      try {
        window.localStorage.setItem(MODE_STORAGE_KEY, settings.defaultMode)
      } catch {
        /* ignore */
      }
    }
  }, [boot, settings.defaultMode])

  const setMode = useCallback((next: ModeKey) => {
    setModeState(next)
    try {
      window.localStorage.setItem(MODE_STORAGE_KEY, next)
    } catch {
      /* ignore */
    }
  }, [])

  const updateSettings = useCallback(async (patch: SettingsPatch): Promise<SettingsUpdateResult | null> => {
    try {
      const res = await invoke<SettingsUpdateResult>('settings:update', patch)
      if (res?.settings) setSettings(res.settings)
      if (res?.hotkeyErrors) setHotkeyErrors(res.hotkeyErrors)
      return res
    } catch (err) {
      console.error('settings:update failed', err)
      return null
    }
  }, [])

  const settingsRef = useRef(settings)
  settingsRef.current = settings

  /**
   * Switch theme with an expanding circular reveal (View Transitions API).
   * Falls back to an instant swap when the API or motion is unavailable.
   */
  const setTheme = useCallback(
    async (next: Settings['theme'], origin?: { x: number; y: number }): Promise<SettingsUpdateResult | null> => {
      const previous = settingsRef.current.theme
      if (next === previous) return null
      const root = document.documentElement

      const commit = async (): Promise<SettingsUpdateResult | null> => {
        root.dataset.theme = next
        const res = await updateSettings({ theme: next })
        if (!res) {
          root.dataset.theme = previous
          return null
        }
        settingsRef.current = { ...settingsRef.current, theme: next }
        return res
      }

      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
      const doc = document as Document & {
        startViewTransition?: (callback: () => void | Promise<void>) => {
          finished: Promise<void>
          updateCallbackDone: Promise<void>
        }
      }
      if (reduced || typeof doc.startViewTransition !== 'function') return commit()

      const x = Math.round(origin?.x ?? window.innerWidth - 108)
      const y = Math.round(origin?.y ?? 32)
      const radius = Math.ceil(
        Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
      )
      root.style.setProperty('--theme-x', `${x}px`)
      root.style.setProperty('--theme-y', `${y}px`)
      root.style.setProperty('--theme-r', `${radius}px`)
      root.dataset.themeTransition = 'active'

      let result: SettingsUpdateResult | null = null
      try {
        const transition = doc.startViewTransition(async () => {
          result = await commit()
          // Make sure the new theme has painted before the reveal snapshot is taken.
          await new Promise<void>((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          })
        })
        void transition.finished.finally(() => {
          delete root.dataset.themeTransition
        })
        await transition.updateCallbackDone.catch(() => undefined)
      } catch {
        delete root.dataset.themeTransition
        if (root.dataset.theme !== next) {
          root.dataset.theme = next
          return updateSettings({ theme: next })
        }
      }
      delete root.dataset.themeTransition
      return result
    },
    [updateSettings]
  )

  const setAccount = useCallback(async (accountId: number): Promise<AccountSetResult> => {
    try {
      const res = await invoke<AccountSetResult>('account:set', { accountId })
      if (res?.ok && res.settings) setSettings(res.settings)
      return res
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  }, [])

  const clearAccount = useCallback(async () => {
    try {
      const res = await invoke<{ ok: boolean; settings?: Settings }>('account:clear')
      if (res?.settings) setSettings(res.settings)
    } catch (err) {
      console.error('account:clear failed', err)
    }
  }, [])

  const refreshLive = useCallback(async (): Promise<LiveState> => {
    try {
      const next = await invoke<LiveState>('live:refresh')
      if (next) setLive(next)
      return next
    } catch {
      return live
    }
  }, [live])

  const value = useMemo<AtlasContextValue>(
    () => ({
      ready: Boolean(boot),
      bootError,
      version: boot?.version ?? '1.0.0',
      packaged,
      settings,
      live,
      hotkeyErrors,
      overlayConfig,
      mode,
      setMode,
      updateSettings,
      setTheme,
      setAccount,
      clearAccount,
      refreshLive
    }),
    [
      boot,
      bootError,
      packaged,
      settings,
      live,
      hotkeyErrors,
      overlayConfig,
      mode,
      setMode,
      updateSettings,
      setTheme,
      setAccount,
      clearAccount,
      refreshLive
    ]
  )

  return <AtlasContext.Provider value={value}>{children}</AtlasContext.Provider>
}

export function useAtlas(): AtlasContextValue {
  const ctx = useContext(AtlasContext)
  if (!ctx) throw new Error('useAtlas must be used inside AtlasProvider')
  return ctx
}
