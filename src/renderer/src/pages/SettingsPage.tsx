import { useEffect, useState, type ReactNode } from 'react'
import {
  BellRing,
  Check,
  ExternalLink,
  Eye,
  Keyboard,
  Lock,
  LockOpen,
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
import { invoke, openExternal } from '@/lib/bridge'
import { requestDemoOverlay, resetOverlayPosition, stopDemoOverlay, toggleOverlay } from '@/lib/data'
import { navigate } from '@/lib/router'
import { useAtlas } from '@/state/AtlasContext'
import { cn, errorMessage } from '@/lib/utils'
import { Badge, Kbd } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Switch } from '@/components/ui/Switch'
import { LogoMark } from '@/components/Logo'
import { useToast } from '@/components/ui/Toast'

const HOTKEY_PRESETS = [
  { label: 'Ctrl+Shift+O / Ctrl+Shift+L', toggle: 'CommandOrControl+Shift+O', lock: 'CommandOrControl+Shift+L' },
  { label: 'Alt+O / Alt+L', toggle: 'Alt+O', lock: 'Alt+L' },
  { label: 'Ctrl+F9 / Ctrl+F10', toggle: 'CommandOrControl+F9', lock: 'CommandOrControl+F10' }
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
  const [lockKey, setLockKey] = useState(settings.hotkeys.lock)
  const [savingKeys, setSavingKeys] = useState(false)
  const [opacity, setOpacity] = useState(settings.overlay.opacity)
  const [busyAction, setBusyAction] = useState<string | null>(null)

  useEffect(() => {
    setToggleKey(settings.hotkeys.toggle)
    setLockKey(settings.hotkeys.lock)
  }, [settings.hotkeys.toggle, settings.hotkeys.lock])

  useEffect(() => {
    setOpacity(settings.overlay.opacity)
  }, [settings.overlay.opacity])

  const toggleError = validateAccel(toggleKey)
  const lockError = validateAccel(lockKey)
  const keysDirty = toggleKey !== settings.hotkeys.toggle || lockKey !== settings.hotkeys.lock
  const keysConflict = toggleKey.trim().toLowerCase() === lockKey.trim().toLowerCase() && toggleKey.trim() !== ''

  const commitOpacity = (value: number): void => {
    const next = clamp(value, 0.5, 1)
    if (Math.abs(next - settings.overlay.opacity) < 0.001) return
    void updateSettings({ overlay: { opacity: next } })
  }

  const saveHotkeys = async (): Promise<void> => {
    if (toggleError || lockError || keysConflict) {
      toast.error('Check your shortcuts', keysConflict ? 'Toggle and lock cannot share the same shortcut.' : (toggleError ?? lockError ?? undefined))
      return
    }
    setSavingKeys(true)
    const res = await updateSettings({ hotkeys: { toggle: toggleKey.trim(), lock: lockKey.trim() } })
    setSavingKeys(false)
    if (!res) {
      toast.error('Could not save shortcuts')
      return
    }
    if (res.hotkeyErrors.length > 0) {
      toast.error('Some shortcuts could not be registered', `${res.hotkeyErrors.join(', ')} is probably in use by another app. Try a different combo.`)
    } else {
      toast.success('Shortcuts updated', `Toggle: ${prettyHotkey(toggleKey)}, lock: ${prettyHotkey(lockKey)}`)
    }
  }

  const applyPreset = (toggle: string, lock: string): void => {
    setToggleKey(toggle)
    setLockKey(lock)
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

  const locked = settings.overlay.locked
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
            <HotkeyField
              label="Unlock / lock overlay position"
              value={lockKey}
              onChange={setLockKey}
              error={keysDirty ? (keysConflict ? 'Already used by the toggle shortcut' : lockError) : null}
              placeholder="CommandOrControl+Shift+L"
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
              disabled={!keysDirty || Boolean(toggleError) || Boolean(lockError) || keysConflict}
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
                  setLockKey(settings.hotkeys.lock)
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
                  onClick={() => applyPreset(p.toggle, p.lock)}
                  className={cn(
                    'rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors',
                    toggleKey === p.toggle && lockKey === p.lock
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
          title="Live overlay"
          description="The counter sheet that sits above Deadlock while you're in a match."
          className="lg:col-span-2"
        >
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3">
              <ToggleRow
                title="Enable live overlay"
                description="Auto-shows the counter sheet when a tracked match is detected and hides it when the match ends."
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
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[13px] font-medium text-foreground">Position lock</p>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
                      {locked
                        ? 'Locked: clicks pass straight through the overlay to your game.'
                        : 'Unlocked: drag the overlay by its top bar. Clicks on it stay on it.'}
                    </p>
                  </div>
                  <Switch
                    checked={!locked}
                    onChange={(unlocked) => void updateSettings({ overlay: { locked: !unlocked } })}
                    label="Unlock overlay to drag"
                  />
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Badge tone={locked ? 'neutral' : 'gold'}>
                    {locked ? <Lock className="size-3" /> : <LockOpen className="size-3" />}
                    {locked ? 'Locked' : 'Unlocked'}
                  </Badge>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<Move className="size-3.5" />}
                    onClick={async () => {
                      if (locked) await updateSettings({ overlay: { locked: false } })
                      await toggleOverlay()
                      toast.info('Overlay ready to move', 'Drag its top bar to a comfortable spot, then lock it again with Ctrl+Shift+L or the switch above.')
                    }}
                  >
                    Show & move overlay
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
                <p className="mt-2.5 text-[11px] leading-relaxed text-muted-foreground">
                  Tip: drag while it is unlocked, then lock it again, or press{' '}
                  <Kbd>{prettyHotkey(settings.hotkeys.lock)}</Kbd> to toggle the lock from inside the game.
                </p>
              </div>
            </div>

            <div className="space-y-3">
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
                  min={0.5}
                  max={1}
                  step={0.05}
                  value={opacity}
                  onChange={(e) => setOpacity(Number(e.target.value))}
                  onPointerUp={() => commitOpacity(opacity)}
                  onKeyUp={() => commitOpacity(opacity)}
                  onBlur={() => commitOpacity(opacity)}
                  className="atlas-range mt-3 w-full"
                  style={{ ['--fill' as string]: `${((opacity - 0.5) / 0.5) * 100}%` }}
                  aria-label="Overlay opacity"
                />
                <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground/80">
                  <span>50% subtle</span>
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

              <div className="flex items-start gap-3 rounded-2xl border border-accent/20 bg-accent/[0.05] p-3.5">
                <Monitor className="mt-0.5 size-4 shrink-0 text-accent" />
                <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                  <span className="font-medium text-foreground">Use Borderless Windowed.</span> Deadlock in exclusive
                  fullscreen hides every overlay. Keep the HUD locked in-game so mouse clicks go straight through to your
                  hero.
                </p>
              </div>
            </div>
          </div>
        </SettingsCard>

        {/* ------------------------------------------------------ appearance */}
        <SettingsCard icon={<Palette className="size-4" />} title="Appearance & app" description="Theme and how Atlas behaves when you close the window.">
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
              { k: 'Auto-show', v: 'When your match starts, the HUD slides in on top of Deadlock. It hides when the match ends.' },
              { k: 'Click-through', v: 'While locked, the overlay ignores the mouse completely. Unlock to drag it, then lock it again.' },
              { k: 'Demo mode', v: '“Test overlay” runs a mock 6v6 match for 90 seconds so you can check placement and readability.' },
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
