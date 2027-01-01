import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  AlertTriangle,
  BellRing,
  Check,
  ChevronRight,
  Database,
  Download,
  ExternalLink,
  Eye,
  FileJson,
  FolderOpen,
  Gauge,
  Info,
  Keyboard,
  Layers,
  Loader2,
  Minimize2,
  Moon,
  Move,
  Palette,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Sun,
  Trash2,
  Unlink,
  UserRound
} from 'lucide-react'
import { clamp, formatDateTime, initials, timeAgo } from '@shared/format'
import {
  COUNTER_ITEMS,
  MAX_ENEMY_PICKS,
  normalizeCounterData,
  normalizeEnemySelection,
  searchCounterHeroes,
  type CounterItemsData
} from '@shared/counterItems'
import {
  APP_ZOOM_DEFAULT,
  APP_ZOOM_MAX,
  APP_ZOOM_MIN,
  MODE_LABELS,
  OVERLAY_MAX_OPACITY,
  OVERLAY_MIN_OPACITY,
  OVERLAY_OVERSCALE_DEFAULT,
  OVERLAY_OVERSCALE_MAX,
  OVERLAY_OVERSCALE_MIN,
  OVERLAY_SCALE_MAX,
  OVERLAY_SCALE_MIN,
  OVERLAY_TEXT_MAX,
  OVERLAY_TEXT_MIN,
  type ApiResult,
  type CacheInfo,
  type ConnectionStatus,
  type MemoryInfo,
  type ModeKey,
  type Settings,
  type SettingsPatch,
  type UpdateInfo
} from '@shared/types'
import { invoke, on, openExternal } from '@/lib/bridge'
import { requestDemoOverlay, resetOverlayPosition, stopDemoOverlay, toggleOverlay } from '@/lib/data'
import { navigate } from '@/lib/router'
import { useAtlas } from '@/state/AtlasContext'
import { cn, errorMessage } from '@/lib/utils'
import { FieldPage } from '@/components/field'
import { Switch } from '@/components/ui/Switch'
import { LogoMark } from '@/components/Logo'
import { useToast } from '@/components/ui/Toast'

/* ------------------------------------------------------------------ helpers */

type CategoryId = 'overlay' | 'connection' | 'performance' | 'general' | 'appearance' | 'data' | 'about'

interface CategoryDef {
  id: CategoryId
  label: string
  icon: ReactNode
  /** Words used by the settings search. */
  keywords: string
}

const CATEGORIES: CategoryDef[] = [
  {
    id: 'overlay',
    label: 'Overlay',
    icon: <Layers className="size-4" aria-hidden />,
    keywords:
      'overlay on off enable disable hotkey shortcut position move reset size scale text opacity auto-show automatic pause live tracking test preview fallback enemy picks'
  },
  {
    id: 'connection',
    label: 'Game connection',
    icon: <Radio className="size-4" aria-hidden />,
    keywords:
      'steam profile link unlink account log file path console.log condebug check connection status live feed standby bridge pause tracking'
  },
  {
    id: 'performance',
    label: 'Performance',
    icon: <Gauge className="size-4" aria-hidden />,
    keywords: 'close main window during matches reduce animations motion memory use ram cache polling interval cpu'
  },
  {
    id: 'general',
    label: 'General',
    icon: <SlidersHorizontal className="size-4" aria-hidden />,
    keywords: 'launch with windows startup start minimised minimized close tray notifications alerts'
  },
  {
    id: 'appearance',
    label: 'Appearance',
    icon: <Palette className="size-4" aria-hidden />,
    keywords: 'theme dark light midnight daybreak text size zoom scale interface'
  },
  {
    id: 'data',
    label: 'Data',
    icon: <Database className="size-4" aria-hidden />,
    keywords: 'default game mode cache size clear cache counter data file json reset'
  },
  {
    id: 'about',
    label: 'About',
    icon: <Info className="size-4" aria-hidden />,
    keywords: 'about version updates export logs privacy valve affiliated setup tour'
  }
]

const HOTKEY_PRESETS = [
  { label: 'Ctrl+Shift+O', toggle: 'CommandOrControl+Shift+O' },
  { label: 'Alt+O', toggle: 'Alt+O' },
  { label: 'Ctrl+F9', toggle: 'CommandOrControl+F9' }
]

const KEY_RE = /^(F([1-9]|1[0-9]|2[0-4])|[A-Za-z0-9]|Space|Tab|Delete|Insert|Home|End|PageUp|PageDown|Up|Down|Left|Right|PrintScreen)$/

function validateAccel(raw: string, allowSingleKey = false): string | null {
  const value = raw.trim()
  if (!value) return 'Enter a shortcut, e.g. CommandOrControl+Shift+O'
  const parts = value.split('+').map((p) => p.trim()).filter(Boolean)
  if (parts.length < 1) return 'Enter a key, e.g. F8'
  if (!allowSingleKey && parts.length < 2) return 'Include at least one modifier plus a key, e.g. CommandOrControl+Shift+O'
  const key = parts[parts.length - 1]
  const mods = parts.slice(0, -1).map((m) => m.toLowerCase())
  const validMods = new Set(['commandorcontrol', 'command', 'cmd', 'control', 'ctrl', 'alt', 'option', 'shift', 'super', 'meta'])
  if (!mods.every((m) => validMods.has(m))) return `Unknown modifier "${parts.find((p) => !validMods.has(p.toLowerCase()))}"`
  if (!KEY_RE.test(key)) return `Unsupported key "${key}". Use A to Z, 0 to 9, F1 to F24 or names like Space, Tab, Delete`
  return null
}

function prettyHotkey(accel: string): string {
  return accel.replace(/CommandOrControl/gi, 'Ctrl').replace(/\+/g, ' ')
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

type SaveState = { kind: 'idle' | 'saving' | 'saved' | 'error'; message?: string }

type ConfirmKind = 'unlink' | 'resetPosition' | 'clearCache' | 'resetAll'

/** Local slider value that saves itself to the main process after a short pause. */
function useDraftNumber(serverValue: number, commit: (value: number) => void, delayMs = 320): [number, (v: number) => void] {
  const [value, setValue] = useState(serverValue)
  const commitRef = useRef(commit)
  commitRef.current = commit
  useEffect(() => {
    setValue(serverValue)
  }, [serverValue])
  useEffect(() => {
    if (Math.abs(value - serverValue) < 1e-6) return
    const t = window.setTimeout(() => commitRef.current(value), delayMs)
    return () => window.clearTimeout(t)
  }, [value, serverValue, delayMs])
  return [value, setValue]
}

/* -------------------------------------------------------------------- pieces */

function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }): ReactNode {
  return (
    <section className="f-panel overflow-hidden">
      <header className="border-b border-[var(--f-line)] px-4 py-3 sm:px-5">
        <h3 className="f-display text-[15px] leading-tight font-bold tracking-tight text-[var(--f-ink)]">{title}</h3>
        {hint && <p className="mt-1 max-w-[76ch] text-[12px] leading-relaxed text-[var(--f-dim)]">{hint}</p>}
      </header>
      <div className="divide-y divide-[var(--f-line)]">{children}</div>
    </section>
  )
}

function Row({
  title,
  hint,
  children,
  htmlFor
}: {
  title: string
  hint: string
  children: ReactNode
  htmlFor?: string
}): ReactNode {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5 px-4 py-3.5 sm:px-5">
      <div className="min-w-0 flex-1 basis-[240px]">
        {htmlFor ? (
          <label htmlFor={htmlFor} className="text-[13px] font-medium text-[var(--f-ink)]">
            {title}
          </label>
        ) : (
          <p className="text-[13px] font-medium text-[var(--f-ink)]">{title}</p>
        )}
        <p className="mt-0.5 max-w-[70ch] text-[12px] leading-relaxed text-[var(--f-dim)]">{hint}</p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div>
    </div>
  )
}

function Block({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }): ReactNode {
  return (
    <div className="px-4 py-3.5 sm:px-5">
      {title && <p className="text-[13px] font-medium text-[var(--f-ink)]">{title}</p>}
      {hint && <p className={cn('max-w-[74ch] text-[12px] leading-relaxed text-[var(--f-dim)]', title && 'mt-0.5')}>{hint}</p>}
      <div className={cn(title || hint ? 'mt-2.5' : undefined)}>{children}</div>
    </div>
  )
}

function RangeRow({
  id,
  title,
  hint,
  value,
  display,
  min,
  max,
  step,
  minLabel,
  maxLabel,
  onChange,
  onReset,
  resetDisabled
}: {
  id: string
  title: string
  hint: string
  value: number
  display: string
  min: number
  max: number
  step: number
  minLabel: string
  maxLabel: string
  onChange: (value: number) => void
  onReset?: () => void
  resetDisabled?: boolean
}): ReactNode {
  const fill = ((value - min) / (max - min)) * 100
  return (
    <div className="px-4 py-3.5 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="text-[13px] font-medium text-[var(--f-ink)]">
          {title}
        </label>
        <div className="flex items-center gap-2">
          <span className="f-num rounded-md border border-[var(--f-line)] bg-[var(--f-ground)] px-2 py-0.5 text-[12px] font-semibold text-[var(--f-amber)]">
            {display}
          </span>
          {onReset && (
            <button type="button" onClick={onReset} disabled={resetDisabled} className="f-btn f-btn--quiet !h-8 !px-2.5 text-[12px]">
              Reset
            </button>
          )}
        </div>
      </div>
      <p className="mt-0.5 max-w-[74ch] text-[12px] leading-relaxed text-[var(--f-dim)]">{hint}</p>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="atlas-range mt-3 w-full"
        style={{ ['--fill' as string]: `${clamp(fill, 0, 100)}%` }}
      />
      <div className="f-num mt-1.5 flex justify-between text-[11px] text-[var(--f-mute)]">
        <span>{minLabel}</span>
        <span>{maxLabel}</span>
      </div>
    </div>
  )
}

