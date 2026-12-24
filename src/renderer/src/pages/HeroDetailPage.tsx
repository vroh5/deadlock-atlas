import type { ReactNode } from 'react'
import { ArrowLeft, FlaskConical, ListOrdered, PackageOpen, ShieldAlert, Swords } from 'lucide-react'
import {
  MODE_LABELS,
  type AbilityOrderView,
  type BuildView,
  type CounterStage,
  type HeroCounterItemsView,
  type HeroDetailView,
  type ItemPerfView,
  type MatchupView
} from '@shared/types'
import { SLOT_COLORS } from '@shared/tiers'
import { compactNumber, formatMinutes } from '@shared/format'
import { getHeroCounters, getHeroDetail } from '@/lib/data'
import { useAsync } from '@/lib/hooks'
import { useAtlas } from '@/state/AtlasContext'
import { navigate } from '@/lib/router'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/Feedback'
import { HeroAvatar, ItemImage } from '@/components/ui/HeroImage'
import {
  FieldBar,
  FieldEmpty,
  FieldError,
  FieldModeTabs,
  FieldPage,
  FieldRefresh,
  FieldTag,
  FieldTier
} from '@/components/field'

function hueOf(heroId: number): number {
  return (heroId * 47 + 13) % 360
}

export function HeroDetailPage({ heroId }: { heroId: number }): ReactNode {
  const { mode, setMode } = useAtlas()
  const detail = useAsync(() => getHeroDetail(heroId, mode), [heroId, mode], { keepPrevious: true })
  const counterItems = useAsync(() => getHeroCounters(), [])
  const data = detail.data

  const backRow = (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <button
        type="button"
        onClick={() => navigate('/heroes')}
        className="f-btn f-btn--quiet -ml-2 !h-8 !px-2 text-[12px]"
      >
        <ArrowLeft className="size-3.5" aria-hidden /> All heroes
      </button>
      <div className="flex items-center gap-2">
        <FieldModeTabs value={mode} onChange={setMode} />
        <FieldRefresh loading={detail.loading} onClick={detail.reload} label="Refresh hero data" />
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
        <div className="f-panel p-5" aria-busy="true" aria-label="Loading hero">
          <Skeleton className="h-5 w-48 rounded-md" />
          <Skeleton className="mt-3 h-10 w-64 rounded-md" />
          <Skeleton className="mt-5 h-16 w-full rounded-lg" />
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="f-panel p-5">
            <Skeleton className="h-5 w-32 rounded-md" />
            <div className="mt-4 space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-9 w-full rounded-md" />
              ))}
            </div>
          </div>
          <div className="f-panel p-5">
            <Skeleton className="h-5 w-32 rounded-md" />
            <div className="mt-4 space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-9 w-full rounded-md" />
              ))}
            </div>
          </div>
        </div>
      </FieldPage>
    )
  }

  return (
    <FieldPage>
      {backRow}
      <HeroDetailContent data={data} counterItems={counterItems.data?.[heroId] ?? null} />
    </FieldPage>
  )
}

