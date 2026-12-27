import { useState, type ReactNode } from 'react'
import { Sparkles, Swords } from 'lucide-react'
import {
  MATCH_STAGES,
  MATCH_STAGE_LABELS,
  categoryColorForItem,
  heroRingColor,
  itemIconSrc,
  type CounterItemsData,
  type MatchStage,
  type MatchupBreakdown,
  type MatchupBreakdownItem
} from '@shared/counterItems'
import type { CounterItemAssetMap } from '@shared/types'
import { cn } from '@/lib/utils'
import { FieldTag } from '@/components/field'

export interface MatchupBreakdownPanelProps {
  matchup: MatchupBreakdown
  sheet: CounterItemsData
  heroThumb?: string
  itemThumb?: (item: string) => string
  counterAssets?: CounterItemAssetMap
  activeStage?: MatchStage | 'all'
  weakPoints?: string[]
  title?: string
  showBuyFirst?: boolean
}

export function MatchupBreakdownPanel({
  matchup,
  sheet,
  heroThumb,
  itemThumb,
  counterAssets = {},
  activeStage = 'all',
  weakPoints = [],
  title,
  showBuyFirst = true
}: MatchupBreakdownPanelProps): ReactNode {
  const [inspectedItem, setInspectedItem] = useState<string | null>(null)
  const thumb = (item: string): string => itemThumb?.(item) ?? counterAssets[item]?.image ?? itemIconSrc(item)

  const allItems = MATCH_STAGES.flatMap((stage) => matchup.stages[stage])
  const entryByName = new Map(allItems.map((entry) => [entry.item.toLowerCase(), entry]))
  const visibleStages = activeStage === 'all' ? MATCH_STAGES : [activeStage]
  const visibleItems = visibleStages.flatMap((stage) => matchup.stages[stage])
  const fallbackItem = visibleItems[0] ?? allItems[0] ?? null
  const activeItem: MatchupBreakdownItem | null =
    (inspectedItem ? allItems.find((entry) => entry.item === inspectedItem) : null) ?? fallbackItem

  return (
    <section className="space-y-4" data-matchup-hero={matchup.hero}>
      <div className="f-panel p-5">
        <div className="flex flex-wrap items-start gap-4">
          {heroThumb && (
            <img
              src={heroThumb}
              alt=""
              className="size-14 rounded-full object-cover"
              style={{ boxShadow: `0 0 0 2px ${heroRingColor(matchup.hero, sheet)}` }}
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="f-display text-[20px] font-bold text-[var(--f-ink)]">
                {title ?? matchup.hero}
              </h2>
              <FieldTag tone="amber">{matchup.role}</FieldTag>
            </div>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--f-dim)]">{matchup.quickAnswer}</p>
            {weakPoints.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="f-kicker mr-1">Weak points</span>
                {weakPoints.map((w) => (
                  <FieldTag key={w} tone="loss">
                    {w}
                  </FieldTag>
                ))}
              </div>
            )}
          </div>
        </div>

        {showBuyFirst && matchup.buyFirst.length > 0 && (
          <div className="mt-5 border-t border-[var(--f-line)] pt-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="f-display flex items-center gap-1.5 text-[14px] font-semibold text-[var(--f-ink)]">
                <Sparkles className="size-3.5 text-[var(--f-amber)]" aria-hidden /> Buy first
              </h3>
              <span className="f-num text-[11px] text-[var(--f-mute)]">
                Top {matchup.buyFirst.length} priority
              </span>
            </div>
            <div className="mt-2.5 grid gap-2.5 sm:grid-cols-3">
              {matchup.buyFirst.map((itemName, idx) => {
                const color = categoryColorForItem(itemName, sheet)
                const selected = activeItem?.item === itemName
                const meta = entryByName.get(itemName.toLowerCase())
                const asset = counterAssets[itemName]
                return (
                  <button
                    key={itemName}
                    type="button"
                    onClick={() => setInspectedItem(itemName)}
                    className={cn(
                      'flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition-colors',
                      selected
                        ? 'border-[var(--f-amber)] bg-[var(--f-amber)]/10'
                        : 'border-[var(--f-line)] bg-[var(--f-ground)] hover:border-[var(--f-line-2)]'
                    )}
                  >
                    <span
                      className={cn(
                        'flex size-9 shrink-0 items-center justify-center rounded-lg border p-1',
                        color === 'purple'
                          ? 'border-purple-400/35 bg-[#7b46a8]/30'
                          : 'border-emerald-400/35 bg-[#4f7a1f]/30'
                      )}
                    >
                      <img src={thumb(itemName)} alt="" className="size-6 rounded object-cover" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="f-num text-[10px] font-semibold uppercase tracking-wider text-[var(--f-amber)]">
                          #{idx + 1} Pick
                        </span>
                        {asset && asset.cost > 0 && (
                          <span className="f-num text-[10px] text-[var(--f-mute)]">
                            {asset.cost.toLocaleString()}
                          </span>
                        )}
                      </div>
                      <span className="f-display block truncate text-[12.5px] font-semibold text-[var(--f-ink)]">
                        {itemName}
                      </span>
                      {meta?.reason && (
                        <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-snug text-[var(--f-dim)]">
                          {meta.reason}
                        </p>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {matchup.threats.length > 0 && (
        <div className="f-panel p-5">
          <h3 className="f-display flex items-center gap-2 text-[15px] font-semibold text-[var(--f-ink)]">
            <Swords className="size-4 text-[var(--f-amber)]" aria-hidden /> Key threats
          </h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {matchup.threats.map((threat) => (
              <div key={threat.name} className="rounded-xl border border-[var(--f-line)] bg-[var(--f-ground)] p-3.5">
                <div className="f-display text-[13.5px] font-semibold text-[var(--f-ink)]">{threat.name}</div>
                <p className="mt-1 text-[12px] leading-relaxed text-[var(--f-dim)]">{threat.summary}</p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {threat.items.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setInspectedItem(item)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--f-line-2)] bg-[var(--f-panel)] px-2 py-1 text-[11px] font-medium text-[var(--f-ink)] hover:border-[var(--f-amber)]"
                    >
                      <img src={thumb(item)} alt="" className="size-4 rounded object-cover" />
                      {item}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className={cn('grid gap-4', visibleStages.length === 3 ? 'lg:grid-cols-3' : 'grid-cols-1')}>
        {visibleStages.map((stageKey) => {
          const meta = MATCH_STAGE_LABELS[stageKey]
          const stageItems = matchup.stages[stageKey]
          return (
            <div key={stageKey} className="f-panel p-4" data-matchup-stage={stageKey}>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="f-display text-[14.5px] font-semibold text-[var(--f-ink)]">{meta.label}</h3>
                <span className="f-num text-[11px] text-[var(--f-mute)]">{meta.window}</span>
              </div>
              <div className="mt-3 space-y-2">
                {stageItems.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[var(--f-line)] px-3 py-4 text-center text-[11.5px] text-[var(--f-mute)]">
                    No items in this window
                  </p>
                ) : (
                  stageItems.map((entry) => {
                    const selected = activeItem?.item === entry.item
                    const asset = counterAssets[entry.item]
                    return (
                      <button
                        key={entry.item}
                        type="button"
                        onClick={() => setInspectedItem(entry.item)}
                        data-matchup-item={entry.item}
                        data-applicable={entry.applicable ? 'true' : 'false'}
                        className={cn(
                          'flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-left transition-colors',
                          selected
                            ? 'border-[var(--f-amber)] bg-[var(--f-amber)]/10'
                            : entry.applicable
                              ? 'border-emerald-400/45 bg-emerald-500/[0.06] hover:border-emerald-400/70'
                              : 'border-[var(--f-line)] bg-[var(--f-ground)] hover:border-[var(--f-line-2)]'
                        )}
                      >
                        <span
                          className={cn(
                            'flex size-9 shrink-0 items-center justify-center rounded-lg border p-1',
                            entry.color === 'purple'
                              ? 'border-purple-400/35 bg-[#7b46a8]/30'
                              : 'border-emerald-400/35 bg-[#4f7a1f]/30'
                          )}
                        >
                          <img src={thumb(entry.item)} alt="" className="size-6 rounded object-cover" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="f-display truncate text-[12.5px] font-semibold text-[var(--f-ink)]">
                              {entry.item}
                            </span>
                            {entry.alt && (
                              <span className="rounded border border-[var(--f-line-2)] bg-[var(--f-panel)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--f-dim)]">
                                Alt
                              </span>
                            )}
                            {entry.applicable && (
                              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                                Fits you
                              </span>
                            )}
                            {asset && asset.cost > 0 && (
                              <span className="f-num ml-auto text-[10.5px] text-[var(--f-mute)]">
                                {asset.cost.toLocaleString()} souls
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-[var(--f-dim)]">
                            {entry.reason}
                          </p>
                        </div>
                      </button>
                    )
                  })
                )}
              </div>
            </div>
          )
        })}
      </div>

      {activeItem && (
        <div className="f-panel p-5" data-matchup-guidance={activeItem.item}>
          <div className="flex flex-wrap items-center gap-2.5">
            <img src={thumb(activeItem.item)} alt="" className="size-7 rounded-lg object-cover" />
            <h3 className="f-display text-[15px] font-semibold text-[var(--f-ink)]">{activeItem.item}</h3>
            {activeItem.alt && <FieldTag>Alt</FieldTag>}
            <FieldTag tone="amber">{MATCH_STAGE_LABELS[activeItem.stage].label}</FieldTag>
            {counterAssets[activeItem.item]?.slot && (
              <FieldTag>{counterAssets[activeItem.item].slot}</FieldTag>
            )}
            {counterAssets[activeItem.item]?.cost ? (
              <span className="f-num text-[11.5px] text-[var(--f-mute)]">
                {counterAssets[activeItem.item].cost.toLocaleString()} souls
              </span>
            ) : null}
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[var(--f-line)] bg-[var(--f-ground)] p-3.5">
              <div className="f-num text-[11px] font-semibold uppercase tracking-wider text-[var(--f-amber)]">
                When to buy
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--f-ink)]">{activeItem.whenToBuy}</p>
            </div>
            <div className="rounded-xl border border-[var(--f-line)] bg-[var(--f-ground)] p-3.5">
              <div className="f-num text-[11px] font-semibold uppercase tracking-wider text-[var(--f-amber)]">
                How to use
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--f-ink)]">{activeItem.howToUse}</p>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