function Tag({ tone, children }: { tone: 'win' | 'amber' | 'loss' | 'neutral'; children: ReactNode }): ReactNode {
  const cls =
    tone === 'win'
      ? 'border-[var(--f-win)]/40 bg-[var(--f-win)]/10 text-[var(--f-win)]'
      : tone === 'amber'
        ? 'border-[var(--f-amber)]/40 bg-[var(--f-amber)]/10 text-[var(--f-amber)]'
        : tone === 'loss'
          ? 'border-[var(--f-loss)]/40 bg-[var(--f-loss)]/10 text-[var(--f-loss)]'
          : 'border-[var(--f-line)] text-[var(--f-dim)]'
  return (
    <span className={cn('f-num inline-flex h-6 shrink-0 items-center gap-1.5 rounded-md border px-2 text-[11px] font-semibold', cls)}>
      {children}
    </span>
  )
}

function ConfirmDialog({
  title,
  message,
  confirmLabel,
  destructive = true,
  busy,
  onConfirm,
  onCancel
}: {
  title: string
  message: string
  confirmLabel: string
  destructive?: boolean
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}): ReactNode {
  const confirmRef = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    confirmRef.current?.focus()
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onCancel()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel()
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="settings-confirm-title"
        aria-describedby="settings-confirm-text"
        className="f-panel w-full max-w-[440px] p-5 shadow-2xl"
      >
        <div className="flex items-start gap-3">
          <span
            className={cn(
              'grid size-9 shrink-0 place-items-center rounded-lg border',
              destructive ? 'border-[var(--f-loss)]/40 text-[var(--f-loss)]' : 'border-[var(--f-line-2)] text-[var(--f-amber)]'
            )}
          >
            <AlertTriangle className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 id="settings-confirm-title" className="f-display text-[17px] leading-tight font-bold text-[var(--f-ink)]">
              {title}
            </h2>
            <p id="settings-confirm-text" className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--f-dim)]">
              {message}
            </p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onCancel} disabled={busy} className="f-btn">
            Cancel
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={cn(
              'f-btn',
              destructive
                ? '!border-[var(--f-loss)]/60 !bg-[var(--f-loss)]/15 !text-[var(--f-loss)] hover:!bg-[var(--f-loss)]/25'
                : 'f-btn--primary'
            )}
          >
            {busy && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

function InfoLine({ label, children }: { label: string; children: ReactNode }): ReactNode {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <dt className="f-kicker shrink-0">{label}</dt>
      <dd className="min-w-0 text-[12px] text-[var(--f-ink)]">{children}</dd>
    </div>
  )
}

/* ---------------------------------------------------------------------- page */

