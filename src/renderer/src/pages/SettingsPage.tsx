import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  BellRing,
  Check,
  ExternalLink,
  Eye,
  FileJson,
  Keyboard,
  Monitor,
  Moon,
  Move,
  Palette,
  Play,
  Power,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  Sun,
  UserRound
} from 'lucide-react'
import { clamp, initials } from '@shared/format'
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
  OVERLAY_MAX_OPACITY,
  OVERLAY_MIN_OPACITY,
  OVERLAY_OVERSCALE_DEFAULT,
  OVERLAY_OVERSCALE_MAX,
  OVERLAY_OVERSCALE_MIN,
  OVERLAY_SCALE_MAX,
  OVERLAY_SCALE_MIN,
  OVERLAY_TEXT_MAX,
  OVERLAY_TEXT_MIN,
  type ApiResult
} from '@shared/types'
import { invoke, on, openExternal } from '@/lib/bridge'
import {
  requestDemoOverlay,
  resetOverlayPosition,
  stopDemoOverlay,
  toggleOverlay
} from '@/lib/data'
import { navigate } from '@/lib/router'
import { useAtlas } from '@/state/AtlasContext'
import { cn, errorMessage } from '@/lib/utils'
import { Button } from '@/components/ui/Button'
import { Switch } from '@/components/ui/Switch'
import { LogoMark } from '@/components/Logo'
import { useToast } from '@/components/ui/Toast'

const HOTKEY_PRESETS = [
  { label: 'Ctrl+Shift+O', toggle: 'CommandOrControl+Shift+O' },
  { label: 'Alt+O', toggle: 'Alt+O' },
  { label: 'Ctrl+F9', toggle: 'CommandOrControl+F9' }
]

const KEY_RE = /^(F([1-9]|1[0-9]|2[0-4])|[A-Za-z0-9]|Space|Tab|Delete|Insert|Home|End|PageUp|PageDown|Up|Down|Left|Right|PrintScreen)$/

function validateAccel(raw: string): string | null {
  const value = raw.trim()
  if (!value) return 'Enter a shortcut, e.g. CommandOrControl+Shift+O'
  const parts = value.split('+').map((p) => p.trim()).filter(Boolean)
  if (parts.length < 2) return 'Include at least one modifier plus a key, e.g. CommandOrControl+Shift+O'
  const key = parts[parts.length - 1]
  const mods = parts.slice(0, -1).map((m) => m.toLowerCase())
  const validMods = new Set(['commandorcontrol', 'command', 'cmd', 'control', 'ctrl', 'alt', 'option', 'shift', 'super', 'meta'])
  if (!mods.every((m) => validMods.has(m))) return `Unknown modifier “${parts.find((p) => !validMods.has(p.toLowerCase()))}”`
  if (!KEY_RE.test(key)) return `Unsupported key “${key}”. Use A to Z, 0 to 9, F1 to F24 or names like Space, Tab, Delete`
  return null
}

function prettyHotkey(accel: string): string {
  return accel.replace(/CommandOrControl/gi, 'Ctrl').replace(/\+/g, ' ')
}

