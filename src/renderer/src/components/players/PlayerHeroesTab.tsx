import { useState, type ReactNode } from 'react'
import { ChevronDown, RefreshCw, Swords } from 'lucide-react'
import type { MetricMap, PlayerHeroInsightsView, PlayerHeroStat, PlayerProfileView } from '@shared/types'
import { MODE_LABELS, type ModeKey } from '@shared/types'
import { compactNumber, formatDuration, formatNumber } from '@shared/format'
import { getPlayerHeroInsights, getPlayerPerformance } from '@/lib/data'
import { useAsync } from '@/lib/hooks'
import { navigate } from '@/lib/router'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/Feedback'
import { HeroImage, ItemImage } from '@/components/ui/HeroImage'
import { FieldEmpty } from '@/components/field'

function hueOf(heroId: number): number {
  return (heroId * 47 + 13) % 360
}

function metricAvg(map: MetricMap | undefined, key: string): number | null {
  return map?.[key]?.avg ?? null
}

export function PlayerHeroesTab({
  profile,
  accountId,
  mode
}: {
  profile: PlayerProfileView
  accountId: number
  mode: ModeKey
}): ReactNode {
  const perf = useAsync(() => getPlayerPerformance(accountId, mode), [accountId, mode], { keepPrevious: true })
  const [openHero, setOpenHero] = useState<number | null>(null)
  const heroes = profile.heroStats
  const byHero = perf.data?.byHero

  if (heroes.length === 0) {
    return (
      <FieldEmpty
        icon={<Swords className="size-4" aria-hidden />}
        title="No hero stats yet"
        hint="Hero statistics appear once public matches are recorded for this account."
      />
    )
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <h2 className="f-display text-[20px] font-bold tracking-tight text-[var(--f-ink)]">Heroes.</h2>
          <p className="mt-1 max-w-[80ch] text-[12px] leading-relaxed text-[var(--f-dim)]">
            Matches, win rate and KDA come from the account hero-stats endpoint across all modes. Souls, damage and healing per
            minute come from {MODE_LABELS[mode]} matches in the last {perf.data?.windowDays ?? 30} days. Open a hero to load items
            and ability order from their latest match details.
          </p>
        </div>
        {perf.loading && <span className="f-num text-[11.5px] text-[var(--f-mute)]">Loading per-minute stats…</span>}
      </div>

      {perf.error && !perf.data && (
        <div className="f-panel mb-4 flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[12px] text-[var(--f-dim)]" role="alert">
          <span>Per-minute stats did not load: {perf.error}</span>
          <button type="button" onClick={perf.reload} className="f-btn !h-8 !px-2.5 text-[12px]">
            <RefreshCw className="size-3.5" aria-hidden /> Try again
          </button>
        </div>
      )}

      <ul className="space-y-2">
        {heroes.map((h) => (
          <HeroRow
            key={h.heroId}
            hero={h}
            metrics={byHero?.[h.heroId]}
            loadingMetrics={perf.loading && !byHero}
            accountId={accountId}
            mode={mode}
            open={openHero === h.heroId}
            onToggle={() => setOpenHero((cur) => (cur === h.heroId ? null : h.heroId))}
          />
        ))}
      </ul>
    </div>
  )
}

