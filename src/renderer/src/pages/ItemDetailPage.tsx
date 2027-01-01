import { useMemo, type ReactNode } from 'react'
import { ArrowLeft, Boxes, Clock, Crosshair, HeartPulse, Layers, ShieldAlert, Sparkles, Users } from 'lucide-react'
import {
  MODE_LABELS,
  type HeroCountersPayload,
  type HeroInfo,
  type ItemDetailView
} from '@shared/types'
import { SLOT_COLORS } from '@shared/tiers'
import { compactNumber, formatMinutes, formatNumber } from '@shared/format'
import { getHeroCounters, getHeroesCached, getItemDetail } from '@/lib/data'
import { useAsync, type AsyncState } from '@/lib/hooks'
import { useAtlas } from '@/state/AtlasContext'
import { navigate } from '@/lib/router'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/Feedback'
import { HeroAvatar, ItemImage } from '@/components/ui/HeroImage'
import {
  FieldBar,
  FieldError,
  FieldModeTabs,
  FieldPage,
  FieldRefresh,
  FieldTag
} from '@/components/field'
import { PatchChanges, SectionHeading } from '@/components/intel/shared'

function slotColor(slot: string): string {
  return SLOT_COLORS[slot.toLowerCase()] ?? 'var(--f-amber)'
}

function slotLabel(slot: string): string {
  if (!slot) return 'Upgrade'
  return slot.charAt(0).toUpperCase() + slot.slice(1)
}

function SlotIcon({ slot, className }: { slot: string; className?: string }): ReactNode {
  const key = slot.toLowerCase()
  if (key === 'weapon') return <Crosshair className={className} aria-hidden />
  if (key === 'spirit') return <Sparkles className={className} aria-hidden />
  if (key === 'vitality') return <HeartPulse className={className} aria-hidden />
  return <Layers className={className} aria-hidden />
}

export function ItemDetailPage({ itemId }: { itemId: number }): ReactNode {
  const { mode, setMode } = useAtlas()
  const detail = useAsync(() => getItemDetail(itemId, mode), [itemId, mode], { keepPrevious: true })
  const counters = useAsync(() => getHeroCounters(), [])
  const heroes = useAsync(() => getHeroesCached(), [])
  const data = detail.data

  const backRow = (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <button
        type="button"
        onClick={() => navigate('/items')}
        className="f-btn f-btn--quiet -ml-2 !h-8 !px-2 text-[12px]"
      >
        <ArrowLeft className="size-3.5" aria-hidden /> All items
      </button>
      <div className="flex items-center gap-2">
        <FieldModeTabs value={mode} onChange={setMode} />
        <FieldRefresh loading={detail.loading} onClick={detail.reload} label="Refresh item data" />
      </div>
    </div>
  )

  if (detail.error && !data) {
    return (
      <FieldPage>
        {backRow}
        <FieldError message={detail.error} onRetry={detail.reload} />
      </FieldPage>
    )
  }

  if (!data) {
    return (
      <FieldPage>
        {backRow}
        <div className="f-panel p-5" aria-busy="true" aria-label="Loading item">
          <div className="flex items-center gap-4">
            <Skeleton className="size-24 rounded-2xl" />
            <div className="space-y-2.5">
              <Skeleton className="h-8 w-56 rounded-md" />
              <Skeleton className="h-4 w-40 rounded-md" />
            </div>
          </div>
          <Skeleton className="mt-6 h-16 w-full rounded-lg" />
        </div>
      </FieldPage>
    )
  }

  return (
    <FieldPage>
      {backRow}
      <ItemDetailContent
        data={data}
        counters={counters.data ?? null}
        heroes={heroes.data ?? []}
      />
    </FieldPage>
  )
}

