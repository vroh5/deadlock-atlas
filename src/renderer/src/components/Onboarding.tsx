import { useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  Layers,
  Loader2,
  Lock,
  Monitor,
  Search,
  ShieldCheck,
  Sparkles,
  Swords,
  TrendingUp,
  UserRoundSearch,
  X
} from 'lucide-react'
import type { PlayerSearchHit } from '@shared/types'
import { parseSteamInput } from '@shared/steam'
import { invoke } from '@/lib/bridge'
import { useDebounced } from '@/lib/hooks'
import { searchPlayers } from '@/lib/data'
import { useAtlas } from '@/state/AtlasContext'
import { cn, EASE_OUT } from '@/lib/utils'
import { Button } from './ui/Button'
import { Switch } from './ui/Switch'
import { LogoMark } from './Logo'
import { Kbd } from './ui/Badge'
import { useToast } from './ui/Toast'

const STEPS = ['Welcome', 'Connect', 'Overlay']

const FEATURES = [
  { icon: <Eye className="size-4" />, title: 'Live in-game overlay', text: 'Scans the enemy team and lists counter items for each enemy, auto-shown while you play.' },
  { icon: <Swords className="size-4" />, title: 'Hero intelligence', text: 'Tier list, matchup counters, top builds, ability order and item win rates.' },
  { icon: <Layers className="size-4" />, title: 'Patch impact', text: 'See which heroes and items rose or fell after every Deadlock patch.' },
  { icon: <UserRoundSearch className="size-4" />, title: 'Player profiles', text: 'Search any Steam player, inspect their hero pool and open full match breakdowns.' }
]