function HeroRow({
  hero,
  metrics,
  loadingMetrics,
  accountId,
  mode,
  open,
  onToggle
}: {
  hero: PlayerHeroStat
  metrics: MetricMap | undefined
  loadingMetrics: boolean
  accountId: number
  mode: ModeKey
  open: boolean
  onToggle: () => void
}): ReactNode {
  const strong = hero.winRate >= 50
  const soulsMin = metricAvg(metrics, 'net_worth_per_min')
  const dmgMin = metricAvg(metrics, 'player_damage_per_min')
  const healMin = metricAvg(metrics, 'healing_per_min')
  const hasMetrics = soulsMin !== null || dmgMin !== null || healMin !== null

  return (
    <li className="f-panel overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-3 py-3 sm:px-4">
        <button
          type="button"
          onClick={() => navigate(`/heroes/${hero.heroId}`)}
          className="group flex min-w-0 flex-1 basis-[200px] items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--f-amber)]"
          title={`Open ${hero.name} hero page`}
        >
          <HeroImage
            src={hero.image}
            name={hero.name}
            hue={hueOf(hero.heroId)}
            loading="lazy"
            className="h-14 w-12 shrink-0 rounded-lg border border-[var(--f-line)] object-top transition-transform group-hover:-translate-y-0.5"
          />
          <span className="min-w-0">
            <span className="f-display block truncate text-[14px] font-bold text-[var(--f-ink)] group-hover:text-[var(--f-amber)]">
              {hero.name}
            </span>
            <span className="f-num mt-0.5 block text-[11.5px] text-[var(--f-mute)]">
              {hero.matches} {hero.matches === 1 ? 'match' : 'matches'} · {hero.kda.toFixed(2)} KDA
            </span>
          </span>
        </button>

        <div className="grid shrink-0 grid-cols-2 gap-x-5 gap-y-2 sm:grid-cols-4" aria-label={`${hero.name} stats`}>
          <div className="text-right">
            <p className={cn('f-num text-[18px] leading-none font-bold', strong ? 'text-[var(--f-win)]' : 'text-[var(--f-loss)]')}>
              {hero.winRate.toFixed(1)}%
            </p>
            <p className="mt-1 text-[10.5px] text-[var(--f-mute)]">win rate</p>
          </div>
          <div className="text-right">
            <p className="f-num text-[18px] leading-none font-bold text-[var(--f-ink)]">
              {loadingMetrics ? '…' : soulsMin !== null ? formatNumber(soulsMin) : '—'}
            </p>
            <p className="mt-1 text-[10.5px] text-[var(--f-mute)]">souls / min</p>
          </div>
          <div className="text-right">
            <p className="f-num text-[18px] leading-none font-bold text-[var(--f-ink)]">
              {loadingMetrics ? '…' : dmgMin !== null ? formatNumber(dmgMin) : '—'}
            </p>
            <p className="mt-1 text-[10.5px] text-[var(--f-mute)]">hero dmg / min</p>
          </div>
          <div className="text-right">
            <p className="f-num text-[18px] leading-none font-bold text-[var(--f-ink)]">
              {loadingMetrics ? '…' : healMin !== null ? formatNumber(healMin) : '—'}
            </p>
            <p className="mt-1 text-[10.5px] text-[var(--f-mute)]">healing / min</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={`hero-insight-${hero.heroId}`}
          className="f-btn !h-9 !px-3 text-[12px]"
        >
          Items &amp; ability order
          <ChevronDown className={cn('size-3.5 transition-transform', open && 'rotate-180')} aria-hidden />
        </button>
      </div>

      {open && (
        <div id={`hero-insight-${hero.heroId}`} className="border-t border-[var(--f-line)] bg-[var(--f-ground)]/60 p-3.5 sm:p-4">
          {loadingMetrics && !hasMetrics && (
            <p className="text-[11.5px] text-[var(--f-mute)]">
              Per-minute stats for this hero are not in the {MODE_LABELS[mode]} data for the last 30 days yet.
            </p>
          )}
          <HeroInsights accountId={accountId} heroId={hero.heroId} mode={mode} heroName={hero.name} />
        </div>
      )}
    </li>
  )
}