export function SettingsPage(): ReactNode {
  const { settings, updateSettings, setTheme, clearAccount, hotkeyErrors, live, refreshLive, version, packaged } = useAtlas()
  const toast = useToast()

  const [category, setCategory] = useState<CategoryId>('overlay')
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement | null>(null)
  const savedTimer = useRef<number | null>(null)
  const [saveState, setSaveState] = useState<SaveState>({ kind: 'idle' })
  const [busy, setBusy] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<ConfirmKind | null>(null)

  /* ----- instant save with a clear status */
  const save = useCallback(
    async (patch: SettingsPatch): Promise<boolean> => {
      if (savedTimer.current) {
        window.clearTimeout(savedTimer.current)
        savedTimer.current = null
      }
      setSaveState({ kind: 'saving' })
      const res = await updateSettings(patch)
      if (!res) {
        setSaveState({ kind: 'error', message: 'The change could not be saved.' })
        toast.error('Could not save', 'The change could not be saved.')
        return false
      }
      if (patch.hotkeys && res.hotkeyErrors.length > 0) {
        const message = `Shortcut could not be registered: ${res.hotkeyErrors.join(', ')}. Another app may use it.`
        setSaveState({ kind: 'error', message })
        toast.error('Shortcut not available', message)
        return false
      }
      setSaveState({ kind: 'saved' })
      savedTimer.current = window.setTimeout(() => {
        savedTimer.current = null
        setSaveState({ kind: 'idle' })
      }, 2600)
      return true
    },
    [updateSettings, toast]
  )

  useEffect(() => {
    return () => {
      if (savedTimer.current) window.clearTimeout(savedTimer.current)
    }
  }, [])

  const markSaved = useCallback((): void => {
    if (savedTimer.current) window.clearTimeout(savedTimer.current)
    setSaveState({ kind: 'saved' })
    savedTimer.current = window.setTimeout(() => {
      savedTimer.current = null
      setSaveState({ kind: 'idle' })
    }, 2600)
  }, [])

  /* ----- drafts for sliders and hotkey */
  const commitScale = useCallback((v: number) => void save({ overlay: { scale: Math.round(clamp(v, OVERLAY_SCALE_MIN, OVERLAY_SCALE_MAX) * 100) / 100 } }), [save])
  const commitOpacity = useCallback((v: number) => void save({ overlay: { opacity: clamp(v, OVERLAY_MIN_OPACITY, OVERLAY_MAX_OPACITY) } }), [save])
  const commitText = useCallback((v: number) => void save({ overlay: { textScale: Math.round(clamp(v, OVERLAY_TEXT_MIN, OVERLAY_TEXT_MAX) * 100) / 100 } }), [save])
  const commitOverscale = useCallback((v: number) => void save({ overlay: { overscale: Math.round(clamp(v, OVERLAY_OVERSCALE_MIN, OVERLAY_OVERSCALE_MAX) * 100) / 100 } }), [save])
  const commitZoom = useCallback((v: number) => void save({ appZoom: Math.round(clamp(v, APP_ZOOM_MIN, APP_ZOOM_MAX) * 100) / 100 }), [save])

  const [scale, setScale] = useDraftNumber(settings.overlay.scale, commitScale)
  const [opacity, setOpacity] = useDraftNumber(settings.overlay.opacity, commitOpacity)
  const [textScale, setTextScale] = useDraftNumber(settings.overlay.textScale, commitText)
  const [overscale, setOverscale] = useDraftNumber(settings.overlay.overscale, commitOverscale)
  const [appZoom, setAppZoom] = useDraftNumber(settings.appZoom, commitZoom)

  const [toggleKey, setToggleKey] = useState(settings.hotkeys.toggle)
  useEffect(() => {
    setToggleKey(settings.hotkeys.toggle)
  }, [settings.hotkeys.toggle])
  const toggleError = toggleKey === settings.hotkeys.toggle ? null : validateAccel(toggleKey)
  useEffect(() => {
    if (toggleKey === settings.hotkeys.toggle) return
    if (validateAccel(toggleKey)) return
    const t = window.setTimeout(() => {
      void save({ hotkeys: { toggle: toggleKey.trim() } })
    }, 550)
    return () => window.clearTimeout(t)
  }, [toggleKey, settings.hotkeys.toggle, save])

  const [sidebarKey, setSidebarKey] = useState(settings.hotkeys.sidebar)
  useEffect(() => {
    setSidebarKey(settings.hotkeys.sidebar)
  }, [settings.hotkeys.sidebar])
  const sidebarKeyError = sidebarKey === settings.hotkeys.sidebar ? null : validateAccel(sidebarKey, true)
  useEffect(() => {
    if (sidebarKey === settings.hotkeys.sidebar) return
    if (validateAccel(sidebarKey, true)) return
    const t = window.setTimeout(() => {
      void save({ hotkeys: { sidebar: sidebarKey.trim() } })
    }, 550)
    return () => window.clearTimeout(t)
  }, [sidebarKey, settings.hotkeys.sidebar, save])

  /* ----- counter items (fallback enemy picks) */
  const [heroQuery, setHeroQuery] = useState('')
  const [counterData, setCounterData] = useState<CounterItemsData>(COUNTER_ITEMS)
  const heroMatches = useMemo(() => searchCounterHeroes(heroQuery, counterData), [heroQuery, counterData])
  const manualHeroes = settings.overlay.panel.selectedHeroes
  const manualFull = manualHeroes.length >= MAX_ENEMY_PICKS
  const toggleManualHero = (hero: string): void => {
    const selectedHeroes = manualHeroes.includes(hero)
      ? manualHeroes.filter((h) => h !== hero)
      : normalizeEnemySelection([...manualHeroes, hero], counterData)
    void save({ overlay: { panel: { selectedHeroes } } })
  }
  useEffect(() => {
    let cancelled = false
    invoke<ApiResult<CounterItemsData>>('counters:getData')
      .then((res) => {
        if (!cancelled && res?.ok && res.data) setCounterData(normalizeCounterData(res.data, COUNTER_ITEMS))
      })
      .catch(() => undefined)
    const off = on<CounterItemsData>('counters:changed', (next) => {
      if (next) setCounterData(normalizeCounterData(next, COUNTER_ITEMS))
    })
    return () => {
      cancelled = true
      off()
    }
  }, [])

  /* ----- connection status */
  const [conn, setConn] = useState<ConnectionStatus | null>(null)
  const [connLoading, setConnLoading] = useState(false)
  const [connError, setConnError] = useState<string | null>(null)
  const loadConnection = useCallback(async (): Promise<void> => {
    setConnLoading(true)
    try {
      const next = await invoke<ConnectionStatus>('connection:status')
      setConn(next)
      setConnError(null)
    } catch (err) {
      setConnError(errorMessage(err))
    } finally {
      setConnLoading(false)
    }
  }, [])
  useEffect(() => {
    if (category !== 'connection') return
    void loadConnection()
    const t = window.setInterval(() => void loadConnection(), 12_000)
    return () => window.clearInterval(t)
  }, [category, loadConnection])

  /* ----- memory and cache */
  const [mem, setMem] = useState<MemoryInfo | null>(null)
  const [cache, setCache] = useState<CacheInfo | null>(null)
  const loadMemory = useCallback(async (): Promise<void> => {
    try {
      setMem(await invoke<MemoryInfo>('perf:memory'))
    } catch {
      /* keep the previous numbers */
    }
  }, [])
  const loadCache = useCallback(async (): Promise<void> => {
    try {
      setCache(await invoke<CacheInfo>('data:cacheInfo'))
    } catch {
      /* keep the previous numbers */
    }
  }, [])
  useEffect(() => {
    if (category === 'performance') void loadMemory()
    if (category === 'data') void loadCache()
  }, [category, loadMemory, loadCache])

  /* ----- updates */
  const [update, setUpdate] = useState<UpdateInfo | null>(null)
  const checkUpdates = async (): Promise<void> => {
    setBusy('updates')
    try {
      setUpdate(await invoke<UpdateInfo>('app:checkUpdates'))
    } catch (err) {
      setUpdate({
        current: version,
        latest: null,
        url: null,
        publishedAt: null,
        hasUpdate: false,
        error: errorMessage(err),
        checkedAt: Date.now()
      })
    } finally {
      setBusy(null)
    }
  }

  /* ----- keyboard: "/" focuses search; arrow keys move through categories */
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement | null
      const typing = Boolean(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable))
      if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const q = query.trim().toLowerCase()
  const matched = useMemo(
    () => (q ? CATEGORIES.filter((c) => `${c.label} ${c.keywords}`.toLowerCase().includes(q)) : []),
    [q]
  )

  const selectCategory = (id: CategoryId, focus = false): void => {
    setCategory(id)
    if (focus) document.getElementById(`settings-cat-${id}`)?.focus()
  }

  const onNavKey = (e: React.KeyboardEvent<HTMLElement>): void => {
    const index = CATEGORIES.findIndex((c) => c.id === category)
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      selectCategory(CATEGORIES[(index + 1) % CATEGORIES.length].id, true)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      selectCategory(CATEGORIES[(index - 1 + CATEGORIES.length) % CATEGORIES.length].id, true)
    } else if (e.key === 'Home') {
      e.preventDefault()
      selectCategory(CATEGORIES[0].id, true)
    } else if (e.key === 'End') {
      e.preventDefault()
      selectCategory(CATEGORIES[CATEGORIES.length - 1].id, true)
    }
  }

  /* ----- actions */
  const runDemo = async (): Promise<void> => {
    setBusy('demo')
    try {
      if (live.demo) {
        await stopDemoOverlay()
        toast.info('Test overlay stopped')
      } else {
        await requestDemoOverlay()
        toast.info('Test overlay started', 'Press your hotkey to dismiss it.')
      }
      markSaved()
    } catch (err) {
      toast.error('Overlay action failed', errorMessage(err))
      setSaveState({ kind: 'error', message: errorMessage(err) })
    } finally {
      setBusy(null)
    }
  }

  const toggleOverlayVisible = async (): Promise<void> => {
    try {
      await toggleOverlay()
    } catch (err) {
      toast.error('Overlay action failed', errorMessage(err))
    }
  }

  const resetPosition = async (): Promise<void> => {
    try {
      await resetOverlayPosition()
      toast.info('Overlay position reset', 'It is back at the top centre of your main screen.')
      markSaved()
    } catch (err) {
      toast.error('Could not reset position', errorMessage(err))
    }
  }

  const clearCache = async (): Promise<void> => {
    setBusy('cache')
    try {
      const res = await invoke<{ ok: boolean; removedFiles: number; freedBytes: number; error?: string }>('data:clearCache')
      if (res.error) throw new Error(res.error)
      toast.success('Cache cleared', `${res.removedFiles} files removed, ${formatBytes(res.freedBytes)} freed.`)
      markSaved()
      void loadCache()
      void loadMemory()
    } catch (err) {
      toast.error('Could not clear cache', errorMessage(err))
      setSaveState({ kind: 'error', message: errorMessage(err) })
    } finally {
      setBusy(null)
    }
  }

  const resetAll = async (): Promise<void> => {
    setBusy('reset')
    try {
      const res = await invoke<{ settings: Settings; hotkeyErrors: string[] }>('settings:reset')
      if (res.hotkeyErrors.length > 0) {
        const message = `Settings reset, but a shortcut could not be registered: ${res.hotkeyErrors.join(', ')}.`
        setSaveState({ kind: 'error', message })
        toast.error('Shortcut not available', message)
      } else {
        setSaveState({ kind: 'saved' })
        toast.success('Settings reset to defaults', 'Your linked Steam profile stays connected.')
      }
    } catch (err) {
      setSaveState({ kind: 'error', message: errorMessage(err) })
      toast.error('Could not reset settings', errorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  const unlinkSteam = async (): Promise<void> => {
    setBusy('unlink')
    try {
      await clearAccount()
      markSaved()
      toast.info('Steam profile unlinked', 'Live tracking is off until you link a profile again.')
    } finally {
      setBusy(null)
    }
  }

  const applyTheme = async (next: Settings['theme'], e: React.MouseEvent<HTMLButtonElement>): Promise<void> => {
    const rect = e.currentTarget.getBoundingClientRect()
    if (savedTimer.current) window.clearTimeout(savedTimer.current)
    setSaveState({ kind: 'saving' })
    const res = await setTheme(next, { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) })
    if (res) {
      markSaved()
    } else {
      setSaveState({ kind: 'error', message: 'The theme could not be saved.' })
      toast.error('Could not save theme')
    }
  }

  const exportLogs = async (): Promise<void> => {
    setBusy('logs')
    try {
      const res = await invoke<{ saved: boolean; path?: string; error?: string }>('app:exportLogs')
      if (res.error) throw new Error(res.error)
      if (res.saved) toast.success('Logs exported', res.path)
    } catch (err) {
      toast.error('Could not export logs', errorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  /* ----- status helpers */
  const logStateLabel: Record<Live['gameLog'], string> = {
    missing: 'No log file',
    stale: 'Log found, not writing',
    ready: 'Watching the log',
    live: 'Reading a live match'
  }
  const liveStatus =
    live.demo
      ? { label: 'Test overlay running', tone: 'amber' as const }
      : live.phase === 'inMatch'
        ? { label: 'In match', tone: 'win' as const }
        : live.phase === 'searching'
          ? { label: 'In lobby', tone: 'amber' as const }
          : live.phase === 'paused'
            ? { label: 'Paused', tone: 'neutral' as const }
            : live.tracked
              ? { label: 'Standby', tone: 'neutral' as const }
              : { label: 'No profile linked', tone: 'neutral' as const }
  const savedPosition = settings.overlay.position ? `x ${settings.overlay.position.x}, y ${settings.overlay.position.y}` : 'Default (top centre)'
  const activeMatch = live.match

  /* ----- confirmation copy */
  const confirmContent: Record<ConfirmKind, { title: string; message: string; confirmLabel: string; destructive: boolean }> = {
    unlink: {
      title: 'Unlink Steam profile?',
      message: `Atlas stops live tracking for ${settings.accountName ?? 'this player'}. The overlay will not open during matches. Your favorites, recent players and other settings stay.`,
      confirmLabel: 'Unlink profile',
      destructive: true
    },
    resetPosition: {
      title: 'Reset overlay position?',
      message: 'The overlay returns to the top centre of your main screen. You can drag it again at any time.',
      confirmLabel: 'Reset position',
      destructive: false
    },
    clearCache: {
      title: 'Clear cached API data?',
      message: 'Atlas deletes cached hero, item, match and player responses. Fresh data is downloaded on the next request, so pages may load slower once. Settings, favorites and the linked profile stay.',
      confirmLabel: 'Clear cache',
      destructive: true
    },
    resetAll: {
      title: 'Reset all settings to defaults?',
      message: 'Every preference returns to its default: overlay, hotkey, position, size, opacity, auto-show, performance, general, appearance, data and shortcuts. Your linked Steam profile stays connected. This cannot be undone.',
      confirmLabel: 'Reset to defaults',
      destructive: true
    }
  }

  /* ------------------------------------------------------------ category body */

  const overlayCategory = (
    <div className="space-y-4">
      {/* live preview */}
      <section className="f-panel overflow-hidden" aria-label="Overlay live preview">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--f-line)] px-4 py-3 sm:px-5">
          <div>
            <h3 className="f-display text-[15px] leading-tight font-bold tracking-tight text-[var(--f-ink)]">Live preview</h3>
            <p className="mt-1 text-[12px] text-[var(--f-dim)]">
              Shows the current size, text size and opacity as you change them. Select Test overlay to open the real panel.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Tag tone={settings.overlay.enabled ? 'win' : 'neutral'}>{settings.overlay.enabled ? 'Overlay on' : 'Overlay off'}</Tag>
            <Tag tone={settings.overlay.autoShow ? 'win' : 'neutral'}>{settings.overlay.autoShow ? 'Auto-show on' : 'Auto-show off'}</Tag>
          </div>
        </header>
        <div className="relative h-[220px] overflow-hidden bg-[var(--f-ground)]">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(60% 90% at 15% 0%, color-mix(in srgb, var(--f-win) 12%, transparent), transparent 60%), radial-gradient(55% 85% at 95% 100%, color-mix(in srgb, var(--f-amber) 13%, transparent), transparent 60%), repeating-linear-gradient(0deg, transparent 0 23px, color-mix(in srgb, var(--f-ink) 4%, transparent) 23px 24px)'
            }}
          />
          <div className="absolute inset-0 flex items-center justify-center p-4">
            <div
              className="f-panel relative w-[440px] max-w-full shrink-0 overflow-hidden !bg-[var(--f-panel-2)] shadow-2xl"
              style={{
                transform: `scale(${0.45 + scale * 0.5})`,
                transformOrigin: 'center center',
                opacity: settings.overlay.enabled ? clamp(opacity, 0.2, 1) : 0.18,
                fontSize: `${Math.round(12 * textScale)}px`
              }}
              data-testid="settings-overlay-preview"
            >
              <div
                className="flex items-center justify-between gap-2 border-b border-[var(--f-line)] px-3 py-2"
                style={{ fontSize: '0.85em' }}
              >
                <span className="f-display font-bold text-[var(--f-amber)]">Deadlock Atlas</span>
                <span className="f-num text-[var(--f-dim)]">Counter panel</span>
              </div>
              <div className="grid grid-cols-[1.2fr_1fr] gap-3 p-3">
                <div>
                  <p className="f-kicker" style={{ fontSize: '0.72em' }}>
                    Enemy picks
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {['Calico', 'Mina', 'Yamato'].map((name) => (
                      <span
                        key={name}
                        className="rounded border border-[var(--f-line-2)] px-1.5 py-0.5 font-medium text-[var(--f-ink)]"
                        style={{ fontSize: '0.8em' }}
                      >
                        {name}
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="f-kicker" style={{ fontSize: '0.72em' }}>
                    Suggested items
                  </p>
                  <div className="mt-1.5 space-y-1">
                    {[70, 55, 45].map((w, i) => (
                      <div key={i} className="h-2 rounded-sm bg-[var(--f-amber)]" style={{ width: `${w}%`, opacity: 0.75 - i * 0.2 }} />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
          {!settings.overlay.enabled && (
            <p className="f-num absolute right-3 bottom-2 rounded-md border border-[var(--f-line)] bg-[var(--f-panel)] px-2 py-1 text-[11px] text-[var(--f-dim)]">
              Overlay is off. This preview is dimmed.
            </p>
          )}
        </div>
        <div className="f-num flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-[var(--f-line)] px-4 py-2.5 text-[11.5px] text-[var(--f-mute)] sm:px-5">
          <span>
            Size <span className="font-semibold text-[var(--f-dim)]">{Math.round(scale * 100)}%</span>
          </span>
          <span>
            Text <span className="font-semibold text-[var(--f-dim)]">{Math.round(textScale * 100)}%</span>
          </span>
          <span>
            Opacity <span className="font-semibold text-[var(--f-dim)]">{Math.round(opacity * 100)}%</span>
          </span>
          <span>
            Popup overscale <span className="font-semibold text-[var(--f-dim)]">{Math.round(overscale * 100)}%</span>
          </span>
        </div>
      </section>

      <Group title="Behaviour" hint="Choose when the counter panel appears and how it reacts to matches.">
        <Row title="Overlay on/off" hint="Turn the in-game counter panel on or off. When off, the hotkey does nothing.">
          <Switch checked={settings.overlay.enabled} onChange={(v) => void save({ overlay: { enabled: v } })} label="Overlay on or off" />
        </Row>
        <Row
          title="Auto-show during matches"
          hint="Show the panel by itself when a match starts. When off, open it with the hotkey or the test button."
        >
          <Switch checked={settings.overlay.autoShow} onChange={(v) => void save({ overlay: { autoShow: v } })} label="Auto-show during matches" />
        </Row>
        <Row title="Pause live tracking" hint="Stop polling the live match feed. Nothing appears during a match while paused.">
          <Switch
            checked={settings.paused}
            onChange={(v) => {
              void save({ paused: v })
              void refreshLive()
            }}
            label="Pause live tracking"
          />
        </Row>
        <Row
          title="Test the overlay"
          hint="Start a 90 second demo match so you can check the panel in place. Stop it here or with your hotkey."
        >
          <button type="button" onClick={() => void runDemo()} disabled={busy === 'demo'} className="f-btn f-btn--primary">
            {busy === 'demo' ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : live.demo ? <Square className="size-3.5" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
            {live.demo ? 'Stop test overlay' : 'Test overlay'}
          </button>
          <button type="button" onClick={() => void toggleOverlayVisible()} className="f-btn">
            <Eye className="size-3.5" aria-hidden /> Show / hide overlay
          </button>
        </Row>
      </Group>

      <Group title="Hotkey" hint="A global shortcut that shows or hides the overlay while Deadlock is focused. It saves when the combo is valid.">
        <Block
          title="Show / hide overlay shortcut"
          hint='Format: modifiers joined with + and one key. Use CommandOrControl for Ctrl on Windows. Example: CommandOrControl+Shift+O.'
        >
          <div className="flex flex-wrap items-center gap-2">
            <label className="f-field min-w-[230px] flex-1">
              <Keyboard className="size-4 shrink-0 text-[var(--f-amber)]" aria-hidden />
              <input
                value={toggleKey}
                onChange={(e) => setToggleKey(e.target.value)}
                onBlur={() => {
                  if (toggleKey !== settings.hotkeys.toggle && validateAccel(toggleKey)) setToggleKey(settings.hotkeys.toggle)
                }}
                placeholder="CommandOrControl+Shift+O"
                aria-label="Show or hide overlay shortcut"
                aria-invalid={Boolean(toggleError)}
                spellCheck={false}
                className="f-input f-num flex-1"
              />
              <span className="f-num shrink-0 text-[11px] text-[var(--f-mute)]">{prettyHotkey(toggleKey)}</span>
            </label>
            <button
              type="button"
              onClick={() => setToggleKey(settings.hotkeys.toggle)}
              disabled={toggleKey === settings.hotkeys.toggle}
              className="f-btn f-btn--quiet"
            >
              <RotateCcw className="size-3.5" aria-hidden /> Revert
            </button>
          </div>
          {toggleError && (
            <p className="mt-2 text-[12px] text-[var(--f-loss)]" role="alert">
              {toggleError}
            </p>
          )}
          {hotkeyErrors.length > 0 && toggleKey === settings.hotkeys.toggle && (
            <p className="mt-2 text-[12px] text-[var(--f-loss)]" role="alert">
              Could not register {hotkeyErrors.join(', ')}. Another app may already use that combo. Pick a different one.
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="f-kicker pr-1">Presets</span>
            {HOTKEY_PRESETS.map((p) => {
              const active = toggleKey === p.toggle
              return (
                <button
                  key={p.toggle}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setToggleKey(p.toggle)}
                  className={cn('f-chip !h-8', active && '!border-[var(--f-amber)] !text-[var(--f-amber)]')}
                >
                  {p.label}
                </button>
              )
            })}
          </div>
        </Block>
        <Block
          title="Sidebar shortcut"
          hint="Toggle the overlay between the full panel and the narrow enemy-icon rail. A single key such as F8 works here."
        >
          <div className="flex flex-wrap items-center gap-2">
            <label className="f-field min-w-[230px] flex-1">
              <Keyboard className="size-4 shrink-0 text-[var(--f-amber)]" aria-hidden />
              <input
                value={sidebarKey}
                onChange={(e) => setSidebarKey(e.target.value)}
                onBlur={() => {
                  if (sidebarKey !== settings.hotkeys.sidebar && validateAccel(sidebarKey, true)) {
                    setSidebarKey(settings.hotkeys.sidebar)
                  }
                }}
                placeholder="F8"
                aria-label="Toggle sidebar shortcut"
                aria-invalid={Boolean(sidebarKeyError)}
                spellCheck={false}
                className="f-input f-num flex-1"
              />
              <span className="f-num shrink-0 text-[11px] text-[var(--f-mute)]">{prettyHotkey(sidebarKey)}</span>
            </label>
            <button
              type="button"
              onClick={() => setSidebarKey(settings.hotkeys.sidebar)}
              disabled={sidebarKey === settings.hotkeys.sidebar}
              className="f-btn f-btn--quiet"
            >
              <RotateCcw className="size-3.5" aria-hidden /> Revert
            </button>
          </div>
          {sidebarKeyError && (
            <p className="mt-2 text-[12px] text-[var(--f-loss)]" role="alert">
              {sidebarKeyError}
            </p>
          )}
        </Block>
      </Group>

      <Group title="Position" hint="Where the overlay sits on screen. Drag it by its header in game; Atlas remembers the spot between sessions.">
        <Row title="Saved position" hint="The top-left corner of the panel in screen pixels. When empty, Atlas places it at the top centre.">
          <span className="f-num rounded-md border border-[var(--f-line)] bg-[var(--f-ground)] px-2 py-1 text-[12px] text-[var(--f-dim)]">
            {savedPosition}
          </span>
          <button type="button" onClick={() => setConfirm('resetPosition')} className="f-btn">
            <Move className="size-3.5" aria-hidden /> Reset position
          </button>
        </Row>
        <Block title="Screen tip" hint="Deadlock must run in Borderless Windowed mode. Exclusive fullscreen hides every overlay, including this one.">
          <p className="text-[12px] text-[var(--f-mute)]">The panel opens without taking focus from your game.</p>
        </Block>
      </Group>

      <Group title="Size" hint="Control the panel footprint and the text inside it. The panel is 640 px wide at 100% size.">
        <RangeRow
          id="settings-scale"
          title="Overlay size"
          hint="Overall footprint of the live panel. 50% is the default; the window fits the panel as it grows or shrinks."
          value={scale}
          display={`${Math.round(scale * 100)}%`}
          min={OVERLAY_SCALE_MIN}
          max={OVERLAY_SCALE_MAX}
          step={0.05}
          minLabel="5% smallest"
          maxLabel="100% full"
          onChange={setScale}
          onReset={() => setScale(0.5)}
          resetDisabled={Math.abs(scale - 0.5) < 0.001}
        />
        <RangeRow
          id="settings-text"
          title="Popup text size"
          hint="Text and control size inside the panel. It does not change the panel footprint."
          value={textScale}
          display={`${Math.round(textScale * 100)}%`}
          min={OVERLAY_TEXT_MIN}
          max={OVERLAY_TEXT_MAX}
          step={0.02}
          minLabel="80% small"
          maxLabel="200% large"
          onChange={setTextScale}
          onReset={() => setTextScale(1)}
          resetDisabled={Math.abs(textScale - 1) < 0.001}
        />
        <RangeRow
          id="settings-overscale"
          title="Popup overscale"
          hint="Extra zoom for the overlay window only. It does not change the main Atlas window."
          value={overscale}
          display={`${Math.round(overscale * 100)}%`}
          min={OVERLAY_OVERSCALE_MIN}
          max={OVERLAY_OVERSCALE_MAX}
          step={0.05}
          minLabel="50% smallest"
          maxLabel="200% largest"
          onChange={setOverscale}
          onReset={() => setOverscale(OVERLAY_OVERSCALE_DEFAULT)}
          resetDisabled={Math.abs(overscale - OVERLAY_OVERSCALE_DEFAULT) < 0.001}
        />
      </Group>

      <Group title="Opacity" hint="Make the panel more subtle over bright scenes.">
        <RangeRow
          id="settings-opacity"
          title="Overlay opacity"
          hint="Lower values make the whole panel more see-through."
          value={opacity}
          display={`${Math.round(opacity * 100)}%`}
          min={OVERLAY_MIN_OPACITY}
          max={OVERLAY_MAX_OPACITY}
          step={0.05}
          minLabel="20% subtle"
          maxLabel="100% solid"
          onChange={setOpacity}
          onReset={() => setOpacity(1)}
          resetDisabled={Math.abs(opacity - 1) < 0.001}
        />
      </Group>

      <Group title="Fallback enemy picks" hint="Used when no live lineup is known. Pick up to six enemies here or in the overlay header.">
        <Block title={`Enemy picks (${manualHeroes.length}/${MAX_ENEMY_PICKS})`} hint="The overlay never guesses a hero. These picks stay in sync with the overlay.">
          <label className="f-field">
            <Search className="size-4 shrink-0 text-[var(--f-amber)]" aria-hidden />
            <input
              type="search"
              value={heroQuery}
              onChange={(e) => setHeroQuery(e.target.value)}
              placeholder="Search heroes"
              aria-label="Search fallback heroes"
              spellCheck={false}
              className="f-input flex-1"
            />
          </label>
          <div className="f-scroll mt-2.5 grid max-h-[132px] grid-cols-2 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-3">
            {heroMatches.map((hero) => {
              const selected = manualHeroes.includes(hero)
              return (
                <button
                  key={hero}
                  type="button"
                  aria-pressed={selected}
                  disabled={!selected && manualFull}
                  onClick={() => toggleManualHero(hero)}
                  className={cn(
                    'truncate rounded-md border px-2 py-1.5 text-left text-[12px] leading-tight font-medium focus-visible:outline-2 focus-visible:outline-[var(--f-amber)]',
                    selected
                      ? 'border-[var(--f-amber)]/60 bg-[var(--f-amber)]/12 text-[var(--f-amber)]'
                      : 'border-[var(--f-line)] text-[var(--f-dim)] hover:border-[var(--f-line-2)] hover:text-[var(--f-ink)]',
                    !selected && manualFull && 'cursor-not-allowed opacity-35'
                  )}
                >
                  {hero}
                </button>
              )
            })}
            {heroMatches.length === 0 && (
              <p className="col-span-full px-1 py-1.5 text-[12px] text-[var(--f-mute)]">No heroes match "{heroQuery}".</p>
            )}
          </div>
          {manualHeroes.length > 0 && (
            <button
              type="button"
              onClick={() => void save({ overlay: { panel: { selectedHeroes: [] } } })}
              className="f-btn f-btn--quiet mt-2.5 !h-8 !px-2.5 text-[12px]"
            >
              Clear picks
            </button>
          )}
        </Block>
      </Group>

      <Group
        title="Automatic enemy detection"
        hint="Hold Tab in a match and Atlas reads the enemy scoreboard from a screen capture. It does not read game memory and it sends no input to the game."
      >
        <Row
          title="Detect enemies from the scoreboard"
          hint="After Tab is held for about 200 ms Atlas takes one screenshot and matches the 6 enemy portraits and their items. A good match fills the enemy picks above and updates the counter suggestions. A low score keeps the old value and shows “?”."
        >
          <Switch
            checked={settings.scoreboard.enabled}
            onChange={(v) => void save({ scoreboard: { enabled: v } })}
            label="Detect enemies from the scoreboard"
          />
        </Row>
        <Row
          title="Debug mode"
          hint="Save each capture, its crops and all match scores to the debug folder."
        >
          <Switch
            checked={settings.scoreboard.debug}
            onChange={(v) => void save({ scoreboard: { debug: v } })}
            label="Save scoreboard debug output"
          />
        </Row>
        <Row title="Debug folder" hint="Screenshots, crops and scores.json from the last captures.">
          <button
            type="button"
            className="f-btn"
            onClick={() => void invoke('scoreboard:openDebug').catch(() => undefined)}
          >
            <FolderOpen className="size-3.5" aria-hidden /> Open debug folder
          </button>
        </Row>
      </Group>
    </div>
  )

  const connectionCategory = (
    <div className="space-y-4">
      <Group title="Steam profile" hint="The profile Atlas watches in the live match feed. Only the account ID, name and avatar are stored on this PC.">
        {settings.accountId ? (
          <Block title="Linked profile">
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)] p-3">
              {settings.accountAvatar ? (
                <img
                  src={settings.accountAvatar}
                  alt=""
                  loading="lazy"
                  className="size-12 shrink-0 rounded-xl border border-[var(--f-line-2)] object-cover"
                  draggable={false}
                />
              ) : (
                <span className="f-display grid size-12 shrink-0 place-items-center rounded-xl border border-[var(--f-line-2)] bg-[var(--f-panel)] text-[15px] font-bold text-[var(--f-amber)]">
                  {initials(settings.accountName)}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="f-display truncate text-[14px] font-semibold text-[var(--f-ink)]">{settings.accountName ?? 'Player'}</p>
                <p className="f-num mt-0.5 text-[11.5px] text-[var(--f-mute)]">Account ID {settings.accountId}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => navigate(`/players/${settings.accountId}`)} className="f-btn">
                  Open profile <ChevronRight className="size-3.5" aria-hidden />
                </button>
                <button type="button" onClick={() => navigate('/find')} className="f-btn f-btn--quiet">
                  Change player
                </button>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirm('unlink')}
                className="f-btn !border-[var(--f-loss)]/50 !text-[var(--f-loss)] hover:!bg-[var(--f-loss)]/10"
              >
                <Unlink className="size-3.5" aria-hidden /> Unlink Steam profile
              </button>
              <span className="text-[11.5px] text-[var(--f-mute)]">Atlas never asks for Steam credentials and never writes to your account.</span>
            </div>
          </Block>
        ) : (
          <Block title="No Steam profile linked" hint="Link your profile once and Atlas detects when you load into a match.">
            <button type="button" onClick={() => navigate('/find')} className="f-btn f-btn--primary">
              <UserRound className="size-3.5" aria-hidden /> Find your profile
            </button>
          </Block>
        )}
      </Group>

      <Group title="Log file path" hint="Atlas reads Deadlock's own console.log, the file the game writes when the -condebug launch option is on.">
        <Block
          title="console.log"
          hint="Atlas checks the Steam library folders on this PC. Press Check again after you start the game or move the install."
        >
          <div className="flex flex-wrap items-center gap-2">
            <code className="f-num min-w-0 flex-1 basis-[260px] rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)] px-3 py-2 text-[11.5px] leading-relaxed break-all text-[var(--f-dim)]">
              {conn?.logPath ?? (connLoading && !conn ? 'Checking…' : 'Not found')}
            </code>
            <button type="button" onClick={() => void loadConnection()} disabled={connLoading} className="f-btn">
              <RefreshCw className={cn('size-3.5', connLoading && 'animate-spin')} aria-hidden /> Check again
            </button>
            <button
              type="button"
              onClick={() => void invoke('connection:revealLog')}
              disabled={!conn?.logPath}
              className="f-btn"
            >
              <FolderOpen className="size-3.5" aria-hidden /> Open folder
            </button>
          </div>
          {!conn?.logPath && conn && (
            <div className="mt-2.5">
              <p className="text-[11.5px] text-[var(--f-mute)]">Atlas searched these locations:</p>
              <ul className="f-num mt-1 space-y-0.5 text-[11px] break-all text-[var(--f-mute)]">
                {conn.searchedPaths.slice(0, 4).map((p) => (
                  <li key={p}>{p}</li>
                ))}
                {conn.searchedPaths.length > 4 && <li>…and {conn.searchedPaths.length - 4} more library folders.</li>}
              </ul>
            </div>
          )}
          {connError && (
            <p className="mt-2 text-[12px] text-[var(--f-loss)]" role="alert">
              {connError}
            </p>
          )}
        </Block>

        <Row
          title="-condebug check"
          hint="Atlas cannot read Steam launch options. It checks whether console.log exists and is being written to. A fresh log means -condebug is on."
        >
          <Tag tone={live.gameLog === 'live' ? 'win' : live.gameLog === 'ready' ? 'amber' : 'loss'}>{logStateLabel[live.gameLog]}</Tag>
        </Row>
        <Block>
          {live.gameLog === 'missing' && (
            <p className="max-w-[76ch] rounded-lg border border-[var(--f-loss)]/30 bg-[var(--f-loss)]/[0.06] px-3.5 py-2.5 text-[12px] leading-relaxed text-[var(--f-dim)]">
              <span className="font-semibold text-[var(--f-loss)]">Log not found.</span> In Steam, right-click Deadlock, open
              Properties, and add <span className="f-num text-[var(--f-ink)]">-condebug</span> to Launch Options. Start the game
              once, then press Check again.
            </p>
          )}
          {live.gameLog === 'stale' && (
            <p className="max-w-[76ch] rounded-lg border border-[var(--f-amber)]/30 bg-[var(--f-amber)]/[0.06] px-3.5 py-2.5 text-[12px] leading-relaxed text-[var(--f-dim)]">
              <span className="font-semibold text-[var(--f-amber)]">Log found, but the game is not writing to it.</span> Start
              Deadlock with <span className="f-num text-[var(--f-ink)]">-condebug</span> in Launch Options. A log older than a
              few minutes counts as not running.
            </p>
          )}
          {live.gameLog === 'ready' && (
            <p className="max-w-[76ch] rounded-lg border border-[var(--f-win)]/30 bg-[var(--f-win)]/[0.06] px-3.5 py-2.5 text-[12px] leading-relaxed text-[var(--f-dim)]">
              <span className="font-semibold text-[var(--f-win)]">Log is fresh.</span> Deadlock is writing console.log now.
              Atlas watches it for your next match.
            </p>
          )}
          {live.gameLog === 'live' && (
            <p className="max-w-[76ch] rounded-lg border border-[var(--f-win)]/30 bg-[var(--f-win)]/[0.06] px-3.5 py-2.5 text-[12px] leading-relaxed text-[var(--f-dim)]">
              <span className="font-semibold text-[var(--f-win)]">Match detected in the log.</span> Atlas is reading this match
              from console.log.
            </p>
          )}
        </Block>
      </Group>

      <Group title="Connection status" hint="What Atlas sees right now. This refreshes by itself while this page is open.">
        <Block title="Live feed">
          <dl className="space-y-2">
            <InfoLine label="Status">
              <Tag tone={liveStatus.tone}>{liveStatus.label}</Tag>
            </InfoLine>
            <InfoLine label="Tracked player">{live.tracked ? `${live.tracked.name ?? `Account ${live.tracked.accountId}`} (ID ${live.tracked.accountId})` : 'None'}</InfoLine>
            <InfoLine label="Active match">
              {live.phase === 'inMatch' && activeMatch
                ? `${activeMatch.myHeroName} · ${activeMatch.modeLabel} · match ${activeMatch.matchId}`
                : 'None'}
            </InfoLine>
            <InfoLine label="Log state">{logStateLabel[live.gameLog]}</InfoLine>
            <InfoLine label="Scoreboard bridge">
              <Tag tone={conn?.bridgeDetected ? 'win' : 'neutral'}>
                {conn ? (conn.bridgeDetected ? 'Lines found in log tail' : 'Not detected') : 'Checking…'}
              </Tag>
            </InfoLine>
            <InfoLine label="Last poll">{live.polledAt ? `${timeAgo(live.polledAt)} (${formatDateTime(live.polledAt)})` : 'Not polled yet'}</InfoLine>
            <InfoLine label="Last data">{live.fetchedAt ? `${timeAgo(live.fetchedAt)} (${formatDateTime(live.fetchedAt)})` : 'None'}</InfoLine>
            <InfoLine label="Last error">
              {live.error ? <span className="text-[var(--f-loss)]">{live.error}</span> : 'None'}
            </InfoLine>
            <InfoLine label="Checked">{conn ? timeAgo(conn.checkedAt) : 'Checking…'}</InfoLine>
          </dl>
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void refreshLive()
                void loadConnection()
                toast.info('Connection checked')
              }}
              className="f-btn"
            >
              <RefreshCw className={cn('size-3.5', connLoading && 'animate-spin')} aria-hidden /> Check now
            </button>
            <button
              type="button"
              onClick={() => {
                setCategory('overlay')
              }}
              className="f-btn f-btn--quiet"
            >
              Overlay settings
            </button>
          </div>
        </Block>
      </Group>
    </div>
  )

  const performanceCategory = (
    <div className="space-y-4">
      <Group title="During matches" hint="Keep your game in front while a match is live.">
        <Row
          title="Close main window during matches"
          hint="Hide the Atlas window while a match is live, and show it again when the match ends. Atlas keeps running in the tray and the overlay still works."
        >
          <Switch
            checked={settings.hideMainInMatch}
            onChange={(v) => void save({ hideMainInMatch: v })}
            label="Close main window during matches"
          />
        </Row>
      </Group>

      <Group title="Interface" hint="Lower the amount of motion in the app.">
        <Row title="Reduce animations" hint="Turn off sliding, fading and pulsing motion in Atlas, including the overlay. Changes apply at once.">
          <Switch checked={settings.reduceMotion} onChange={(v) => void save({ reduceMotion: v })} label="Reduce animations" />
        </Row>
      </Group>

      <Group title="Live polling" hint="How often Atlas asks the live feed for changes while it waits for a match.">
        <Row title="Check interval" hint="A longer interval uses less network and CPU. A live match is still read from the game log every second." htmlFor="settings-poll">
          <select
            id="settings-poll"
            value={settings.pollIntervalMs}
            onChange={(e) => void save({ pollIntervalMs: Number(e.target.value) })}
            className="f-select"
          >
            <option value={15000}>Every 15 seconds</option>
            <option value={30000}>Every 30 seconds</option>
            <option value={60000}>Every 60 seconds</option>
            <option value={120000}>Every 2 minutes</option>
          </select>
        </Row>
      </Group>

      <Group title="Memory use" hint="Measured on this PC by Electron. It includes the main window, the overlay window and helpers.">
        <Block title="Current use">
          {!mem ? (
            <div className="flex items-center gap-2 text-[12px] text-[var(--f-mute)]">
              <Loader2 className="size-3.5 animate-spin" aria-hidden /> Measuring…
            </div>
          ) : (
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
              <div>
                <dt className="f-kicker">Working set</dt>
                <dd className="f-num mt-1 text-[22px] leading-none font-bold text-[var(--f-ink)]">{mem.workingSetMB.toFixed(1)} MB</dd>
              </div>
              <div>
                <dt className="f-kicker">Private memory</dt>
                <dd className="f-num mt-1 text-[22px] leading-none font-bold text-[var(--f-ink)]">{mem.privateMB.toFixed(1)} MB</dd>
              </div>
              <div>
                <dt className="f-kicker">Processes</dt>
                <dd className="f-num mt-1 text-[22px] leading-none font-bold text-[var(--f-ink)]">{mem.processCount}</dd>
              </div>
              <div>
                <dt className="f-kicker">API cache</dt>
                <dd className="f-num mt-1 text-[22px] leading-none font-bold text-[var(--f-ink)]">{formatBytes(mem.cacheBytes)}</dd>
              </div>
            </dl>
          )}
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void loadMemory()} className="f-btn">
              <RefreshCw className="size-3.5" aria-hidden /> Refresh numbers
            </button>
            <button type="button" onClick={() => setConfirm('clearCache')} disabled={busy === 'cache'} className="f-btn">
              <Trash2 className="size-3.5" aria-hidden /> Clear cache
            </button>
            {mem && <span className="f-num text-[11.5px] text-[var(--f-mute)]">Sampled {timeAgo(mem.sampledAt)}</span>}
          </div>
        </Block>
      </Group>
    </div>
  )

  const generalCategory = (
    <div className="space-y-4">
      <Group title="Startup" hint="How Atlas starts with Windows.">
        <Row title="Launch with Windows" hint="Start Atlas when you sign in to Windows, so the overlay is ready for your first match.">
          <Switch checked={settings.launchAtLogin} onChange={(v) => void save({ launchAtLogin: v })} label="Launch with Windows" />
        </Row>
        {!packaged && (
          <Block>
            <p className="text-[12px] leading-relaxed text-[var(--f-mute)]">
              This is a development copy of Atlas. Windows startup registration only takes effect in the installed app; the
              choice is saved and will apply there.
            </p>
          </Block>
        )}
        <Row title="Start minimised" hint="Open Atlas in the notification area without showing the main window. Open it from the tray icon.">
          <Switch checked={settings.startMinimized} onChange={(v) => void save({ startMinimized: v })} label="Start minimised" />
        </Row>
      </Group>

      <Group title="Window" hint="What the close button does.">
        <Row title="Close to tray" hint="The close button hides Atlas to the notification area instead of quitting. Quit from the tray menu.">
          <Switch checked={settings.minimizeToTray} onChange={(v) => void save({ minimizeToTray: v })} label="Close to tray" />
        </Row>
      </Group>

      <Group title="Notifications" hint="Windows notifications from Atlas.">
        <Row title="Match notifications" hint="Show a notification when a match starts and when it ends. Click it to open Atlas.">
          <Switch checked={settings.notifications} onChange={(v) => void save({ notifications: v })} label="Match notifications" />
        </Row>
        <Row title="Test notification" hint="Send one notification now to check that Windows shows them.">
          <button
            type="button"
            onClick={async () => {
              try {
                const res = await invoke<{ ok: boolean }>('notifications:test')
                if (res.ok) toast.success('Test notification sent')
                else toast.error('Notifications are not available', 'Windows did not accept the notification.')
              } catch (err) {
                toast.error('Could not send a notification', errorMessage(err))
              }
            }}
            className="f-btn"
          >
            <BellRing className="size-3.5" aria-hidden /> Send test
          </button>
        </Row>
      </Group>
    </div>
  )

  const appearanceCategory = (
    <div className="space-y-4">
      <Group title="Theme" hint="Choose the colour scheme for the whole app.">
        <Block>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {(
              [
                { key: 'dark', label: 'Dark slate', icon: <Moon className="size-4" aria-hidden />, bg: '#0a1016', fg: '#e9eff3', mint: '#5ee6b0', amber: '#f2a93b' },
                { key: 'light', label: 'Light', icon: <Sun className="size-4" aria-hidden />, bg: '#efeee7', fg: '#131c22', mint: '#0e8a64', amber: '#8f5606' }
              ] as const
            ).map((t) => {
              const active = settings.theme === t.key
              return (
                <button
                  key={t.key}
                  type="button"
                  aria-pressed={active}
                  onClick={(e) => void applyTheme(t.key, e)}
                  className={cn(
                    'flex items-center gap-3 rounded-lg border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--f-amber)]',
                    active
                      ? 'border-[var(--f-amber)]/60 bg-[var(--f-amber)]/[0.07]'
                      : 'border-[var(--f-line)] hover:border-[var(--f-line-2)]'
                  )}
                >
                  <span className="flex h-14 w-20 shrink-0 flex-col justify-between rounded-md border border-black/20 p-2" style={{ background: t.bg }}>
                    <span className="flex items-center gap-1">
                      <span className="h-1.5 w-5 rounded-full" style={{ background: t.mint }} />
                      <span className="h-1.5 w-3 rounded-full" style={{ background: t.amber }} />
                    </span>
                    <span className="space-y-1">
                      <span className="block h-1 w-full rounded-full opacity-50" style={{ background: t.fg }} />
                      <span className="block h-1 w-2/3 rounded-full opacity-30" style={{ background: t.fg }} />
                    </span>
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--f-ink)]">
                      {t.icon}
                      {t.label}
                    </span>
                    <span className="mt-0.5 block text-[11.5px] text-[var(--f-mute)]">{t.key === 'dark' ? 'Dark slate, mint and amber' : 'Light paper, mint and amber'}</span>
                  </span>
                  {active && <Check className="ml-auto size-4 shrink-0 text-[var(--f-amber)]" aria-hidden />}
                </button>
              )
            })}
          </div>
        </Block>
      </Group>

      <Group title="Text size" hint="Scale the Atlas window larger or smaller. The in-game overlay has its own size in Overlay.">
        <RangeRow
          id="settings-zoom"
          title="Text and interface size"
          hint="Scales the whole Atlas window: text, buttons and tables. It does not change the overlay."
          value={appZoom}
          display={`${Math.round(appZoom * 100)}%`}
          min={APP_ZOOM_MIN}
          max={APP_ZOOM_MAX}
          step={0.05}
          minLabel="50% smallest"
          maxLabel="200% largest"
          onChange={setAppZoom}
          onReset={() => setAppZoom(APP_ZOOM_DEFAULT)}
          resetDisabled={Math.abs(appZoom - APP_ZOOM_DEFAULT) < 0.001}
        />
      </Group>
    </div>
  )

  const dataCategory = (
    <div className="space-y-4">
      <Group title="Default game mode" hint="The mode Atlas opens with each launch. Changing it also switches the current mode now.">
        <Block>
          <div role="group" aria-label="Default game mode" className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)] p-0.5">
            {(['ranked', 'unranked', 'brawl'] as ModeKey[]).map((m) => {
              const active = settings.defaultMode === m
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={active}
                  onClick={() => void save({ defaultMode: m })}
                  className={cn(
                    'f-tab f-display h-9 rounded-md px-3.5 text-[12.5px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--f-amber)]',
                    active && '!bg-[var(--f-amber)]/15 !text-[var(--f-amber)] !shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--f-amber)_45%,transparent)]'
                  )}
                >
                  {MODE_LABELS[m]}
                </button>
              )
            })}
          </div>
          <p className="mt-2.5 text-[11.5px] text-[var(--f-mute)]">Current session mode follows this choice at once.</p>
        </Block>
      </Group>

      <Group title="Cache" hint="Atlas keeps API responses on this PC so pages open fast and stay available without a network.">
        <Block title="Cached API data">
          <div className="flex flex-wrap items-center gap-3">
            <span className="f-num rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)] px-3 py-2 text-[13px] font-semibold text-[var(--f-ink)]">
              {cache ? `${formatBytes(cache.bytes)} in ${cache.files} files` : 'Measuring…'}
            </span>
            <button type="button" onClick={() => void loadCache()} className="f-btn f-btn--quiet">
              <RefreshCw className="size-3.5" aria-hidden /> Refresh size
            </button>
            <button
              type="button"
              onClick={() => setConfirm('clearCache')}
              disabled={busy === 'cache'}
              className="f-btn !border-[var(--f-loss)]/50 !text-[var(--f-loss)] hover:!bg-[var(--f-loss)]/10"
            >
              <Trash2 className="size-3.5" aria-hidden /> Clear cache
            </button>
          </div>
          {cache?.dir && <p className="f-num mt-2 text-[11px] break-all text-[var(--f-mute)]">{cache.dir}</p>}
          <p className="mt-1.5 text-[11.5px] text-[var(--f-mute)]">Clearing the cache does not touch settings, favorites, recents or the linked profile.</p>
        </Block>
      </Group>

      <Group title="Counter data file" hint="Counter items and one-line reasons come from an editable JSON file.">
        <Row title="counter-items.json" hint="Edit the file to change the suggested items. The overlay reloads it when you save.">
          <button type="button" onClick={() => void invoke('counters:reveal')} className="f-btn">
            <FileJson className="size-3.5" aria-hidden /> Open file location
          </button>
        </Row>
      </Group>
    </div>
  )

  const aboutCategory = (
    <div className="space-y-4">
      <section className="f-panel flex flex-wrap items-center gap-4 p-5">
        <LogoMark className="size-12 rounded-xl" />
        <div className="min-w-0 flex-1">
          <h3 className="f-display text-[20px] leading-tight font-bold text-[var(--f-ink)]">Deadlock Atlas</h3>
          <p className="f-num mt-1 text-[12px] text-[var(--f-dim)]">
            Version {version} · Windows x64 · desktop companion
          </p>
        </div>
        <Tag tone="amber">Not affiliated with Valve</Tag>
      </section>

      <Group title="Updates" hint="Atlas asks the public GitHub releases page for the latest version. Nothing is downloaded or installed without you.">
        <Block title="Version">
          {update ? (
            <div role="status" aria-live="polite">
              {update.error ? (
                <p className="text-[12.5px] leading-relaxed text-[var(--f-dim)]">
                  <span className="font-semibold text-[var(--f-loss)]">Could not check.</span> {update.error}
                </p>
              ) : update.hasUpdate && update.latest ? (
                <p className="text-[12.5px] leading-relaxed text-[var(--f-dim)]">
                  <span className="font-semibold text-[var(--f-amber)]">Version {update.latest} is available.</span> You have{' '}
                  {update.current}.
                  {update.publishedAt ? ` Published ${formatDateTime(update.publishedAt)}.` : ''}
                </p>
              ) : (
                <p className="text-[12.5px] leading-relaxed text-[var(--f-dim)]">
                  <span className="font-semibold text-[var(--f-win)]">You are on the latest version</span> ({update.current}). Checked{' '}
                  {timeAgo(update.checkedAt)}.
                </p>
              )}
            </div>
          ) : (
            <p className="text-[12px] text-[var(--f-mute)]">Check the latest published release on GitHub.</p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void checkUpdates()} disabled={busy === 'updates'} className="f-btn f-btn--primary">
              {busy === 'updates' ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Download className="size-3.5" aria-hidden />}
              Check for updates
            </button>
            {update?.url && (
              <button type="button" onClick={() => openExternal(update.url as string)} className="f-btn">
                <ExternalLink className="size-3.5" aria-hidden /> Open release page
              </button>
            )}
            {update && !update.error && !update.hasUpdate && (
              <span className="f-num text-[11.5px] text-[var(--f-mute)]">Latest version: {update.latest}</span>
            )}
          </div>
        </Block>
      </Group>

      <Group title="Logs" hint="A plain text report for support. It holds the app version, connection state, memory use and settings.">
        <Row title="Export logs" hint="Save a diagnostics file to a folder you choose. It contains no passwords or API keys.">
          <button type="button" onClick={() => void exportLogs()} disabled={busy === 'logs'} className="f-btn">
            {busy === 'logs' ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Download className="size-3.5" aria-hidden />}
            Export logs
          </button>
        </Row>
      </Group>

      <Group title="Privacy" hint="What Atlas reads and what stays on this PC.">
        <Block>
          <ul className="space-y-2 text-[12.5px] leading-relaxed text-[var(--f-dim)]">
            <li className="flex gap-2">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[var(--f-win)]" aria-hidden />
              <span>
                Atlas reads public hero, item, match and player data from the community Deadlock API (deadlock-api.com) and Steam,
                plus the local Deadlock console.log when -condebug is on.
              </span>
            </li>
            <li className="flex gap-2">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[var(--f-win)]" aria-hidden />
              <span>It never reads game memory, injects code, hooks the game or automates input.</span>
            </li>
            <li className="flex gap-2">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[var(--f-win)]" aria-hidden />
              <span>Settings, favorites, recent players and the tracked account ID stay on this PC. Nothing is sent to the developer.</span>
            </li>
          </ul>
        </Block>
      </Group>

      <Group title="Trademarks and links">
        <Block title="Independent fan project">
          <p className="max-w-[76ch] text-[12.5px] leading-relaxed text-[var(--f-dim)]">
            Deadlock and all related assets belong to Valve Corporation. Deadlock Atlas is an unofficial fan project, free to
            use, and is not affiliated with Valve or endorsed by Valve.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => openExternal('https://deadlock-api.com')} className="f-btn">
              <ExternalLink className="size-3.5" aria-hidden /> Deadlock API
            </button>
            <button
              type="button"
              onClick={() => openExternal('https://store.steampowered.com/app/1422450/Deadlock/')}
              className="f-btn"
            >
              <ExternalLink className="size-3.5" aria-hidden /> Deadlock on Steam
            </button>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('atlas:open-onboarding'))}
              className="f-btn f-btn--quiet"
            >
              Replay setup tour
            </button>
          </div>
        </Block>
      </Group>
    </div>
  )

  const bodies: Record<CategoryId, ReactNode> = {
    overlay: overlayCategory,
    connection: connectionCategory,
    performance: performanceCategory,
    general: generalCategory,
    appearance: appearanceCategory,
    data: dataCategory,
    about: aboutCategory
  }

  const activeDef = CATEGORIES.find((c) => c.id === category) ?? CATEGORIES[0]

  return (
    <FieldPage>
      <div className="mx-auto max-w-[1120px] pb-10">
        {/* header */}
        <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 border-b border-[var(--f-line)] pb-5">
          <div className="min-w-0 max-w-[64ch]">
            <p className="f-kicker inline-flex items-center gap-2 text-[var(--f-win)]">
              <span className="size-1.5 rounded-full bg-[var(--f-win)]" aria-hidden /> Settings
            </p>
            <h1 className="f-display mt-2 text-[30px] leading-[1.05] font-bold tracking-tight text-[var(--f-ink)] sm:text-[38px]">
              Atlas settings<span className="text-[var(--f-amber)]">.</span>
            </h1>
            <p className="mt-2 text-[13px] leading-relaxed text-[var(--f-dim)]">
              Control the overlay, the game connection, performance and appearance. Every change saves at once to this PC.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div role="status" aria-live="polite" className="min-h-8">
              {saveState.kind === 'saving' && (
                <span className="f-num inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--f-line)] bg-[var(--f-panel)] px-2.5 text-[12px] text-[var(--f-dim)]">
                  <Loader2 className="size-3.5 animate-spin text-[var(--f-amber)]" aria-hidden /> Saving…
                </span>
              )}
              {saveState.kind === 'saved' && (
                <span className="f-num inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--f-win)]/40 bg-[var(--f-win)]/10 px-2.5 text-[12px] font-semibold text-[var(--f-win)]">
                  <Check className="size-3.5" aria-hidden /> Saved
                </span>
              )}
              {saveState.kind === 'error' && (
                <span
                  role="alert"
                  className="f-num inline-flex min-h-8 max-w-[360px] items-center gap-1.5 rounded-lg border border-[var(--f-loss)]/40 bg-[var(--f-loss)]/10 px-2.5 py-1 text-[11.5px] leading-snug font-semibold text-[var(--f-loss)]"
                >
                  <AlertTriangle className="size-3.5 shrink-0" aria-hidden /> {saveState.message ?? 'Could not save.'}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setConfirm('resetAll')}
              disabled={busy === 'reset'}
              className="f-btn !border-[var(--f-loss)]/50 !text-[var(--f-loss)] hover:!bg-[var(--f-loss)]/10"
            >
              <RotateCcw className="size-3.5" aria-hidden /> Reset to defaults
            </button>
          </div>
        </header>

        {/* search */}
        <div className="mb-5">
          <label className="f-field !h-11 max-w-[560px]">
            <Search className="size-4 shrink-0 text-[var(--f-amber)]" aria-hidden />
            <input
              ref={searchRef}
              id="settings-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault()
                  setQuery('')
                } else if (e.key === 'Enter' && matched.length > 0) {
                  e.preventDefault()
                  selectCategory(matched[0].id)
                  setQuery('')
                }
              }}
              placeholder="Search settings, e.g. overlay, log file, theme, notifications..."
              aria-label="Search settings"
              spellCheck={false}
              className="f-input flex-1"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} className="f-btn f-btn--quiet !h-7 !px-2 text-[11.5px]" aria-label="Clear settings search">
                Esc
              </button>
            )}
          </label>
          <p className="f-num mt-2 text-[11.5px] text-[var(--f-mute)]">
            Press <span className="rounded border border-[var(--f-line-2)] px-1">/</span> to search · Enter opens the first match · Esc
            clears
          </p>
        </div>

        <div className="grid items-start gap-5 lg:grid-cols-[226px_minmax(0,1fr)]">
          {/* category list */}
          <nav
            aria-label="Settings categories"
            onKeyDown={onNavKey}
            className="f-panel sticky top-0 z-10 flex gap-1 overflow-x-auto p-2 lg:flex-col lg:overflow-visible"
          >
            {CATEGORIES.map((c) => {
              const active = !q && category === c.id
              const hit = q && matched.some((m) => m.id === c.id)
              return (
                <button
                  key={c.id}
                  id={`settings-cat-${c.id}`}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  aria-pressed={active}
                  onClick={() => {
                    selectCategory(c.id)
                    if (query) setQuery('')
                  }}
                  className={cn(
                    'f-tab f-display flex h-10 shrink-0 items-center gap-2.5 rounded-lg px-3 text-left text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--f-amber)] lg:w-full',
                    active && '!bg-[var(--f-panel-2)] !text-[var(--f-ink)] !shadow-[inset_0_0_0_1px_var(--f-line-2)]',
                    q && !hit && 'opacity-40',
                    hit && '!text-[var(--f-amber)]'
                  )}
                >
                  <span className={cn('shrink-0', active ? 'text-[var(--f-amber)]' : 'text-[var(--f-dim)]')}>{c.icon}</span>
                  <span className="truncate">{c.label}</span>
                  {active && <ChevronRight className="ml-auto hidden size-3.5 shrink-0 text-[var(--f-mute)] lg:block" aria-hidden />}
                </button>
              )
            })}
            <p className="f-num mt-1 hidden px-3 pt-2 text-[11px] leading-relaxed text-[var(--f-mute)] lg:block">
              Arrow keys move through categories. Every control is reachable with Tab.
            </p>
          </nav>

          {/* settings pane */}
          <div className="min-w-0">
            {q ? (
              matched.length === 0 ? (
                <div className="f-panel px-5 py-10 text-center">
                  <span className="mx-auto flex size-10 items-center justify-center rounded-lg border border-[var(--f-line)] text-[var(--f-dim)]">
                    <Search className="size-4" aria-hidden />
                  </span>
                  <p className="f-display mt-3 text-[16px] font-semibold text-[var(--f-ink)]">No settings match "{query.trim()}"</p>
                  <p className="mx-auto mt-1 max-w-[46ch] text-[12px] leading-relaxed text-[var(--f-dim)]">
                    Try a word like overlay, hotkey, size, opacity, log, memory, theme, mode, cache or updates.
                  </p>
                  <button type="button" onClick={() => setQuery('')} className="f-btn mt-4">
                    Clear search
                  </button>
                </div>
              ) : (
                <div className="space-y-6">
                  <p className="f-num text-[12px] text-[var(--f-dim)]">
                    {matched.length} {matched.length === 1 ? 'category matches' : 'categories match'} "{query.trim()}"
                  </p>
                  {matched.map((c) => (
                    <section key={c.id} aria-labelledby={`settings-group-${c.id}`}>
                      <h2 id={`settings-group-${c.id}`} className="f-display mb-2.5 flex items-center gap-2 text-[20px] font-bold tracking-tight text-[var(--f-ink)]">
                        <span className="text-[var(--f-amber)]">{c.icon}</span>
                        {c.label}
                      </h2>
                      {bodies[c.id]}
                    </section>
                  ))}
                  <p className="text-[11.5px] text-[var(--f-mute)]">
                    The search looks at category names, not at every line inside a category. Open a category to see all its controls.
                  </p>
                </div>
              )
            ) : (
              <section aria-labelledby="settings-pane-title">
                <h2 id="settings-pane-title" className="f-display mb-3.5 flex items-center gap-2.5 text-[22px] font-bold tracking-tight text-[var(--f-ink)]">
                  <span className="grid size-9 place-items-center rounded-lg border border-[var(--f-line)] text-[var(--f-amber)]">
                    {activeDef.icon}
                  </span>
                  {activeDef.label}
                </h2>
                {bodies[category]}
              </section>
            )}
          </div>
        </div>
      </div>

      {confirm && (
        <ConfirmDialog
          title={confirmContent[confirm].title}
          message={confirmContent[confirm].message}
          confirmLabel={confirmContent[confirm].confirmLabel}
          destructive={confirmContent[confirm].destructive}
          busy={busy === confirm}
          onCancel={() => {
            if (!busy) setConfirm(null)
          }}
          onConfirm={() => {
            const kind = confirm
            const run =
              kind === 'unlink'
                ? unlinkSteam
                : kind === 'resetPosition'
                  ? resetPosition
                  : kind === 'clearCache'
                    ? clearCache
                    : resetAll
            void run().finally(() => setConfirm(null))
          }}
        />
      )}
    </FieldPage>
  )
}

type Live = ReturnType<typeof useAtlas>['live']