export function SettingsPage(): ReactNode {
  const { settings, updateSettings, clearAccount, hotkeyErrors, live, refreshLive, version } = useAtlas()
  const toast = useToast()

  const [toggleKey, setToggleKey] = useState(settings.hotkeys.toggle)
  const [savingKeys, setSavingKeys] = useState(false)
  const [opacity, setOpacity] = useState(settings.overlay.opacity)
  const [scale, setScale] = useState(settings.overlay.scale)
  const [popupText, setPopupText] = useState(settings.overlay.textScale)
  const [appZoom, setAppZoom] = useState(settings.appZoom)
  const [popupOverscale, setPopupOverscale] = useState(settings.overlay.overscale)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [heroQuery, setHeroQuery] = useState('')
  const manualHeroes = settings.overlay.panel.selectedHeroes
  const manualFull = manualHeroes.length >= MAX_ENEMY_PICKS
  const [counterData, setCounterData] = useState<CounterItemsData>(COUNTER_ITEMS)
  const heroMatches = useMemo(() => searchCounterHeroes(heroQuery, counterData), [heroQuery, counterData])
  const toggleManualHero = (hero: string): void => {
    const selectedHeroes = manualHeroes.includes(hero)
      ? manualHeroes.filter((h) => h !== hero)
      : normalizeEnemySelection([...manualHeroes, hero], counterData)
    void updateSettings({ overlay: { panel: { selectedHeroes } } })
  }

  // Keep the picks here in sync with the editable counter-items.json file.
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

  useEffect(() => {
    setToggleKey(settings.hotkeys.toggle)
  }, [settings.hotkeys.toggle])

  useEffect(() => {
    setOpacity(settings.overlay.opacity)
  }, [settings.overlay.opacity])

  useEffect(() => {
    setScale(settings.overlay.scale)
  }, [settings.overlay.scale])

  useEffect(() => {
    setPopupText(settings.overlay.textScale)
  }, [settings.overlay.textScale])

  useEffect(() => {
    setAppZoom(settings.appZoom)
  }, [settings.appZoom])

  useEffect(() => {
    setPopupOverscale(settings.overlay.overscale)
  }, [settings.overlay.overscale])

  const toggleError = validateAccel(toggleKey)
  const keysDirty = toggleKey !== settings.hotkeys.toggle

  const commitOpacity = (value: number): void => {
    const next = clamp(value, OVERLAY_MIN_OPACITY, OVERLAY_MAX_OPACITY)
    if (Math.abs(next - settings.overlay.opacity) < 0.001) return
    void updateSettings({ overlay: { opacity: next } })
  }

  const commitScale = (value: number): void => {
    const next = Math.round(clamp(value, OVERLAY_SCALE_MIN, OVERLAY_SCALE_MAX) * 100) / 100
    if (Math.abs(next - settings.overlay.scale) < 0.001) return
    void updateSettings({ overlay: { scale: next } })
  }

  const commitPopupText = (value: number): void => {
    const next = Math.round(clamp(value, OVERLAY_TEXT_MIN, OVERLAY_TEXT_MAX) * 100) / 100
    if (Math.abs(next - settings.overlay.textScale) < 0.001) return
    void updateSettings({ overlay: { textScale: next } })
  }

  const commitAppZoom = (value: number): void => {
    const next = Math.round(clamp(value, APP_ZOOM_MIN, APP_ZOOM_MAX) * 100) / 100
    if (Math.abs(next - settings.appZoom) < 0.001) return
    void updateSettings({ appZoom: next })
  }

  const commitPopupOverscale = (value: number): void => {
    const next = Math.round(clamp(value, OVERLAY_OVERSCALE_MIN, OVERLAY_OVERSCALE_MAX) * 100) / 100
    if (Math.abs(next - settings.overlay.overscale) < 0.001) return
    void updateSettings({ overlay: { overscale: next } })
  }

  const saveHotkeys = async (): Promise<void> => {
    if (toggleError) {
      toast.error('Check your shortcut', toggleError)
      return
    }
    setSavingKeys(true)
    const res = await updateSettings({ hotkeys: { toggle: toggleKey.trim() } })
    setSavingKeys(false)
    if (!res) {
      toast.error('Could not save shortcuts')
      return
    }
    if (res.hotkeyErrors.length > 0) {
      toast.error('Some shortcuts could not be registered', `${res.hotkeyErrors.join(', ')} is probably in use by another app. Try a different combo.`)
    } else {
      toast.success('Shortcut updated', `Show / hide overlay: ${prettyHotkey(toggleKey)}`)
    }
  }

  const applyPreset = (toggle: string): void => {
    setToggleKey(toggle)
  }

  const toggleOverlayVisible = async (): Promise<void> => {
    try {
      await toggleOverlay()
      toast.info('Overlay visibility toggled')
    } catch (err) {
      toast.error('Overlay action failed', errorMessage(err))
    }
  }

  const runDemo = async (): Promise<void> => {
    setBusyAction('demo')
    try {
      if (live.demo) {
        await stopDemoOverlay()
        toast.info('Demo overlay stopped')
      } else {
        await requestDemoOverlay()
        toast.info('Demo overlay launched', 'Press Ctrl+Shift+O (or your toggle shortcut) to dismiss it.')
      }
    } catch (err) {
      toast.error('Overlay action failed', errorMessage(err))
    } finally {
      setBusyAction(null)
    }
  }

  const tracked = Boolean(settings.accountId)

  return (
    <div className="mx-auto max-w-[1040px]">
      <div className="mb-6">
        <h1 className="font-display text-[28px] leading-tight font-bold tracking-tight text-foreground sm:text-[32px]">
          Settings
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Control who Atlas tracks, how the live overlay behaves in-game, and which shortcuts bring it up. Changes are saved
          instantly to this machine.
        </p>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {/* ------------------------------------------------------- account */}
        <SettingsCard icon={<UserRound className="size-4" />} title="Tracked account" description="The Steam account Atlas watches in the live match feed.">
          {settings.accountId ? (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-foreground/[0.07] bg-foreground/[0.02] p-3.5">
              {settings.accountAvatar ? (
                <img
                  src={settings.accountAvatar}
                  alt=""
                  className="size-12 rounded-full border border-foreground/10 object-cover"
                  draggable={false}
                />
              ) : (
                <span className="grid size-12 place-items-center rounded-full bg-primary/12 font-display text-sm font-bold text-primary">
                  {initials(settings.accountName)}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-foreground">{settings.accountName ?? 'Player'}</p>
                <p className="text-[11.5px] text-muted-foreground tabular-nums">Account ID {settings.accountId}</p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => navigate(`/players/${settings.accountId}`)}>
                Open profile
              </Button>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-primary/25 bg-primary/[0.04] p-4">
              <p className="text-xs font-medium text-foreground">No account connected</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                Connect your Steam account once and Atlas will detect when you load into a match.
              </p>
              <Button
                variant="primary"
                size="sm"
                className="mt-3"
                icon={<Radio className="size-3.5" />}
                onClick={() => navigate('/find')}
              >
                Find your profile
              </Button>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => navigate('/find')}>
              {settings.accountId ? 'Change player' : 'Player lookup'}
            </Button>
            {settings.accountId && (
              <Button
                variant="danger"
                size="sm"
                onClick={async () => {
                  await clearAccount()
                  toast.info('Stopped tracking', 'The overlay will no longer react to this account.')
                }}
              >
                Stop tracking
              </Button>
            )}
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
            Atlas only stores your account ID, name and avatar locally. It never asks for Steam credentials and never writes to
            your account.
          </p>
        </SettingsCard>

        {/* ------------------------------------------------------- hotkeys */}
        <SettingsCard icon={<Keyboard className="size-4" />} title="Shortcuts" description="Global shortcuts that work while Deadlock is focused.">
          <div className="space-y-3">
            <HotkeyField
              label="Show / hide overlay"
              value={toggleKey}
              onChange={setToggleKey}
              error={keysDirty ? toggleError : null}
              placeholder="CommandOrControl+Shift+O"
            />
          </div>

          {hotkeyErrors.length > 0 && !keysDirty && (
            <div className="mt-3 rounded-xl border border-danger/25 bg-danger/[0.07] px-3 py-2.5 text-[11.5px] leading-relaxed text-danger">
              <span className="font-semibold">Could not register:</span> {hotkeyErrors.join(', ')}. Another app may already
              own that combo. Pick a different one and save.
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              loading={savingKeys}
              disabled={!keysDirty || Boolean(toggleError)}
              icon={<Check className="size-3.5" />}
              onClick={() => void saveHotkeys()}
            >
              Save shortcuts
            </Button>
            {keysDirty && (
              <Button
                variant="ghost"
                size="sm"
                icon={<RotateCcw className="size-3.5" />}
                onClick={() => {
                  setToggleKey(settings.hotkeys.toggle)
                }}
              >
                Discard
              </Button>
            )}
          </div>

          <div className="mt-4">
            <p className="mb-1.5 text-label">Presets</p>
            <div className="flex flex-wrap gap-1.5">
              {HOTKEY_PRESETS.map((p) => (
                <button
                  key={p.label}
                  onClick={() => applyPreset(p.toggle)}
                  className={cn(
                    'rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors',
                    toggleKey === p.toggle
                      ? 'border-primary/30 bg-primary/12 text-primary'
                      : 'border-foreground/10 text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground'
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <p className="mt-3 text-[11.5px] leading-relaxed text-muted-foreground">
            Format: modifiers joined with +, ending in one key. Use <span className="font-medium text-foreground/85">CommandOrControl</span>{' '}
            for Ctrl on Windows. Example: <span className="font-medium text-foreground/85">CommandOrControl+Shift+O</span>.
          </p>
        </SettingsCard>

        {/* ------------------------------------------------- live overlay */}
        <SettingsCard
          icon={<Sparkles className="size-4" />}
          title="Counter overlay"
          description="The Atlas counter panel: pick enemy heroes, see the best items for the team and the picks for each enemy. Drag it by its header."
          className="lg:col-span-2"
        >
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3">
              <ToggleRow
                title="Enable automatic overlay"
                description="Shows the counter panel while a match is active and hides it when the match ends."
                checked={settings.overlay.enabled}
                onChange={(v) => void updateSettings({ overlay: { enabled: v } })}
              />
              <ToggleRow
                title="Pause live tracking"
                description="Stops polling the active match feed entirely. Nothing appears on screen while paused."
                checked={settings.paused}
                onChange={(v) => void updateSettings({ paused: v })}
              />

              <div className="rounded-2xl border border-foreground/[0.07] bg-foreground/[0.02] p-3.5">
                <p className="text-[13px] font-medium text-foreground">Move & reset</p>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
                  Drag the overlay by its header. The position is saved between sessions. The panel opens without taking focus
                  from your game.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<Eye className="size-3.5" />}
                    onClick={() => void toggleOverlayVisible()}
                  >
                    Show / hide overlay
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Move className="size-3.5" />}
                    onClick={async () => {
                      await resetOverlayPosition()
                      toast.info('Overlay position reset', 'It is back at the top-centre of your primary display.')
                    }}
                  >
                    Reset position
                  </Button>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="rounded-2xl border border-foreground/[0.07] bg-foreground/[0.02] p-3.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="popup-text-range" className="text-[13px] font-medium text-foreground">
                    Popup text size
                  </label>
                  <span className="font-mono text-xs font-semibold text-primary">{Math.round(popupText * 100)}%</span>
                </div>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
                  Makes the text and controls inside the popup larger or smaller. The popup keeps the size set by Overlay
                  scale.
                </p>
                <input
                  id="popup-text-range"
                  type="range"
                  min={OVERLAY_TEXT_MIN}
                  max={OVERLAY_TEXT_MAX}
                  step={0.02}
                  value={popupText}
                  onChange={(e) => setPopupText(Number(e.target.value))}
                  onPointerUp={() => commitPopupText(popupText)}
                  onKeyUp={() => commitPopupText(popupText)}
                  onBlur={() => commitPopupText(popupText)}
                  className="atlas-range mt-3 w-full"
                  style={{
                    ['--fill' as string]: `${((popupText - OVERLAY_TEXT_MIN) / (OVERLAY_TEXT_MAX - OVERLAY_TEXT_MIN)) * 100}%`
                  }}
                  aria-label="Popup text size"
                />
                <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground/80">
                  <span>80% small</span>
                  <span>200% large</span>
                </div>
              </div>

              <div className="rounded-2xl border border-foreground/[0.07] bg-foreground/[0.02] p-3.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="scale-range" className="text-[13px] font-medium text-foreground">
                    Overlay scale
                  </label>
                  <span className="font-mono text-xs font-semibold text-primary">{Math.round(scale * 100)}%</span>
                </div>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
                  The panel is 640 px wide at 100%. The default is 50%. Set its footprint from 5% (smallest) to 100%;
                  the window fits the panel as it grows or shrinks with your picks.
                </p>
                <input
                  id="scale-range"
                  type="range"
                  min={OVERLAY_SCALE_MIN}
                  max={OVERLAY_SCALE_MAX}
                  step={0.05}
                  value={scale}
                  onChange={(e) => setScale(Number(e.target.value))}
                  onPointerUp={() => commitScale(scale)}
                  onKeyUp={() => commitScale(scale)}
                  onBlur={() => commitScale(scale)}
                  className="atlas-range mt-3 w-full"
                  style={{
                    ['--fill' as string]: `${((scale - OVERLAY_SCALE_MIN) / (OVERLAY_SCALE_MAX - OVERLAY_SCALE_MIN)) * 100}%`
                  }}
                  aria-label="Overlay scale"
                />
                <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground/80">
                  <span>5% smallest</span>
                  <span>100% full</span>
                </div>
              </div>

              <div className="rounded-2xl border border-foreground/[0.07] bg-foreground/[0.02] p-3.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="opacity-range" className="text-[13px] font-medium text-foreground">
                    Overlay opacity
                  </label>
                  <span className="font-mono text-xs font-semibold text-primary">{Math.round(opacity * 100)}%</span>
                </div>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
                  Lower it to keep the HUD subtle over bright scenes.
                </p>
                <input
                  id="opacity-range"
                  type="range"
                  min={OVERLAY_MIN_OPACITY}
                  max={OVERLAY_MAX_OPACITY}
                  step={0.05}
                  value={opacity}
                  onChange={(e) => setOpacity(Number(e.target.value))}
                  onPointerUp={() => commitOpacity(opacity)}
                  onKeyUp={() => commitOpacity(opacity)}
                  onBlur={() => commitOpacity(opacity)}
                  className="atlas-range mt-3 w-full"
                  style={{
                    ['--fill' as string]: `${((opacity - OVERLAY_MIN_OPACITY) / (OVERLAY_MAX_OPACITY - OVERLAY_MIN_OPACITY)) * 100}%`
                  }}
                  aria-label="Overlay opacity"
                />
                <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground/80">
                  <span>20% subtle</span>
                  <span>100% solid</span>
                </div>
              </div>

              <div className="rounded-2xl border border-foreground/[0.07] bg-foreground/[0.02] p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[13px] font-medium text-foreground">Active match polling</p>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
                      How often Atlas checks the game log and the live feed. Lineups refresh about every 30 seconds.
                    </p>
                  </div>
                  <select
                    value={settings.pollIntervalMs}
                    onChange={(e) => void updateSettings({ pollIntervalMs: Number(e.target.value) })}
                    className="atlas-select h-9 shrink-0 rounded-lg border border-foreground/10 bg-foreground/[0.03] pr-8 pl-2.5 text-xs font-medium text-foreground outline-none focus:border-primary/50"
                    aria-label="Polling interval"
                  >
                    <option value={15000}>Every 15s</option>
                    <option value={30000}>Every 30s</option>
                    <option value={60000}>Every 60s</option>
                    <option value={120000}>Every 2 min</option>
                  </select>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    loading={busyAction === 'demo'}
                    icon={live.demo ? <Square className="size-3.5" /> : <Play className="size-3.5" />}
                    onClick={() => void runDemo()}
                  >
                    {live.demo ? 'Stop demo overlay' : 'Test overlay (demo match)'}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<Eye className="size-3.5" />}
                    onClick={() => void toggleOverlayVisible()}
                  >
                    Toggle visibility
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<RefreshCw className="size-3.5" />}
                    onClick={async () => {
                      await refreshLive()
                      toast.info('Live status checked')
                    }}
                  >
                    Check feed now
                  </Button>
                </div>
              </div>

              <div className="rounded-2xl border border-foreground/[0.07] bg-foreground/[0.02] p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[13px] font-medium text-foreground">Enemy picks (same as the overlay)</p>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
                      Pick up to {MAX_ENEMY_PICKS} enemies here or in the overlay header. Both stay in sync, and the overlay
                      never guesses a hero.
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                    {manualHeroes.length}/{MAX_ENEMY_PICKS}
                  </span>
                </div>
                <input
                  type="search"
                  value={heroQuery}
                  onChange={(e) => setHeroQuery(e.target.value)}
                  placeholder="Search heroes"
                  aria-label="Search fallback heroes"
                  spellCheck={false}
                  className="mt-2.5 h-8 w-full rounded-lg border border-foreground/10 bg-foreground/[0.03] px-2.5 text-[12px] text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-primary/50"
                />
                <div className="scroll-slim mt-2 grid max-h-[104px] grid-cols-3 gap-1 overflow-y-auto pr-1">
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
                          'truncate rounded-md border px-1.5 py-1 text-left text-[11px] leading-tight font-medium',
                          selected
                            ? 'border-primary/60 bg-primary/15 text-primary'
                            : 'border-foreground/10 text-foreground hover:border-foreground/25 hover:bg-foreground/[0.05]',
                          !selected && manualFull && 'cursor-not-allowed opacity-35'
                        )}
                      >
                        {hero}
                      </button>
                    )
                  })}
                  {heroMatches.length === 0 && (
                    <p className="col-span-3 px-1 py-1.5 text-[11px] text-muted-foreground">No heroes match “{heroQuery}”.</p>
                  )}
                </div>
                {manualHeroes.length > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="mt-2"
                    onClick={() => void updateSettings({ overlay: { panel: { selectedHeroes: [] } } })}
                  >
                    Clear picks
                  </Button>
                )}
              </div>

              <div className="rounded-2xl border border-foreground/[0.07] bg-foreground/[0.02] p-3.5">
                <p className="text-[13px] font-medium text-foreground">Counter data file</p>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
                  Heroes, counter items and one-line reasons come from a local JSON file you can edit. The overlay reloads
                  it when you save.
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  icon={<FileJson className="size-3.5" />}
                  onClick={() => void invoke('counters:reveal')}
                >
                  Open counter-items.json
                </Button>
              </div>

              <div className="flex items-start gap-3 rounded-2xl border border-accent/20 bg-accent/[0.05] p-3.5">
                <Monitor className="mt-0.5 size-4 shrink-0 text-accent" />
                <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                  <span className="font-medium text-foreground">Use Borderless Windowed.</span> Deadlock in exclusive
                  fullscreen hides every overlay. Drag the panel by its header to move it away from your view.
                </p>
              </div>
            </div>
          </div>
        </SettingsCard>

        {/* ------------------------------------------------------ appearance */}
        <SettingsCard icon={<Palette className="size-4" />} title="Application Settings" description="Theme, overscaling and how Atlas behaves when you close the window.">
          <div className="rounded-2xl border border-foreground/[0.07] bg-foreground/[0.02] p-3.5">
            <p className="text-[13px] font-medium text-foreground">Theme</p>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5">
              {(
                [
                  { key: 'dark', label: 'Midnight', icon: <Moon className="size-4" />, bg: '#070a10', fg: '#e9eef5', accent: '#5ee6b0' },
                  { key: 'light', label: 'Daybreak', icon: <Sun className="size-4" />, bg: '#f2f4ef', fg: '#0c141c', accent: '#0e8a64' }
                ] as const
              ).map((t) => {
                const active = settings.theme === t.key
                return (
                  <button
                    key={t.key}
                    onClick={() => void updateSettings({ theme: t.key })}
                    className={cn(
                      'flex items-center gap-3 rounded-xl border p-2.5 text-left transition-colors',
                      active ? 'border-primary/50 bg-primary/[0.08]' : 'border-foreground/10 hover:border-foreground/25'
                    )}
                    aria-pressed={active}
                  >
                    <span
                      className="flex h-11 w-14 shrink-0 flex-col justify-between rounded-lg border border-black/10 p-1.5"
                      style={{ background: t.bg }}
                    >
                      <span className="h-1.5 w-6 rounded-full" style={{ background: t.accent }} />
                      <span className="space-y-0.5">
                        <span className="block h-1 w-full rounded-full opacity-50" style={{ background: t.fg }} />
                        <span className="block h-1 w-2/3 rounded-full opacity-30" style={{ background: t.fg }} />
                      </span>
                    </span>
                    <span className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                      {t.icon}
                      {t.label}
                      {active && <Check className="ml-auto size-3.5 text-primary" />}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="mt-3 rounded-2xl border border-foreground/[0.07] bg-foreground/[0.02] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="app-zoom-range" className="text-[13px] font-medium text-foreground">
                Application Overscaling
              </label>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-primary">{Math.round(appZoom * 100)}%</span>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={Math.abs(appZoom - APP_ZOOM_DEFAULT) < 0.001}
                  onClick={() => {
                    setAppZoom(APP_ZOOM_DEFAULT)
                    commitAppZoom(APP_ZOOM_DEFAULT)
                  }}
                >
                  Reset to default
                </Button>
              </div>
            </div>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
              Scales the main application window only. It does not change in-game popups or the overlay.
            </p>
            <input
              id="app-zoom-range"
              type="range"
              min={APP_ZOOM_MIN}
              max={APP_ZOOM_MAX}
              step={0.05}
              value={appZoom}
              onChange={(e) => {
                const v = Number(e.target.value)
                setAppZoom(v)
                commitAppZoom(v)
              }}
              onKeyUp={() => commitAppZoom(appZoom)}
              onBlur={() => commitAppZoom(appZoom)}
              className="atlas-range mt-3 w-full"
              style={{
                ['--fill' as string]: `${((appZoom - APP_ZOOM_MIN) / (APP_ZOOM_MAX - APP_ZOOM_MIN)) * 100}%`
              }}
              aria-label="Application overscaling"
            />
            <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground/80">
              <span>50% smallest</span>
              <span>200% largest</span>
            </div>
          </div>

          <div className="mt-3 rounded-2xl border border-foreground/[0.07] bg-foreground/[0.02] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="popup-overscale-range" className="text-[13px] font-medium text-foreground">
                In-Game Popup Overscaling
              </label>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-primary">{Math.round(popupOverscale * 100)}%</span>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={Math.abs(popupOverscale - OVERLAY_OVERSCALE_DEFAULT) < 0.001}
                  onClick={() => {
                    setPopupOverscale(OVERLAY_OVERSCALE_DEFAULT)
                    commitPopupOverscale(OVERLAY_OVERSCALE_DEFAULT)
                  }}
                >
                  Reset to default
                </Button>
              </div>
            </div>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
              Scales in-game popups and the overlay window only. It does not change the main application.
            </p>
            <input
              id="popup-overscale-range"
              type="range"
              min={OVERLAY_OVERSCALE_MIN}
              max={OVERLAY_OVERSCALE_MAX}
              step={0.05}
              value={popupOverscale}
              onChange={(e) => {
                const v = Number(e.target.value)
                setPopupOverscale(v)
                commitPopupOverscale(v)
              }}
              onKeyUp={() => commitPopupOverscale(popupOverscale)}
              onBlur={() => commitPopupOverscale(popupOverscale)}
              className="atlas-range mt-3 w-full"
              style={{
                ['--fill' as string]: `${((popupOverscale - OVERLAY_OVERSCALE_MIN) / (OVERLAY_OVERSCALE_MAX - OVERLAY_OVERSCALE_MIN)) * 100}%`
              }}
              aria-label="In-game popup overscaling"
            />
            <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground/80">
              <span>50% smallest</span>
              <span>200% largest</span>
            </div>
          </div>

          <div className="mt-3 space-y-3">
            <ToggleRow
              title="Launch at login"
              description="Start Atlas minimised to the tray when Windows starts, so the overlay is always ready."
              checked={settings.launchAtLogin}
              onChange={(v) => {
                void updateSettings({ launchAtLogin: v })
                toast.info(v ? 'Launch at login enabled' : 'Launch at login disabled')
              }}
            />
            <ToggleRow
              title="Minimize to tray on close"
              description="Closing the window keeps Atlas running in the notification area. Quit from the tray menu."
              checked={settings.minimizeToTray}
              onChange={(v) => void updateSettings({ minimizeToTray: v })}
            />
          </div>
        </SettingsCard>

        {/* ----------------------------------------------------------- guide */}
        <SettingsCard icon={<BellRing className="size-4" />} title="Quick guide & tour" description="A refresher on how the live overlay fits into your match.">
          <ul className="space-y-2.5">
            {[
              { k: 'Auto-show', v: 'The counter panel appears while a match is active and hides when the match ends. Ctrl+Shift+O shows or hides it at any time.' },
              { k: 'Move & scale', v: 'Drag the panel by its header. Change the panel scale (5–100%), popup text size (80–200%) and opacity in Settings; the position is saved.' },
              { k: 'Demo mode', v: '“Test overlay” fills the sample roster (Calico, Mina, Yamato) for 90 seconds so you can check the layout.' },
              { k: 'Game log', v: 'Add -condebug to the Deadlock launch options in Steam. Atlas reads the match from Deadlock\'s console.log. For enemy heroes, turn on the Live Scoreboard Bridge in Mod Manager (Stats, Live). No game memory is touched.' }
            ].map((r) => (
              <li key={r.k} className="flex items-start gap-2.5 text-[12px] leading-relaxed">
                <span className="w-[84px] shrink-0 text-label text-primary">{r.k}</span>
                <span className="text-muted-foreground">{r.v}</span>
              </li>
            ))}
          </ul>
          <Button
            variant="secondary"
            size="sm"
            className="mt-4"
            icon={<Sparkles className="size-3.5" />}
            onClick={() => window.dispatchEvent(new CustomEvent('atlas:open-onboarding'))}
          >
            Replay setup tour
          </Button>
        </SettingsCard>

        {/* ----------------------------------------------------------- about */}
        <SettingsCard icon={<ShieldCheck className="size-4" />} title="About Deadlock Atlas" description="Independent fan-made companion. Not affiliated with Valve." className="lg:col-span-2">
          <div className="flex flex-wrap items-start gap-4">
            <div className="flex items-center gap-3">
              <LogoMark className="size-11 rounded-2xl" />
              <div>
                <p className="font-display text-sm font-bold text-foreground">Deadlock Atlas</p>
                <p className="text-[11px] text-muted-foreground">Desktop v{version}, Windows x64</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
              <Button variant="secondary" size="sm" icon={<ExternalLink className="size-3.5" />} onClick={() => openExternal('https://deadlock-api.com')}>
                Deadlock API
              </Button>
              <Button variant="secondary" size="sm" icon={<ExternalLink className="size-3.5" />} onClick={() => openExternal('https://store.steampowered.com/app/1422450/Deadlock/')}>
                Deadlock on Steam
              </Button>
              <Button variant="ghost" size="sm" icon={<Power className="size-3.5" />} onClick={() => void invoke('window:close')}>
                Close to tray
              </Button>
            </div>
          </div>
          <div className="hairline my-4" />
          <div className="grid gap-3 text-[11.5px] leading-relaxed text-muted-foreground sm:grid-cols-3">
            <p>
              <span className="font-medium text-foreground/85">No game access.</span> Atlas never reads game memory, injects
              code, hooks the game process or automates input. It only reads public stats and the public live-match feed.
            </p>
            <p>
              <span className="font-medium text-foreground/85">Community data.</span> Hero, item, build and live-match data
              come from the community-run Deadlock API (deadlock-api.com), with patch notes from Steam&apos;s news feed.
            </p>
            <p>
              <span className="font-medium text-foreground/85">Trademarks.</span> Deadlock and all related assets belong to
              Valve Corporation. This is an unofficial fan project, free to use, not endorsed by Valve.
            </p>
          </div>
        </SettingsCard>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ pieces */

function SettingsCard({
  icon,
  title,
  description,
  children,
  className
}: {
  icon: ReactNode
  title: string
  description: string
  children: ReactNode
  className?: string
}): ReactNode {
  return (
    <section className={cn('rounded-3xl border border-foreground/[0.08] bg-card p-5 sm:p-6', className)}>
      <div className="mb-4">
        <div className="flex items-center gap-2">
          <span className="shrink-0 text-primary">{icon}</span>
          <h2 className="font-display text-[15px] font-semibold tracking-tight text-foreground">{title}</h2>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  )
}

function ToggleRow({
  title,
  description,
  checked,
  onChange
}: {
  title: string
  description: string
  checked: boolean
  onChange: (next: boolean) => void
}): ReactNode {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-foreground/[0.07] bg-foreground/[0.02] p-3.5">
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-foreground">{title}</p>
        <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">{description}</p>
      </div>
      <Switch checked={checked} onChange={onChange} label={title} />
    </div>
  )
}

function HotkeyField({
  label,
  value,
  onChange,
  error,
  placeholder
}: {
  label: string
  value: string
  onChange: (next: string) => void
  error: string | null
  placeholder: string
}): ReactNode {
  return (
    <label className="block">
      <span className="mb-1 flex items-center justify-between text-[11.5px] font-medium text-muted-foreground">
        {label}
        <span className="font-mono text-[10px] text-muted-foreground/70">
          {value ? value.split('+').map((p) => p.trim()).filter(Boolean).join(' + ') : ''}
        </span>
      </span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        className={cn(
          'h-10 w-full rounded-xl border bg-foreground/[0.03] px-3 font-mono text-[12.5px] text-foreground outline-none transition-colors placeholder:text-muted-foreground/50',
          error ? 'border-danger/50 focus:border-danger' : 'border-foreground/10 focus:border-primary/50'
        )}
      />
      {error && <span className="mt-1 block text-[11px] text-danger">{error}</span>}
    </label>
  )
}
