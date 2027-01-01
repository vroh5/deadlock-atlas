import type { ReactNode } from 'react'
import { ArrowUpRight } from 'lucide-react'
import type { CounterItemView, HeroCounterItemsView, HeroCountersPayload, HeroStatView } from '@shared/types'
import { compactNumber } from '@shared/format'
import { navigate } from '@/lib/router'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/Feedback'
import { HeroImage, ItemImage } from '@/components/ui/HeroImage'
import { FieldTier } from '@/components/field'

const STAGE_ROWS = [
  ['early', 'Lane'],
  ['mid', 'Mid'],
  ['late', 'Late']
] as const

export type StagedCounterItem = CounterItemView & { stageLabel: string }

/** First real counter item from each stage (Lane, Mid, Late), up to `limit`. */
export function firstCounterItems(view: HeroCounterItemsView | null | undefined, limit = 3): StagedCounterItem[] {
  if (!view) return []
  const out: StagedCounterItem[] = []
  for (const [key, label] of STAGE_ROWS) {
    const item = view.rows[key]?.[0]
    if (item) out.push({ ...item, stageLabel: label })
    if (out.length >= limit) break
  }
  return out
}

function hueOf(heroId: number): number {
  return (heroId * 47 + 13) % 360
}

export function TopHeroCards({ heroes, loading }: { heroes: HeroStatView[]; loading: boolean }): ReactNode {
  if (loading) {
    return (
      <>
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-[236px] w-[196px] shrink-0 rounded-xl" />
        ))}
      </>
    )
  }
  return (
    <>
      {heroes.map((hero) => {
        const strong = hero.winRate >= 50
        return (
          <button
            key={hero.heroId}
            type="button"
            onClick={() => navigate(`/heroes/${hero.heroId}`)}
            className="group w-[196px] shrink-0 overflow-hidden rounded-xl border border-[var(--f-line)] bg-[var(--f-panel)] text-left transition-colors hover:border-[var(--f-line-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--f-amber)]"
            aria-label={`Open ${hero.name}. Tier ${hero.tier}, ${hero.winRate.toFixed(1)} percent win rate.`}
          >
            <div className="relative h-[152px] w-full overflow-hidden bg-[var(--f-panel-2)]">
              <HeroImage src={hero.image} name={hero.name} hue={hueOf(hero.heroId)} className="size-full object-top" loading="lazy" />
              <span className="absolute top-2 left-2">
                <FieldTier tier={hero.tier} />
              </span>
              <span className="f-num absolute top-2 right-2 rounded border border-[var(--f-line-2)] bg-[var(--f-ground)] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--f-dim)]">
                #{hero.rank}
              </span>
              <span
                aria-hidden
                className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[var(--f-panel)] to-transparent"
              />
            </div>
            <div className="p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="f-display truncate text-[14px] font-semibold text-[var(--f-ink)]">{hero.name}</span>
                <ArrowUpRight
                  className="size-3.5 shrink-0 text-[var(--f-mute)] transition-colors group-hover:text-[var(--f-amber)]"
                  aria-hidden
                />
              </div>
              <p className="mt-1.5 flex items-baseline gap-1.5">
                <span
                  className={cn(
                    'f-num text-[19px] leading-none font-bold',
                    strong ? 'text-[var(--f-win)]' : 'text-[var(--f-loss)]'
                  )}
                >
                  {hero.winRate.toFixed(1)}%
                </span>
                <span className="text-[11px] text-[var(--f-mute)]">win rate</span>
              </p>
              <p className="f-num mt-1 truncate text-[11px] text-[var(--f-mute)]">
                {hero.pickRate.toFixed(1)}% pick · {compactNumber(hero.matches)} matches
              </p>
            </div>
          </button>
        )
      })}
    </>
  )
}

export function CounterHeroCards({
  heroes,
  counters,
  countersLoading
}: {
  heroes: HeroStatView[]
  counters: HeroCountersPayload | null
  countersLoading: boolean
}): ReactNode {
  return (
    <>
      {heroes.map((hero) => {
        const items = countersLoading ? [] : firstCounterItems(counters?.[hero.heroId], 3)
        return (
          <article
            key={hero.heroId}
            className="group relative w-[288px] shrink-0 overflow-hidden rounded-[10px] border border-[var(--f-line)] bg-[var(--f-panel)] transition-colors hover:border-[var(--f-line-2)] sm:w-[316px]"
          >
            <div className="flex items-center gap-3 border-b border-[var(--f-line)] p-3.5">
              <span className="size-12 shrink-0 overflow-hidden rounded-lg border border-[var(--f-line)] bg-[var(--f-panel-2)]">
                <HeroImage src={hero.image} name={hero.name} hue={hueOf(hero.heroId)} className="size-full object-top" loading="lazy" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="f-kicker text-[10.5px]">Most picked</p>
                <p className="f-display truncate text-[15px] font-semibold text-[var(--f-ink)]">{hero.name}</p>
                <p className="f-num truncate text-[11px] text-[var(--f-mute)]">
                  {hero.pickRate.toFixed(1)}% pick · {hero.winRate.toFixed(1)}% win rate
                </p>
              </div>
              <FieldTier tier={hero.tier} />
            </div>

            <div className="p-3.5">
              <p className="f-kicker text-[10.5px]">Counter items</p>
              {countersLoading ? (
                <div className="mt-2.5 space-y-2" aria-busy="true" aria-label={`Loading counter items for ${hero.name}`}>
                  {Array.from({ length: 3 }).map((_, i) => (
                    <Skeleton key={i} className="h-9 w-full rounded-lg" />
                  ))}
                </div>
              ) : items.length > 0 ? (
                <ul className="mt-2 space-y-1.5">
                  {items.map((it) => (
                    <li key={`${it.stageLabel}-${it.itemId}-${it.name}`} className="flex items-center gap-2.5">
                      <ItemImage src={it.image} name={it.name} className="size-8" loading="lazy" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] font-medium text-[var(--f-ink)]">{it.name}</span>
                        <span className="block text-[10.5px] text-[var(--f-mute)]">{it.stageLabel}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 rounded-lg border border-dashed border-[var(--f-line)] px-3 py-4 text-center text-[11.5px] text-[var(--f-mute)]">
                  No counter items for this hero yet.
                </p>
              )}
            </div>

            <button
              type="button"
              className="field-row-hit"
              onClick={() => navigate(`/heroes/${hero.heroId}`)}
              aria-label={`Open ${hero.name}: counter items and hero stats`}
            />
          </article>
        )
      })}
    </>
  )
}