function HeroInsights({
  accountId,
  heroId,
  mode,
  heroName
}: {
  accountId: number
  heroId: number
  mode: ModeKey
  heroName: string
}): ReactNode {
  const insights = useAsync(() => getPlayerHeroInsights(accountId, heroId, mode), [accountId, heroId, mode])

  if (insights.loading && !insights.data) {
    return (
      <div className="space-y-2.5" aria-busy="true" aria-label="Loading hero items and ability order">
        <Skeleton className="h-4 w-40 rounded-md" />
        <div className="flex flex-wrap gap-1.5">
          {Array.from({ length: 10 }).map((_, i) => (
            <Skeleton key={i} className="size-9 rounded-lg" />
          ))}
        </div>
        <Skeleton className="h-4 w-40 rounded-md" />
        <Skeleton className="h-8 w-full rounded-lg" />
      </div>
    )
  }
  if (insights.error && !insights.data) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--f-dim)]" role="alert">
        <span>Could not load items for {heroName}: {insights.error}</span>
        <button type="button" onClick={insights.reload} className="f-btn !h-8 !px-2.5 text-[12px]">
          <RefreshCw className="size-3.5" aria-hidden /> Try again
        </button>
      </div>
    )
  }
  const data: PlayerHeroInsightsView | null = insights.data
  if (!data || data.matchesSampled === 0) {
    return (
      <p className="text-[12px] text-[var(--f-mute)]">
        No {MODE_LABELS[mode]} match details found for {heroName} in the loaded history, so items and ability order are hidden.
      </p>
    )
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="f-kicker">Items bought · from {data.matchesSampled} recent {data.matchesSampled === 1 ? 'match' : 'matches'}</p>
        {data.items.length === 0 ? (
          <p className="mt-1.5 text-[12px] text-[var(--f-mute)]">The sampled match details list no shop items for this hero.</p>
        ) : (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {data.items.map((it) => (
              <button
                key={it.itemId}
                type="button"
                onClick={() => navigate(`/items/${it.itemId}`)}
                title={`${it.name}: bought in ${it.matches} of ${data.matchesSampled} matches${it.avgBuyTimeS !== null ? `, average buy time ${formatDuration(it.avgBuyTimeS)}` : ''}, ${formatNumber(it.cost)} souls`}
                aria-label={`Open ${it.name}`}
                className="press flex items-center gap-1.5 rounded-lg border border-[var(--f-line)] bg-[var(--f-panel)] py-1 pr-2 pl-1 text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--f-amber)]"
              >
                <ItemImage src={it.image} name={it.name} loading="lazy" className="size-7 p-0.5" />
                <span className="min-w-0">
                  <span className="block max-w-[110px] truncate text-[11px] font-semibold text-[var(--f-ink)]">{it.name}</span>
                  <span className="f-num block text-[10px] text-[var(--f-mute)]">
                    {it.matches}/{data.matchesSampled}
                    {it.avgBuyTimeS !== null ? ` · ${formatDuration(it.avgBuyTimeS)}` : ''}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div>
        <p className="f-kicker">
          Ability order · latest sampled match{data.abilityOrderMatchId ? ` (#${data.abilityOrderMatchId})` : ''}
        </p>
        {data.abilityOrder.length === 0 ? (
          <p className="mt-1.5 text-[12px] text-[var(--f-mute)]">The match details do not list ability upgrades for this hero.</p>
        ) : (
          <ol className="mt-2 flex flex-wrap gap-1.5">
            {data.abilityOrder.map((ev, i) => (
              <li
                key={`${ev.abilityId}-${i}`}
                title={`${ev.name} ${ev.kindLabel}, level ${ev.level}, at ${formatDuration(ev.timeS)}`}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--f-line)] bg-[var(--f-panel)] py-1 pr-2 pl-1"
              >
                <span className="f-num w-4 text-right text-[10px] text-[var(--f-mute)]">{i + 1}</span>
                <ItemImage src={ev.image} name={ev.name} loading="lazy" className="size-7 p-0.5" />
                <span className="min-w-0">
                  <span className="block max-w-[110px] truncate text-[11px] font-semibold text-[var(--f-ink)]">{ev.name}</span>
                  <span className="f-num block text-[10px] text-[var(--f-mute)]">
                    Lv {ev.level} · {formatDuration(ev.timeS)}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        )}
        <p className="f-num mt-2 text-[11px] text-[var(--f-mute)]">
          Sampled matches: {compactNumber(data.matchesSampled)} · Items are ordered by how often they were bought, then by average
          buy time.
        </p>
      </div>
    </div>
  )
}
