import type { ReactNode } from 'react'
import { ShieldCheck, Sparkles } from 'lucide-react'
import { MODE_LABELS, type HeroCountersPayload, type HeroStatView, type ModeKey } from '@shared/types'
import { Skeleton } from '@/components/ui/Feedback'
import { HeroAvatar, ItemImage } from '@/components/ui/HeroImage'
import { firstCounterItems } from './HeroCards'

function hueOf(heroId: number): number {
  return (heroId * 47 + 13) % 360
}

/**
 * Large example of the in-game overlay. It uses real heroes and their real
 * counter items, and it is labeled as an example so nobody thinks it is live.
 */
export function OverlayPreview({
  top,
  mostPicked,
  counters,
  countersLoading,
  mode,
  loading
}: {
  top: HeroStatView[]
  mostPicked: HeroStatView[]
  counters: HeroCountersPayload | null
  countersLoading: boolean
  mode: ModeKey
  loading: boolean
}): ReactNode {
  const pool: HeroStatView[] = []
  for (const h of [...mostPicked, ...top]) {
    if (!pool.some((p) => p.heroId === h.heroId)) pool.push(h)
  }
  const myHero = pool[0] ?? null
  const enemies = pool.slice(1, 5)
  const ready = pool.length > 1

  return (
    <div className="home-preview p-4 sm:p-5" aria-label="Example overlay preview">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="f-kicker inline-flex items-center gap-1.5 text-[var(--f-amber)]">
          <Sparkles className="size-3.5" aria-hidden /> Example preview
        </p>
        <span className="f-num rounded-full border border-[var(--f-win)]/35 bg-[var(--f-win)]/10 px-2 py-0.5 text-[10.5px] font-medium text-[var(--f-win)]">
          Not a live match
        </span>
      </div>

      <div className="mt-3 overflow-hidden rounded-xl border border-[var(--f-line-2)] bg-[var(--f-panel)]">
        {/* Overlay header */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--f-line)] px-3 py-2.5">
          <span className="grid size-5 shrink-0 place-items-center rounded-md bg-[var(--f-amber)] text-[var(--f-amber-ink)]">
            <Sparkles className="size-3" aria-hidden />
          </span>
          <span className="f-display text-[12px] font-bold text-[var(--f-ink)]">Atlas</span>
          {myHero && (
            <>
              <span className="text-[11px] text-[var(--f-mute)]">Counters for</span>
              <HeroAvatar src={myHero.image} name={myHero.name} hue={hueOf(myHero.heroId)} size="xs" className="size-5" />
              <span className="truncate text-[11.5px] font-semibold text-[var(--f-ink)]">{myHero.name}</span>
            </>
          )}
          <span className="f-num ml-auto shrink-0 rounded border border-[var(--f-line-2)] px-1.5 py-0.5 text-[10px] text-[var(--f-dim)]">
            {MODE_LABELS[mode]}
          </span>
        </div>

        {loading ? (
          <ul className="space-y-2 p-3" aria-busy="true" aria-label="Loading example preview">
            {Array.from({ length: 4 }).map((_, i) => (
              <li key={i}>
                <Skeleton className="h-[52px] w-full rounded-lg" />
              </li>
            ))}
          </ul>
        ) : !ready ? (
          <p className="px-3 py-8 text-center text-[12px] text-[var(--f-mute)]">
            Enemy counters appear here when match data is ready.
          </p>
        ) : (
          <ul className="space-y-2 p-3">
            {enemies.map((enemy) => {
              const items = firstCounterItems(counters?.[enemy.heroId], 2)
              return (
                <li
                  key={enemy.heroId}
                  className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)] px-2.5 py-2"
                >
                  <span className="flex min-w-0 flex-1 basis-[150px] items-center gap-2.5">
                    <HeroAvatar src={enemy.image} name={enemy.name} hue={hueOf(enemy.heroId)} size="sm" className="size-8" />
                    <span className="min-w-0">
                      <span className="f-display block truncate text-[12.5px] leading-tight font-semibold text-[var(--f-ink)]">
                        {enemy.name}
                      </span>
                      <span className="f-num block text-[10.5px] text-[var(--f-ink)]">{enemy.pickRate.toFixed(1)}% pick</span>
                    </span>
                  </span>

                  <span className="flex min-w-0 shrink-0 items-center gap-1.5">
                    {countersLoading ? (
                      <Skeleton className="h-7 w-32 rounded-md" />
                    ) : items.length > 0 ? (
                      items.map((it) => (
                        <span
                          key={`${it.stageLabel}-${it.itemId}-${it.name}`}
                          className="inline-flex max-w-[124px] items-center gap-1.5 rounded-md border border-[var(--f-line)] bg-[var(--f-panel)] py-1 pr-2 pl-1"
                          title={`${it.name} (${it.stageLabel})`}
                        >
                          <ItemImage src={it.image} name={it.name} className="size-5 rounded" loading="lazy" />
                          <span className="truncate text-[10.5px] font-medium text-[var(--f-ink)]">{it.name}</span>
                        </span>
                      ))
                    ) : (
                      <span className="text-[10.5px] text-[var(--f-mute)]">No counter items yet</span>
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <p className="mt-3 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-[var(--f-mute)]">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-[var(--f-win)]" aria-hidden />
        Example preview, not a live match. It shows real heroes and their real counter items. In a live match, Atlas reads the
        enemy heroes from your match.
      </p>
    </div>
  )
}