function ItemDetailContent({
  data,
  counters,
  heroes
}: {
  data: ItemDetailView
  counters: HeroCountersPayload | null
  heroes: HeroInfo[]
}): ReactNode {
  const { item, perf } = data
  const color = slotColor(item.slot)
  const strong = perf ? perf.winRate >= 52 : false
  const weak = perf ? perf.winRate < 49 : false

  const counterHeroes = useMemo(() => {
    if (!counters) return []
    const name = item.name.trim().toLowerCase()
    const out: Array<{ heroId: number; name: string; image: string; stages: string[] }> = []
    for (const [key, view] of Object.entries(counters)) {
      const heroId = Number(key)
      const hero = heroes.find((h) => h.id === heroId)
      if (!hero) continue
      const stages: string[] = []
      if (view.rows.early.some((r) => r.name.trim().toLowerCase() === name)) stages.push('Lane')
      if (view.rows.mid.some((r) => r.name.trim().toLowerCase() === name)) stages.push('Mid')
      if (view.rows.late.some((r) => r.name.trim().toLowerCase() === name)) stages.push('Late')
      if (stages.length > 0) out.push({ heroId, name: hero.name, image: hero.image, stages })
    }
    return out.sort((a, b) => b.stages.length - a.stages.length || a.name.localeCompare(b.name))
  }, [counters, heroes, item.name])

  const openHero = (heroId: number): void => navigate(`/heroes/${heroId}`)

  return (
    <div>
      {/* ----------------------------------------------------------- header */}
      <header className="intel-hero relative overflow-hidden rounded-2xl border border-[var(--f-line)] bg-[var(--f-panel)]">
        <div
          className="pointer-events-none absolute inset-0"
          aria-hidden
          style={{
            background: `radial-gradient(520px 220px at 12% 0%, color-mix(in srgb, ${color} 26%, transparent), transparent 70%)`
          }}
        />
        <div className="relative p-5 sm:p-7">
          <div className="flex flex-wrap items-start gap-5">
            <span
              className="intel-item-glow grid size-[108px] shrink-0 place-items-center rounded-2xl border border-[var(--f-line)] bg-[var(--f-ground)] sm:size-[124px]"
              style={{ ['--slot' as string]: color }}
            >
              <ItemImage
                src={item.image}
                name={item.name}
                loading="eager"
                className="size-[84px] rounded-xl p-0 sm:size-[98px]"
              />
            </span>
            <div className="min-w-0 flex-1 basis-[280px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <FieldTag tone="amber" className="capitalize">
                  <SlotIcon slot={item.slot} className="size-3" />
                  {slotLabel(item.slot)}
                </FieldTag>
                {item.tier > 0 && (
                  <span className="f-num inline-flex h-5 items-center rounded border border-[var(--f-line)] px-1.5 text-[11px] font-bold text-[var(--f-ink)]">
                    Tier {item.tier}
                  </span>
                )}
                <FieldTag>{item.activation}</FieldTag>
                {item.cooldown && (
                  <FieldTag>
                    <Clock className="size-3" aria-hidden /> Cooldown {item.cooldown}
                  </FieldTag>
                )}
              </div>
              <h1 className="f-display mt-2.5 text-[34px] leading-none font-bold tracking-tight text-[var(--f-ink)] sm:text-[42px]">
                {item.name}
              </h1>
              <p className="mt-2.5 flex items-baseline gap-1.5">
                <span className="f-num text-[22px] leading-none font-bold text-[var(--f-amber)]">{formatNumber(item.cost)}</span>
                <span className="text-[12px] text-[var(--f-mute)]">souls</span>
              </p>
            </div>
          </div>

          {/* stat band */}
          {perf ? (
            <div className="f-panel mt-6 grid grid-cols-2 sm:grid-cols-5" aria-label="Item stats">
              <div className="border-r border-b border-[var(--f-line)] px-4 py-3.5 sm:border-b-0">
                <p className="f-kicker">Win rate</p>
                <p className={cn('f-num mt-2 text-[26px] leading-none font-bold', strong ? 'text-[var(--f-win)]' : weak ? 'text-[var(--f-loss)]' : 'text-[var(--f-ink)]')}>
                  {perf.winRate.toFixed(1)}
                  <span className="ml-0.5 text-[15px] text-[var(--f-dim)]">%</span>
                </p>
                <div className="mt-3">
                  <FieldBar value={perf.winRate} tone={strong ? 'win' : weak ? 'loss' : 'amber'} className="h-1" />
                </div>
              </div>
              <div className="border-b border-[var(--f-line)] px-4 py-3.5 sm:border-r sm:border-b-0">
                <p className="f-kicker">Buy rate</p>
                <p className="f-num mt-2 text-[26px] leading-none font-bold text-[var(--f-ink)]">
                  {perf.pickRate.toFixed(1)}
                  <span className="ml-0.5 text-[15px] text-[var(--f-dim)]">%</span>
                </p>
                <p className="mt-3 text-[11px] text-[var(--f-mute)]">Share of {MODE_LABELS[data.mode]} games</p>
              </div>
              <div className="border-r border-[var(--f-line)] px-4 py-3.5">
                <p className="f-kicker">Games bought</p>
                <p className="f-num mt-2 text-[26px] leading-none font-bold text-[var(--f-ink)]">{compactNumber(perf.matches)}</p>
                <p className="mt-3 text-[11px] text-[var(--f-mute)]">Matches in the last 30 days</p>
              </div>
              <div className="border-r border-b border-[var(--f-line)] px-4 py-3.5 sm:border-b-0">
                <p className="f-kicker">Avg buy time</p>
                <p className="f-num mt-2 text-[26px] leading-none font-bold text-[var(--f-ink)]">
                  {perf.avgBuyTimeS !== null ? formatMinutes(perf.avgBuyTimeS) : 'n/a'}
                </p>
                <p className="mt-3 text-[11px] text-[var(--f-mute)]">Match clock when players buy it</p>
              </div>
              <div className="px-4 py-3.5">
                <p className="f-kicker">Cooldown</p>
                <p className="f-num mt-2 text-[26px] leading-none font-bold text-[var(--f-ink)]">{item.cooldown ?? 'None'}</p>
                <p className="mt-3 text-[11px] text-[var(--f-mute)]">{item.isActive ? 'Active item cooldown' : 'Passive item'}</p>
              </div>
            </div>
          ) : (
            <div className="f-panel mt-6 flex flex-wrap items-center justify-between gap-2 px-4 py-3.5">
              <p className="text-[12px] text-[var(--f-mute)]">
                Not enough {MODE_LABELS[data.mode]} purchases in the last 30 days to show win rate, buy rate or best heroes for
                this item.
              </p>
              {item.cooldown && (
                <p className="f-num text-[12px] font-semibold text-[var(--f-ink)]">Cooldown {item.cooldown}</p>
              )}
            </div>
          )}
        </div>
      </header>

      {/* --------------------------------------------------------- effects */}
      {(item.description || item.effects.length > 0 || item.isActive) && (
        <section className="mt-8" aria-labelledby="id-effects-head">
          <SectionHeading
            id="id-effects-head"
            title="Passive and active effects"
            hint="Effect text exactly as the game data stores it."
          />
          <div className="f-panel space-y-3 p-4 sm:p-5">
            {item.isActive && (
              <div className="flex flex-wrap items-center gap-2">
                <FieldTag tone="amber">Active</FieldTag>
                {item.cooldown && <FieldTag>Cooldown {item.cooldown}</FieldTag>}
                <FieldTag>{item.activation}</FieldTag>
              </div>
            )}
            {item.description && (
              <p className="text-[13px] leading-relaxed whitespace-pre-line text-[var(--f-dim)]">{item.description}</p>
            )}
            {item.effects.map((eff, i) => (
              <div key={i} className="flex items-start gap-2.5 rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)] p-3">
                <FieldTag tone={eff.kind === 'Active' ? 'amber' : 'neutral'} className="mt-px shrink-0">
                  {eff.kind}
                </FieldTag>
                <p className="min-w-0 text-[12.5px] leading-relaxed whitespace-pre-line text-[var(--f-dim)]">{eff.text}</p>
              </div>
            ))}
            {!item.description && item.effects.length === 0 && (
              <p className="text-[12px] text-[var(--f-mute)]">The game data has no effect text for this item.</p>
            )}
          </div>
        </section>
      )}

      {/* ----------------------------------------------------- stats + upgrades */}
      {(item.stats.length > 0 || item.bonuses.length > 0) && (
        <section className="mt-8 grid items-start gap-4 lg:grid-cols-2">
          <div>
            <SectionHeading id="id-stats-head" title="All stats" hint="Every labelled stat on this item." />
            {item.stats.length === 0 ? (
              <div className="f-panel px-4 py-6 text-center text-[12px] text-[var(--f-mute)]">No stat values listed.</div>
            ) : (
              <dl className="f-panel grid grid-cols-1 gap-px overflow-hidden bg-[var(--f-line)] sm:grid-cols-2">
                {item.stats.map((s, i) => (
                  <div key={`${s.label}-${i}`} className="flex items-baseline justify-between gap-3 bg-[var(--f-panel)] px-4 py-2.5">
                    <dt className="text-[12px] text-[var(--f-dim)]">{s.label}</dt>
                    <dd className="f-num shrink-0 text-[13px] font-semibold text-[var(--f-ink)]">{s.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
          <div>
            <SectionHeading id="id-upgrades-head" title="Upgrades" hint="Stat bonuses stored in the item upgrade data." />
            {item.bonuses.length === 0 ? (
              <div className="f-panel px-4 py-6 text-center text-[12px] text-[var(--f-mute)]">No upgrade bonuses listed.</div>
            ) : (
              <ul className="f-panel grid grid-cols-1 gap-px overflow-hidden bg-[var(--f-line)] sm:grid-cols-2">
                {item.bonuses.map((b, i) => (
                  <li key={`${b.label}-${i}`} className="flex items-baseline justify-between gap-3 bg-[var(--f-panel)] px-4 py-2.5">
                    <span className="text-[12px] text-[var(--f-dim)]">{b.label}</span>
                    <span className="f-num shrink-0 text-[13px] font-semibold text-[var(--f-win)]">{b.bonus}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {/* -------------------------------------------------- best heroes + counters */}
      <section className="mt-8 grid items-start gap-4 lg:grid-cols-2" aria-label="Heroes">
        <div className="f-panel p-4 sm:p-5">
          <div className="mb-3.5 flex items-start gap-2.5 border-b border-[var(--f-line)] pb-3">
            <Users className="mt-0.5 size-4 shrink-0 text-[var(--f-win)]" aria-hidden />
            <div>
              <h2 className="f-display text-[15px] font-semibold tracking-tight text-[var(--f-ink)]">Best heroes</h2>
              <p className="mt-0.5 text-[11.5px] text-[var(--f-mute)]">
                Highest win rate when buying {item.name}, last 30 days of {MODE_LABELS[data.mode]} matches
              </p>
            </div>
          </div>
          {data.bestHeroes.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[var(--f-line)] px-4 py-6 text-center text-[11.5px] text-[var(--f-mute)]">
              No hero has enough purchases of this item in this mode yet.
            </p>
          ) : (
            <div>
              {data.bestHeroes.map((h, i) => {
                const s = h.winRate >= 52
                const w = h.winRate < 50
                return (
                  <button
                    key={h.heroId}
                    type="button"
                    onClick={() => openHero(h.heroId)}
                    title={`Open ${h.name}`}
                    className="group flex w-full items-center gap-3 rounded-md px-1.5 py-2 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--f-ink)_4%,transparent)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--f-amber)]"
                  >
                    <span className="f-num w-4 shrink-0 text-right text-[10.5px] text-[var(--f-mute)]">{i + 1}</span>
                    <HeroAvatar src={h.image} name={h.name} hue={(h.heroId * 47 + 13) % 360} size="sm" />
                    <span className="f-display w-[86px] shrink-0 truncate text-[12.5px] font-semibold text-[var(--f-ink)]">{h.name}</span>
                    <span className="min-w-0 flex-1">
                      <FieldBar value={h.winRate} tone={s ? 'win' : w ? 'loss' : 'amber'} />
                    </span>
                    <span className={cn('f-num w-[48px] shrink-0 text-right text-[12px] font-semibold', s ? 'text-[var(--f-win)]' : w ? 'text-[var(--f-loss)]' : 'text-[var(--f-ink)]')}>
                      {h.winRate.toFixed(1)}%
                    </span>
                    <span className="f-num hidden w-[92px] shrink-0 text-right text-[10.5px] text-[var(--f-mute)] sm:block">
                      {h.pickRate.toFixed(1)}% buy · {compactNumber(h.matches)}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <div className="f-panel p-4 sm:p-5">
          <div className="mb-3.5 flex items-start gap-2.5 border-b border-[var(--f-line)] pb-3">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-[var(--f-amber)]" aria-hidden />
            <div>
              <h2 className="f-display text-[15px] font-semibold tracking-tight text-[var(--f-ink)]">Heroes it counters</h2>
              <p className="mt-0.5 text-[11.5px] text-[var(--f-mute)]">
                Enemies this item is marked as a counter pick against in the counter sheet
              </p>
            </div>
          </div>
          {counterHeroes.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[var(--f-line)] px-4 py-6 text-center text-[11.5px] text-[var(--f-mute)]">
              The counter sheet does not list this item as a counter for any hero.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {counterHeroes.map((h) => (
                <button
                  key={h.heroId}
                  type="button"
                  onClick={() => openHero(h.heroId)}
                  title={`Open ${h.name}. Counter pick for ${h.stages.join(', ')}.`}
                  className="intel-hero-chip group inline-flex items-center gap-2 rounded-full border border-[var(--f-line)] bg-[var(--f-ground)] py-1 pr-3 pl-1 text-[12px] font-semibold text-[var(--f-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--f-amber)]"
                >
                  <HeroAvatar src={h.image} name={h.name} hue={(h.heroId * 47 + 13) % 360} size="xs" />
                  {h.name}
                  <span className="f-num text-[10.5px] font-medium text-[var(--f-mute)]">{h.stages.join(' / ')}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ---------------------------------------------------- patch changes */}
      {item.patchChanges.length > 0 ? (
        <div className="mt-8">
          <PatchChanges changes={item.patchChanges} />
        </div>
      ) : (
        <section className="mt-8" aria-labelledby="id-patches-head">
          <SectionHeading id="id-patches-head" title="Latest patch changes" />
          <div className="f-panel flex items-start gap-2.5 px-4 py-4 text-[12px] leading-relaxed text-[var(--f-mute)]">
            <Boxes className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>No lines in the newest patch notes on deadlock-api.com mention {item.name}.</span>
          </div>
        </section>
      )}
    </div>
  )
}
