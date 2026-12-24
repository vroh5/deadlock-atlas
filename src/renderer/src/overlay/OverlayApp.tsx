import { useEffect, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { EyeOff, GripHorizontal, Loader2, Lock, Square } from 'lucide-react'
import type { CounterHintView, LiveMatchView, LiveState } from '@shared/types'
import { hideOverlay, setOverlayLocked, stopDemoOverlay } from '@/lib/data'
import { useAtlas } from '@/state/AtlasContext'
import { cn, EASE_OUT } from '@/lib/utils'
import { LogoMark } from '@/components/Logo'
import { Badge } from '@/components/ui/Badge'
import { HeroAvatar, ItemImage } from '@/components/ui/HeroImage'

const THREAT_META: Record<CounterHintView['threat'], { label: string; className: string }> = {
  high: { label: 'High threat', className: 'border-danger/30 bg-danger/12 text-danger' },
  medium: { label: 'Medium threat', className: 'border-accent/30 bg-accent/12 text-accent' },
  low: { label: 'Low threat', className: 'border-foreground/10 bg-foreground/[0.05] text-muted-foreground' }
}

function hueOf(heroId: number): number {
  return (heroId * 47 + 13) % 360
}

export function OverlayApp(): ReactNode {
  const { live, overlayConfig, settings } = useAtlas()

  useEffect(() => {
    document.documentElement.classList.add('overlay-mode')
    return () => document.documentElement.classList.remove('overlay-mode')
  }, [])

  const unlocked = overlayConfig ? !overlayConfig.locked : !settings.overlay.locked
  const demo = live.demo || Boolean(overlayConfig?.demo)
  const match = live.phase === 'inMatch' ? live.match : null

  return (
    <div className="relative h-full w-full overflow-hidden p-2 font-sans text-foreground">
      <AnimatePresence mode="wait" initial={false}>
        {match ? (
          <Hud key="hud" match={match} unlocked={unlocked} demo={demo} />
        ) : (
          <Standby key="standby" live={live} unlocked={unlocked} demo={demo} />
        )}
      </AnimatePresence>
    </div>
  )
}

/* ---------------------------------------------------------------------- HUD */

function Hud({
  match,
  unlocked,
  demo
}: {
  match: LiveMatchView
  unlocked: boolean
  demo: boolean
}): ReactNode {
  const hintsByEnemy = new Map(match.hints.map((h) => [h.enemyHeroId, h]))
  const scanning = match.hintsLoading && match.hints.length === 0

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.22, ease: EASE_OUT }}
      className="glass-panel relative flex h-full flex-col overflow-hidden rounded-[22px] px-3.5 pt-2.5 pb-2.5"
    >
      {unlocked && (
        <div className="app-drag relative mb-1.5 flex cursor-move items-center justify-between gap-2 rounded-lg border border-accent/25 bg-accent/[0.09] px-2 py-1 text-[10.5px] leading-none font-medium text-accent">
          <span className="inline-flex items-center gap-1.5">
            <GripHorizontal className="size-3.5" aria-hidden /> Drag to move, unlocked
          </span>
          <span className="app-no-drag inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => void setOverlayLocked(true)}
              className="inline-flex items-center gap-1 rounded-md border border-accent/30 bg-accent/10 px-1.5 py-0.5 transition-colors hover:bg-accent/20 focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none"
              title="Lock overlay (clicks pass through)"
            >
              <Lock className="size-2.5" aria-hidden /> Lock
            </button>
            <button
              type="button"
              onClick={() => void hideOverlay()}
              className="inline-flex items-center gap-1 rounded-md border border-foreground/15 px-1.5 py-0.5 text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none"
              title="Hide overlay"
            >
              <EyeOff className="size-2.5" aria-hidden /> Hide
            </button>
          </span>
        </div>
      )}

      <header className="relative flex shrink-0 items-center justify-between gap-2 pb-2">
        <div className="flex min-w-0 items-center gap-2">
          <LogoMark className="size-6 rounded-lg" />
          <span className="font-display text-[12px] leading-none font-bold text-foreground">Atlas</span>
          <span className="text-[11.5px] text-muted-foreground">Counters for</span>
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <HeroAvatar
              src={match.myHeroImage}
              name={match.myHeroName}
              hue={hueOf(match.myHeroId)}
              size="xs"
              className="size-5"
            />
            <span className="truncate text-[11.5px] font-semibold text-foreground">{match.myHeroName}</span>
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {scanning && (
            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
              <Loader2 className="size-3 animate-spin" aria-hidden /> Scanning
            </span>
          )}
          {demo && (
            <Badge tone="gold" className="px-2 py-0.5 text-[10px]">
              Demo
            </Badge>
          )}
        </div>
      </header>

      <div className="scroll-slim relative min-h-0 flex-1 overflow-y-auto pr-0.5">
        {match.enemies.length === 0 ? (
          <p className="flex h-full items-center justify-center rounded-xl border border-dashed border-foreground/[0.09] px-3 py-3 text-center text-[11.5px] text-muted-foreground">
            Enemy heroes are not visible yet.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {match.enemies.map((enemy) => {
              const hint = hintsByEnemy.get(enemy.heroId)
              const threat = hint ? THREAT_META[hint.threat] : null
              return (
                <li
                  key={`${enemy.accountId}-${enemy.heroId}`}
                  className="flex items-center gap-2.5 rounded-xl border border-foreground/[0.07] bg-foreground/[0.03] px-2 py-1.5"
                >
                  <HeroAvatar
                    src={enemy.heroImage}
                    name={enemy.heroName}
                    hue={hueOf(enemy.heroId)}
                    size="sm"
                    className="size-8"
                    dim={enemy.abandoned}
                  />
                  <div className="w-[92px] shrink-0 min-w-0">
                    <p className="truncate text-[12px] leading-tight font-semibold text-foreground">{enemy.heroName}</p>
                    {threat ? (
                      <span
                        className={cn(
                          'mt-1 inline-block rounded-full border px-1.5 py-0.5 text-[10px] leading-none font-medium',
                          threat.className
                        )}
                      >
                        {threat.label}
                      </span>
                    ) : (
                      <span className="text-[10.5px] leading-tight text-muted-foreground">
                        {scanning ? 'Scanning…' : 'No win-rate data'}
                      </span>
                    )}
                  </div>

                  <div className="flex min-w-0 flex-1 items-center gap-1.5">
                    {hint && hint.items.length > 0 ? (
                      hint.items.slice(0, 2).map((it) => (
                        <span
                          key={it.id}
                          title={`${it.name}: ${it.winRate.toFixed(1)}% win rate over ${it.matches} games`}
                          className="inline-flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-foreground/10 bg-card px-1.5 py-1"
                        >
                          <ItemImage src={it.image} name={it.name} className="size-5" />
                          <span className="min-w-0">
                            <span className="block truncate text-[11px] leading-tight font-medium text-foreground">
                              {it.name}
                            </span>
                            <span className="block text-[10px] leading-tight text-muted-foreground tabular-nums">
                              {it.winRate.toFixed(1)}% WR
                            </span>
                          </span>
                        </span>
                      ))
                    ) : (
                      <span className="text-[11px] text-muted-foreground">
                        {scanning ? 'Scanning enemy heroes…' : 'No counter item data yet'}
                      </span>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {!scanning && match.enemies.length > 0 && match.hints.length === 0 && (
        <p className="relative mt-1.5 shrink-0 text-[10.5px] text-muted-foreground">
          Counter data needs enough recent games for these matchups.
        </p>
      )}
    </motion.div>
  )
}

/* ------------------------------------------------------------------ standby */

function Standby({
  live,
  unlocked,
  demo
}: {
  live: LiveState
  unlocked: boolean
  demo: boolean
}): ReactNode {
  const tracked = live.tracked
  const logOff = live.gameLog === 'missing' || live.gameLog === 'stale'
  const message =
    live.phase === 'paused'
      ? 'Live tracking is paused. Resume it from Atlas or the tray menu.'
      : live.error
        ? live.error
        : !tracked
          ? 'No account connected yet. Search for your Steam profile in Atlas to start tracking.'
          : logOff
            ? 'Atlas reads your match from Deadlock. In Steam, add -condebug to the Deadlock launch options, then start the game.'
            : live.gameLog === 'ready'
              ? 'Watching Deadlock. The overlay opens when your match starts.'
              : `Waiting for ${tracked.name ?? 'your'}'s next match.`

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.22, ease: EASE_OUT }}
      className={cn('glass-panel relative overflow-hidden rounded-[22px] px-4 py-3.5', unlocked && 'app-drag')}
    >
      <div className="relative flex items-start gap-3">
        <LogoMark className="size-9 rounded-xl" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-display text-[13px] leading-none font-bold tracking-tight text-foreground">
              Atlas is on standby
            </p>
            {demo && (
              <Badge tone="gold" className="px-2 py-0.5 text-[10px]">
                Demo
              </Badge>
            )}
            {live.phase === 'paused' && (
              <Badge tone="neutral" className="px-2 py-0.5 text-[10px]">
                Paused
              </Badge>
            )}
            {unlocked && (
              <span className="rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[10px] text-accent">
                Unlocked
              </span>
            )}
          </div>
          <p className="mt-1 text-[11.5px] leading-snug text-muted-foreground">{message}</p>
        </div>
        <div className="app-no-drag flex shrink-0 items-center gap-1.5">
          {demo && (
            <button
              type="button"
              onClick={() => void stopDemoOverlay()}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-foreground/10 bg-foreground/[0.05] px-2 text-[11px] font-medium text-foreground transition-colors hover:bg-foreground/[0.1] focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none"
              title="Stop demo overlay"
            >
              <Square className="size-3" aria-hidden /> Stop
            </button>
          )}
          {unlocked && (
            <>
              <button
                type="button"
                onClick={() => void setOverlayLocked(true)}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-accent/30 bg-accent/10 px-2 text-[11px] font-medium text-accent transition-colors hover:bg-accent/20 focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none"
                title="Lock overlay (clicks pass through)"
              >
                <Lock className="size-3" aria-hidden /> Lock
              </button>
              <button
                type="button"
                onClick={() => void hideOverlay()}
                className="grid size-7 place-items-center rounded-lg border border-foreground/10 bg-foreground/[0.04] text-muted-foreground transition-colors hover:bg-foreground/[0.09] hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none"
                title="Hide overlay"
                aria-label="Hide overlay"
              >
                <EyeOff className="size-3.5" aria-hidden />
              </button>
            </>
          )}
        </div>
      </div>

      {unlocked && (
        <p className="relative mt-2.5 flex items-center gap-1.5 rounded-lg border border-accent/20 bg-accent/[0.07] px-2.5 py-1.5 text-[11px] leading-snug text-accent">
          <GripHorizontal className="size-3.5 shrink-0" aria-hidden />
          Drag this card to move it. Press Lock to make the overlay click-through again.
        </p>
      )}
    </motion.div>
  )
}