function HeroDetailContent({
  data,
  counterItems
}: {
  data: HeroDetailView
  counterItems: HeroCounterItemsView | null
}): ReactNode {
  const { hero, stats } = data
  const hue = hueOf(hero.id)
  const strong = stats.winRate >= 50

  return (
    <div>
      {/* ----------------------------------------------------------- header */}
      <header className="border-b border-[var(--f-line)] pb-7">
        <div className="flex flex-wrap items-start gap-5">
          <HeroAvatar src={hero.card} name={hero.name} hue={hue} size="xl" className="size-[88px] rounded-2xl border border-[var(--f-line)]" />
          <div className="min-w-0 flex-1 basis-[280px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <FieldTag tone="amber" className="capitalize">
                {hero.role || 'Hero'}
              </FieldTag>
              <FieldTier tier={stats.tier} label />
              {stats.rank > 0 && <FieldTag>Rank #{stats.rank}</FieldTag>}
              <FieldTag>{MODE_LABELS[data.mode]}, last 30 days</FieldTag>
            </div>
            <h1 className="f-display mt-2.5 text-[34px] leading-none font-bold tracking-tight text-[var(--f-ink)] sm:text-[42px]">
              {hero.name}
            </h1>
            {hero.description && (
              <p className="mt-3 max-w-[68ch] text-[13px] leading-relaxed text-[var(--f-dim)]">{hero.description}</p>
            )}
            {hero.tags.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {hero.tags.slice(0, 4).map((t) => (
                  <span
                    key={t}
                    className="rounded-md border border-[var(--f-line)] px-2 py-0.5 text-[10.5px] text-[var(--f-mute)] capitalize"
                  >
                    {t.replace(/_/g, ' ')}
                  </span>
                ))}
                {hero.complexity > 0 && (
                  <span className="f-num rounded-md border border-[var(--f-line)] px-2 py-0.5 text-[10.5px] text-[var(--f-mute)]">
                    Complexity {hero.complexity}/3
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* stat band */}
        <div className="f-panel mt-6 grid grid-cols-2 sm:grid-cols-4" aria-label="Hero stats">
          <div className="border-r border-b border-[var(--f-line)] px-4 py-3.5 sm:border-b-0">
            <p className="f-kicker">Win rate</p>
            <p className={cn('f-num mt-2 text-[26px] leading-none font-bold', strong ? 'text-[var(--f-win)]' : 'text-[var(--f-loss)]')}>
              {stats.winRate.toFixed(1)}
              <span className="ml-0.5 text-[15px] text-[var(--f-dim)]">%</span>
            </p>
            <FieldBar value={stats.winRate} tone={strong ? 'win' : 'loss'} className="mt-3 h-1" />
          </div>
          <div className="border-b border-[var(--f-line)] px-4 py-3.5 sm:border-r sm:border-b-0">
            <p className="f-kicker">Pick rate</p>
            <p className="f-num mt-2 text-[26px] leading-none font-bold text-[var(--f-ink)]">
              {stats.pickRate.toFixed(1)}
              <span className="ml-0.5 text-[15px] text-[var(--f-dim)]">%</span>
            </p>
            <p className="mt-3 text-[11px] text-[var(--f-mute)]">Share of {MODE_LABELS[data.mode]} games</p>
          </div>
          <div className="border-r border-[var(--f-line)] px-4 py-3.5">
            <p className="f-kicker">Sample size</p>
            <p className="f-num mt-2 text-[26px] leading-none font-bold text-[var(--f-ink)]">{compactNumber(stats.matches)}</p>
            <p className="mt-3 text-[11px] text-[var(--f-mute)]">Matches in the last 30 days</p>
          </div>
          <div className="px-4 py-3.5">
            <p className="f-kicker">KDA</p>
            <p className="f-num mt-2 text-[26px] leading-none font-bold text-[var(--f-ink)]">{stats.kda.toFixed(2)}</p>
            <p className="mt-3 text-[11px] text-[var(--f-mute)]">Kills plus assists per death</p>
          </div>
        </div>
      </header>

      {/* --------------------------------------------------------- matchups */}
      <section className="mt-6 grid gap-4 lg:grid-cols-2" aria-label="Matchups">
        <MatchupList
          icon={<ShieldAlert className="size-4" aria-hidden />}
          title="Counters"
          hint={`Enemies with the highest win rate against ${hero.name}`}
          rows={data.counters}
          kind="against"
        />
        <MatchupList
          icon={<Swords className="size-4" aria-hidden />}
          title="Strong against"
          hint={`${hero.name}'s win rate versus each enemy hero`}
          rows={data.favored}
          kind="for"
        />
      </section>

      {/* ---------------------------------------------------- counter items */}
      {counterItems && <CounterItemsSection heroName={hero.name} data={counterItems} />}

      {/* ----------------------------------------------------------- builds */}
      <section className="mt-8" aria-labelledby="hd-builds-head">
        <div className="mb-3.5">
          <h2 id="hd-builds-head" className="f-display text-[20px] font-bold tracking-tight text-[var(--f-ink)]">
            Top community builds
          </h2>
          <p className="mt-1 text-[12px] text-[var(--f-dim)]">
            Most-played builds on {hero.name} in the last 30 days. Items are ordered as the build lists them.
          </p>
        </div>
        {data.builds.length === 0 ? (
          <FieldEmpty
            icon={<PackageOpen className="size-4" aria-hidden />}
            title="No build data for this mode yet"
            hint="Community builds appear once enough matches have been recorded for this hero."
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {data.builds.map((b) => (
              <BuildCard key={b.buildId} build={b} />
            ))}
          </div>
        )}
      </section>

      {/* --------------------------------------------------- skill order + items */}
      <section className="mt-6 grid items-start gap-4 lg:grid-cols-2">
        <div className="f-panel p-4 sm:p-5">
          <h2 className="f-display text-[16px] font-semibold tracking-tight text-[var(--f-ink)]">Skill order</h2>
          <p className="mt-1 text-[11.5px] text-[var(--f-mute)]">Highest win-rate ability upgrade paths</p>
          <div className="mt-4">
            {data.abilities.length === 0 ? (
              <FieldEmpty
                icon={<ListOrdered className="size-4" aria-hidden />}
                title="No skill-order data yet"
                hint="Ability order statistics need a larger sample of matches for this hero."
              />
            ) : (
              <div className="space-y-2">
                {data.abilities.map((a, i) => (
                  <AbilityOrderRow key={i} order={a} index={i} />
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="f-panel p-4 sm:p-5">
          <h2 className="f-display text-[16px] font-semibold tracking-tight text-[var(--f-ink)]">Best items on {hero.name}</h2>
          <p className="mt-1 text-[11.5px] text-[var(--f-mute)]">Win rate when purchased, pick rate among this hero&apos;s games</p>
          <div className="mt-4">
            {data.items.length === 0 ? (
              <FieldEmpty
                icon={<FlaskConical className="size-4" aria-hidden />}
                title="No item data yet"
                hint="Item statistics appear once enough matches with purchases are recorded."
              />
            ) : (
              <div className="space-y-0.5">
                {data.items.map((item) => (
                  <ItemPerfRow key={item.itemId} item={item} />
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}

/* ------------------------------------------------------------------ pieces */

const COUNTER_STAGES: Array<{ key: CounterStage; label: string; cost: string }> = [
  { key: 'early', label: 'Early', cost: '800–1,600 souls' },
  { key: 'mid', label: 'Mid', cost: '3,200 souls' },
  { key: 'late', label: 'Late', cost: '6,400 souls' }
]

function CounterItemsSection({ heroName, data }: { heroName: string; data: HeroCounterItemsView }): ReactNode {
  return (
    <section className="mt-8" aria-labelledby="hd-counters-head">
      <div className="mb-3.5">
        <h2 id="hd-counters-head" className="f-display text-[20px] font-bold tracking-tight text-[var(--f-ink)]">
          Counter items against {heroName}
        </h2>
        <p className="mt-1 text-[12px] text-[var(--f-dim)]">
          Normal shop items that answer this hero&apos;s main threats. Event and seasonal items are not included.
        </p>
      </div>
      {data.weakPoints.length > 0 && (
        <div className="mb-3.5 flex flex-wrap items-center gap-1.5">
          <span className="f-kicker mr-1">Weak points</span>
          {data.weakPoints.map((w) => (
            <FieldTag key={w} tone="loss">
              {w}
            </FieldTag>
          ))}
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-3">
        {COUNTER_STAGES.map((stage) => (
          <div key={stage.key} className="f-panel p-4">
            <div className="flex items-baseline justify-between gap-2 border-b border-[var(--f-line)] pb-2.5">
              <h3 className="f-display text-[14px] font-semibold text-[var(--f-ink)]">{stage.label}</h3>
              <span className="f-num text-[10.5px] text-[var(--f-mute)]">{stage.cost}</span>
            </div>
            {data.rows[stage.key].length === 0 ? (
              <p className="mt-3 rounded-lg border border-dashed border-[var(--f-line)] px-3 py-4 text-center text-[11.5px] text-[var(--f-mute)]">
                No counter item for this stage yet.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-[var(--f-line)]">
                {data.rows[stage.key].map((it) => (
                  <li key={it.itemId} className="flex items-center gap-2.5 py-2">
                    <ItemImage
                      src={it.image}
                      name={`${it.name}: ${it.reason}`}
                      className="size-9 rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)] p-0.5"
                    />
                    <div className="min-w-0">
                      <p className="f-display truncate text-[12px] font-semibold text-[var(--f-ink)]">{it.name}</p>
                      <p className="f-num mt-0.5 truncate text-[11px] text-[var(--f-mute)]">{it.reason}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}

function MatchupList({
  icon,
  title,
  hint,
  rows,
  kind
}: {
  icon: ReactNode
  title: string
  hint: string
  rows: MatchupView[]
  kind: 'against' | 'for'
}): ReactNode {
  return (
    <div className="f-panel p-4 sm:p-5">
      <div className="mb-3 flex items-start gap-2.5 border-b border-[var(--f-line)] pb-3">
        <span className={cn('mt-0.5 shrink-0', kind === 'against' ? 'text-[var(--f-loss)]' : 'text-[var(--f-win)]')}>{icon}</span>
        <div>
          <h2 className="f-display text-[15px] font-semibold tracking-tight text-[var(--f-ink)]">{title}</h2>
          <p className="mt-0.5 text-[11.5px] text-[var(--f-mute)]">{hint}</p>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[var(--f-line)] px-4 py-6 text-center text-[11.5px] text-[var(--f-mute)]">
          Not enough matchup data in this mode yet.
        </p>
      ) : (
        <div>
          {rows.map((m, i) => {
            const strong = m.winRate >= 52
            const weak = m.winRate < 50
            return (
              <button
                key={m.heroId}
                type="button"
                onClick={() => navigate(`/heroes/${m.heroId}`)}
                className="group flex w-full items-center gap-3 rounded-md px-1.5 py-2 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--f-ink)_4%,transparent)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--f-amber)]"
                title={`Open ${m.name}`}
              >
                <span className="f-num w-4 shrink-0 text-right text-[10.5px] text-[var(--f-mute)]">{i + 1}</span>
                <HeroAvatar src={m.image} name={m.name} hue={hueOf(m.heroId)} size="sm" />
                <span className="f-display w-[86px] shrink-0 truncate text-[12.5px] font-semibold text-[var(--f-ink)]">{m.name}</span>
                <span className="min-w-0 flex-1">
                  <FieldBar value={m.winRate} tone={strong ? 'win' : weak ? 'loss' : 'amber'} />
                </span>
                <span
                  className={cn(
                    'f-num w-[48px] shrink-0 text-right text-[12px] font-semibold',
                    strong ? 'text-[var(--f-win)]' : weak ? 'text-[var(--f-loss)]' : 'text-[var(--f-ink)]'
                  )}
                >
                  {m.winRate.toFixed(1)}%
                </span>
                <span className="f-num hidden w-[64px] shrink-0 text-right text-[10.5px] text-[var(--f-mute)] sm:block">
                  {compactNumber(m.matches)} games
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function BuildCard({ build }: { build: BuildView }): ReactNode {
  const strong = build.winRate >= 52
  const weak = build.winRate < 50
  return (
    <div className="f-panel p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="f-display truncate text-[13.5px] font-semibold text-[var(--f-ink)]">{build.name}</p>
          {build.description && (
            <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-[var(--f-dim)]">{build.description}</p>
          )}
        </div>
        <div className="shrink-0 text-right">
          <p className={cn('f-num text-[20px] leading-none font-bold', strong ? 'text-[var(--f-win)]' : weak ? 'text-[var(--f-loss)]' : 'text-[var(--f-ink)]')}>
            {build.winRate.toFixed(1)}%
          </p>
          <p className="f-num mt-1 text-[10.5px] text-[var(--f-mute)]">{compactNumber(build.matches)} games</p>
        </div>
      </div>
      <div className="mt-3.5 flex flex-wrap gap-1.5">
        {build.items.slice(0, 14).map((it) => (
          <ItemImage
            key={it.id}
            src={it.image}
            name={it.name}
            className="size-8 rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)] p-0.5"
          />
        ))}
        {build.items.length === 0 && (
          <span className="text-[11.5px] text-[var(--f-mute)]">Item list is not available for this build.</span>
        )}
        {build.items.length > 14 && (
          <span className="f-num grid size-8 place-items-center rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)] text-[10px] font-medium text-[var(--f-mute)]">
            +{build.items.length - 14}
          </span>
        )}
      </div>
      <FieldBar value={build.winRate} tone={strong ? 'win' : weak ? 'loss' : 'amber'} className="mt-3.5 h-1" />
    </div>
  )
}

function AbilityOrderRow({ order, index }: { order: AbilityOrderView; index: number }): ReactNode {
  const strong = order.winRate >= 51
  return (
    <div className="rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)] p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="f-kicker">Order {index + 1}</span>
        <div className="flex items-center gap-1.5">
          <FieldTag>{compactNumber(order.matches)} games</FieldTag>
          <FieldTag tone={strong ? 'win' : 'neutral'}>{order.winRate.toFixed(1)}% WR</FieldTag>
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {order.abilities.slice(0, 12).map((ab, idx) => {
          const t = order.avgUpgradeTimes[idx]
          return (
            <ItemImage
              key={`${ab.id}-${idx}`}
              src={ab.image}
              name={t && t > 0 ? `${ab.name}, avg ${formatMinutes(t)}` : ab.name}
              className="size-8 rounded-lg border border-[var(--f-line)] bg-[var(--f-panel)] p-0.5"
            />
          )
        })}
        {order.abilities.length === 0 && <span className="text-[11.5px] text-[var(--f-mute)]">Ability list unavailable.</span>}
      </div>
    </div>
  )
}

function ItemPerfRow({ item }: { item: ItemPerfView }): ReactNode {
  const strong = item.winRate >= 52
  const weak = item.winRate < 49
  return (
    <div className="flex items-center gap-3 rounded-md px-1.5 py-2 transition-colors hover:bg-[color-mix(in_srgb,var(--f-ink)_3%,transparent)]">
      <ItemImage
        src={item.image}
        name={item.name}
        className="size-9 rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)] p-0.5"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="f-display truncate text-[12.5px] font-semibold text-[var(--f-ink)]">{item.name}</span>
          {item.slot && (
            <span
              className="size-1.5 shrink-0 rounded-full"
              style={{ background: SLOT_COLORS[item.slot] ?? 'var(--f-mute)' }}
              title={item.slot}
            />
          )}
          {item.tier > 0 && <span className="f-num shrink-0 text-[10.5px] text-[var(--f-mute)]">T{item.tier}</span>}
        </div>
        <div className="mt-1.5 flex items-center gap-2.5">
          <FieldBar value={item.winRate} tone={strong ? 'win' : weak ? 'loss' : 'amber'} className="h-1 max-w-[150px] flex-1" />
          <span className="f-num shrink-0 text-[10.5px] whitespace-nowrap text-[var(--f-mute)]">
            {item.pickRate.toFixed(1)}% pick, {compactNumber(item.matches)} games
          </span>
        </div>
      </div>
      <span
        className={cn(
          'f-num w-[48px] shrink-0 text-right text-[12px] font-semibold',
          strong ? 'text-[var(--f-win)]' : weak ? 'text-[var(--f-loss)]' : 'text-[var(--f-ink)]'
        )}
      >
        {item.winRate.toFixed(1)}%
      </span>
    </div>
  )
}