export function Onboarding({ open, onClose }: { open: boolean; onClose: () => void }): ReactNode {
  const { setAccount, updateSettings, settings } = useAtlas()
  const toast = useToast()
  const [step, setStep] = useState(0)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<PlayerSearchHit[]>([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [selected, setSelected] = useState<{ accountId: number; name: string; avatar: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [overlayEnabled, setOverlayEnabled] = useState(settings.overlay.enabled)
  const debounced = useDebounced(query, 260)

  useEffect(() => {
    if (!open) return
    setStep(0)
    setQuery('')
    setHits([])
    setSearchError(null)
    setSelected(null)
    setOverlayEnabled(settings.overlay.enabled)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    if (!open || step !== 1) return
    const q = debounced.trim()
    if (q.length < 2) {
      setHits([])
      setSearching(false)
      return
    }
    let cancelled = false
    setSearching(true)
    setSearchError(null)
    searchPlayers(q)
      .then((res) => {
        if (!cancelled) setHits(res.slice(0, 6))
      })
      .catch((err) => {
        if (!cancelled) {
          setSearchError(err instanceof Error ? err.message : 'Search failed')
          setHits([])
        }
      })
      .finally(() => {
        if (!cancelled) setSearching(false)
      })
    return () => {
      cancelled = true
    }
  }, [debounced, step, open])

  const parsed = parseSteamInput(query.trim())
  const directId =
    parsed.kind === 'accountId' || parsed.kind === 'steam64' || parsed.kind === 'profileUrl' ? parsed.accountId : null

  const finish = async (): Promise<void> => {
    await updateSettings({ hasOnboarded: true, overlay: { enabled: overlayEnabled } })
    onClose()
  }

  const closeAndSkip = (): void => {
    void updateSettings({ hasOnboarded: true })
    onClose()
  }

  const continueFromConnect = async (): Promise<void> => {
    if (selected) {
      setSaving(true)
      const res = await setAccount(selected.accountId)
      setSaving(false)
      if (!res.ok) {
        toast.error('Could not save account', res.error)
        return
      }
      toast.success(`Tracking ${selected.name}`, 'The overlay will appear automatically when your match goes live.')
    }
    setStep(2)
  }

  const previewOverlay = async (): Promise<void> => {
    try {
      await invoke('overlay:test')
      toast.info('Demo overlay launched', 'Your overlay is on screen now. Press the toggle hotkey or wait for it to close.')
    } catch {
      toast.error('Could not launch the demo overlay')
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-background/85 p-5"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <motion.div
            initial={{ opacity: 0, y: 26, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.97 }}
            transition={{ duration: 0.36, ease: EASE_OUT }}
            className="relative grid max-h-[92vh] w-full max-w-[920px] overflow-hidden rounded-[26px] border border-foreground/15 bg-card md:grid-cols-[0.86fr_1.14fr]"
            role="dialog"
            aria-modal="true"
            aria-label="Welcome to Deadlock Atlas"
          >
            {/* ------------------------------------------------ visual side */}
            <div className="relative hidden min-h-[520px] overflow-hidden bg-background-soft p-7 md:flex md:flex-col md:justify-between">
              <div className="relative flex items-center gap-2.5">
                <LogoMark className="size-10" />
                <div>
                  <p className="font-display text-sm font-bold tracking-tight text-foreground">Deadlock Atlas</p>
                  <p className="text-[11px] text-muted-foreground">Companion tracker</p>
                </div>
              </div>

              <div className="relative space-y-5">
                <div>
                  <motion.h2
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.12, duration: 0.6, ease: EASE_OUT }}
                    className="font-display text-[30px] leading-[1.08] font-bold tracking-tight text-foreground"
                  >
                    Know your next move before the match starts.
                  </motion.h2>
                  <motion.p
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.22, duration: 0.6, ease: EASE_OUT }}
                    className="mt-3 max-w-[300px] text-[13px] leading-relaxed text-muted-foreground"
                  >
                    A native stats companion for Deadlock: meta dashboards, hero deep-dives and a live overlay that sits on top of your game.
                  </motion.p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { k: '42', v: 'heroes tracked' },
                    { k: '6', v: 'enemy counters' },
                    { k: '30d', v: 'meta window' },
                    { k: '0', v: 'game memory reads' }
                  ].map((s, i) => (
                    <motion.div
                      key={s.v}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.3 + i * 0.07, duration: 0.5, ease: EASE_OUT }}
                      className="rounded-2xl border border-foreground/[0.08] bg-foreground/[0.03] px-3.5 py-3"
                    >
                      <p className="font-display text-xl font-bold text-foreground tabular-nums">{s.k}</p>
                      <p className="text-[11px] text-muted-foreground">{s.v}</p>
                    </motion.div>
                  ))}
                </div>
              </div>

              <p className="relative flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <ShieldCheck className="size-3.5" aria-hidden />
                Independent fan-made tool. Not affiliated with Valve.
              </p>
            </div>

            {/* -------------------------------------------------- content side */}
            <div className="relative flex min-h-[520px] flex-col bg-card px-6 pt-6 pb-5 sm:px-8">
              <button
                onClick={closeAndSkip}
                className="absolute top-5 right-5 z-10 flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground"
                aria-label="Close onboarding"
              >
                <X className="size-4" />
              </button>

              <div className="mb-5 flex items-center gap-2.5 pr-10">
                <span className="text-label">Step {step + 1} of 3</span>
                <span className="flex items-center gap-1.5" aria-hidden>
                  {STEPS.map((_, i) => (
                    <span
                      key={i}
                      className={cn(
                        'size-1.5 rounded-full',
                        i === step ? 'bg-primary' : i < step ? 'bg-primary/50' : 'bg-foreground/15'
                      )}
                    />
                  ))}
                </span>
              </div>

              <div className="relative flex-1">
                <AnimatePresence mode="wait">
                  {step === 0 && (
                    <motion.div
                      key="step-0"
                      initial={{ opacity: 0, x: 18 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -14 }}
                      transition={{ duration: 0.26, ease: EASE_OUT }}
                      className="flex h-full flex-col"
                    >
                      <h3 className="font-display text-[24px] leading-tight font-bold tracking-tight text-foreground">
                        Welcome to Deadlock Atlas
                      </h3>
                      <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                        Everything you need between queues, plus a HUD that follows you into the match. Here&apos;s what&apos;s inside:
                      </p>
                      <ul className="mt-5 space-y-2.5">
                        {FEATURES.map((f, i) => (
                          <motion.li
                            key={f.title}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.08 + i * 0.07, duration: 0.42, ease: EASE_OUT }}
                            className="flex items-start gap-3 rounded-2xl border border-foreground/[0.07] bg-foreground/[0.025] p-3"
                          >
                            <span className="mt-0.5 shrink-0 text-primary">{f.icon}</span>
                            <span>
                              <span className="block text-[13px] font-semibold text-foreground">{f.title}</span>
                              <span className="mt-0.5 block text-[11.5px] leading-relaxed text-muted-foreground">{f.text}</span>
                            </span>
                          </motion.li>
                        ))}
                      </ul>
                      <div className="mt-auto flex items-center justify-between gap-3 pt-6">
                        <button
                          onClick={closeAndSkip}
                          className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                        >
                          Skip setup
                        </button>
                        <Button variant="primary" onClick={() => setStep(1)} icon={<ArrowRight className="size-4" />}>
                          Get started
                        </Button>
                      </div>
                    </motion.div>
                  )}

                  {step === 1 && (
                    <motion.div
                      key="step-1"
                      initial={{ opacity: 0, x: 18 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -14 }}
                      transition={{ duration: 0.26, ease: EASE_OUT }}
                      className="flex h-full flex-col"
                    >
                      <h3 className="font-display text-[23px] leading-tight font-bold tracking-tight text-foreground">
                        Connect your Steam account
                      </h3>
                      <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                        Atlas uses your public account ID to spot you in the live match feed and personalise the overlay.
                        Search by name, or paste a Steam profile link, SteamID64 or account ID.
                      </p>

                      <div className="relative mt-4 flex items-center gap-2 rounded-xl border border-foreground/12 bg-foreground/[0.03] px-3 focus-within:border-primary/50">
                        <Search className="size-4 shrink-0 text-muted-foreground" />
                        <input
                          autoFocus
                          value={query}
                          onChange={(e) => {
                            setQuery(e.target.value)
                            setSearchError(null)
                          }}
                          placeholder="Steam name, SteamID64 or profile URL…"
                          className="h-11 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground/65"
                          spellCheck={false}
                        />
                        {searching && <Loader2 className="size-4 animate-spin text-primary" />}
                      </div>

                      {selected && (
                        <div className="mt-3 flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/[0.08] p-3">
                          <img src={selected.avatar} alt="" className="size-10 rounded-full border border-primary/30 object-cover" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[13px] font-semibold text-foreground">{selected.name}</p>
                            <p className="text-[11px] text-muted-foreground">Account ID {selected.accountId}</p>
                          </div>
                          <span className="flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground">
                            <Check className="size-4" />
                          </span>
                        </div>
                      )}

                      <div className="scroll-slim mt-3 max-h-[236px] min-h-[120px] space-y-1.5 overflow-y-auto pr-1">
                        {directId !== null && (
                          <button
                            onClick={() => setSelected({ accountId: directId, name: `Account ${directId}`, avatar: '' })}
                            className="flex w-full items-center gap-3 rounded-xl border border-dashed border-primary/30 bg-primary/[0.04] p-2.5 text-left transition-colors hover:bg-primary/10"
                          >
                            <span className="flex size-9 items-center justify-center rounded-full bg-primary/15 text-primary">
                              <Sparkles className="size-4" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13px] font-medium whitespace-nowrap text-foreground">Use account ID {directId}</span>
                              <span className="block truncate text-[11px] text-muted-foreground">Name and avatar are filled in from Steam</span>
                            </span>
                          </button>
                        )}
                        {hits.map((hit) => (
                          <button
                            key={hit.accountId}
                            onClick={() => setSelected({ accountId: hit.accountId, name: hit.name, avatar: hit.avatar })}
                            className={cn(
                              'flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition-colors',
                              selected?.accountId === hit.accountId
                                ? 'border-primary/40 bg-primary/[0.08]'
                                : 'border-transparent hover:border-foreground/10 hover:bg-foreground/[0.04]'
                            )}
                          >
                            <img src={hit.avatar} alt="" className="size-9 rounded-full object-cover" draggable={false} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13px] font-medium text-foreground">{hit.name}</span>
                              <span className="block text-[11px] text-muted-foreground">
                                ID {hit.accountId}
                                {hit.matches30d !== null ? `, ${hit.matches30d} matches in 30 days` : ''}
                              </span>
                            </span>
                            {selected?.accountId === hit.accountId && <Check className="size-4 shrink-0 text-primary" />}
                          </button>
                        ))}
                        {!directId && !searching && !searchError && debounced.trim().length >= 2 && hits.length === 0 && (
                          <p className="px-2 py-5 text-center text-xs text-muted-foreground">
                            No players matched “{debounced.trim()}”. Try the exact Steam name or your SteamID64.
                          </p>
                        )}
                        {searchError && (
                          <p className="px-2 py-4 text-center text-xs text-danger">{searchError}</p>
                        )}
                        {debounced.trim().length < 2 && !selected && (
                          <div className="flex flex-col items-center gap-1.5 px-4 py-5 text-center">
                            <UserRoundSearch className="size-5 text-muted-foreground/60" />
                            <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                              Find your SteamID64 in your <span className="text-foreground/80">steamcommunity.com</span> profile URL, or search by your in-game name above.
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="mt-auto flex items-center justify-between gap-3 pt-5">
                        <Button variant="ghost" size="sm" onClick={() => setStep(0)} icon={<ArrowLeft className="size-3.5" />}>
                          Back
                        </Button>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setStep(2)}
                            className="px-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                          >
                            Skip for now
                          </button>
                          <Button
                            variant="primary"
                            loading={saving}
                            disabled={!selected}
                            onClick={() => void continueFromConnect()}
                            icon={<ArrowRight className="size-4" />}
                          >
                            {selected ? 'Connect account' : 'Select an account'}
                          </Button>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {step === 2 && (
                    <motion.div
                      key="step-2"
                      initial={{ opacity: 0, x: 18 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -14 }}
                      transition={{ duration: 0.26, ease: EASE_OUT }}
                      className="flex h-full flex-col"
                    >
                      <h3 className="font-display text-[23px] leading-tight font-bold tracking-tight text-foreground">
                        Your in-game copilot
                      </h3>
                      <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                        While you&apos;re in a match, the overlay appears automatically on top of the game. It shows:
                      </p>

                      <div className="mt-4 grid grid-cols-2 gap-2">
                        {[
                          { icon: <Swords className="size-4" />, t: 'Enemy hero scan', s: 'All six enemies from the live match' },
                          { icon: <Sparkles className="size-4" />, t: 'Counter items', s: 'Two picks for your hero vs each enemy' },
                          { icon: <TrendingUp className="size-4" />, t: 'Threat order', s: 'Enemies ranked by win rate vs your hero' },
                          { icon: <Eye className="size-4" />, t: 'Click-through', s: 'Locked by default, never steals a shot' }
                        ].map((x) => (
                          <div key={x.t} className="rounded-xl border border-foreground/[0.07] bg-foreground/[0.025] p-3">
                            <p className="flex items-center gap-2 text-xs font-semibold text-foreground">
                              <span className="shrink-0 text-primary">{x.icon}</span>
                              {x.t}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{x.s}</p>
                          </div>
                        ))}
                      </div>

                      <div className="mt-4 space-y-2 rounded-2xl border border-foreground/[0.07] bg-foreground/[0.025] p-3.5">
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="flex items-center gap-2 text-muted-foreground">
                            <Kbd>Ctrl</Kbd>
                            <Kbd>Shift</Kbd>
                            <Kbd>O</Kbd>
                          </span>
                          <span className="font-medium text-foreground">Show / hide the overlay</span>
                        </div>
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="flex items-center gap-2 text-muted-foreground">
                            <Kbd>Ctrl</Kbd>
                            <Kbd>Shift</Kbd>
                            <Kbd>L</Kbd>
                          </span>
                          <span className="font-medium text-foreground">Drag to move, lock to click through</span>
                        </div>
                        <div className="hairline my-1" />
                        <button
                          type="button"
                          onClick={() => setOverlayEnabled((v) => !v)}
                          className="flex w-full items-center justify-between gap-3 text-left"
                        >
                          <span>
                            <span className="block text-xs font-medium whitespace-nowrap text-foreground">Enable the live overlay</span>
                            <span className="block text-[11px] text-muted-foreground">You can change this any time in Settings.</span>
                          </span>
                          <Switch checked={overlayEnabled} onChange={setOverlayEnabled} label="Enable live overlay" />
                        </button>
                      </div>

                      <p className="mt-3 flex items-start gap-2 rounded-xl border border-accent/20 bg-accent/[0.06] px-3 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
                        <Monitor className="mt-0.5 size-3.5 shrink-0 text-accent" />
                        <span>
                          <span className="font-medium text-foreground">Use Borderless Windowed in Deadlock.</span> Exclusive fullscreen hides all
                          overlays. If nothing shows, try running Deadlock in Borderless Windowed mode.
                        </span>
                      </p>

                      <div className="mt-auto flex items-center justify-between gap-3 pt-5">
                        <Button variant="ghost" size="sm" onClick={() => setStep(1)} icon={<ArrowLeft className="size-3.5" />}>
                          Back
                        </Button>
                        <div className="flex items-center gap-2">
                          <Button variant="secondary" size="sm" onClick={() => void previewOverlay()} icon={<Eye className="size-3.5" />}>
                            Preview demo
                          </Button>
                          <Button variant="primary" onClick={() => void finish()} icon={<Check className="size-4" />}>
                            Finish setup
                          </Button>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="mt-4 flex items-center justify-between text-[10px] text-muted-foreground/70">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="size-3" aria-hidden /> Read-only public data, no game memory access
                </span>
                <span className="hidden sm:inline">Deadlock Atlas v1.0</span>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
