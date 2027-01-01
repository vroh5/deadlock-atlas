import { useState, type ReactNode } from 'react'
import { ArrowLeft, ChevronDown, ChevronUp, FileClock, FlaskConical, ListOrdered, PackageOpen, ShieldAlert, Swords } from 'lucide-react'
import {
  COUNTER_ITEMS,
  getMatchupBreakdown,
  itemIconSrc,
  type CounterItemsData
} from '@shared/counterItems'
import {
  MODE_LABELS,
  type AbilityOrderView,
  type BuildView,
  type CounterItemAssetMap,
  type HeroAbilityView,
  type HeroCounterItemsView,
  type HeroDetailView,
  type HeroGameView,
  type HeroPopularStageView,
  type ItemPerfView,
  type MatchupView
} from '@shared/types'
import { MatchupBreakdownPanel } from '@/components/counters/MatchupBreakdownPanel'
import { SLOT_COLORS, TIER_STYLES } from '@shared/tiers'
import { compactNumber, formatMinutes } from '@shared/format'
import { getCounterSheet, getHeroCounters, getHeroDetail, getHeroGame } from '@/lib/data'
import { useAsync, type AsyncState } from '@/lib/hooks'
import { useAtlas } from '@/state/AtlasContext'
import { navigate } from '@/lib/router'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/Feedback'
import { HeroAvatar, HeroImage, ItemImage } from '@/components/ui/HeroImage'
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
import { PatchChanges, SectionHeading } from '@/components/intel/shared'

function hueOf(heroId: number): number {
  return (heroId * 47 + 13) % 360
}

export function HeroDetailPage({ heroId }: { heroId: number }): ReactNode {
  const { mode, setMode } = useAtlas()
  const detail = useAsync(() => getHeroDetail(heroId, mode), [heroId, mode], { keepPrevious: true })
  const game = useAsync(() => getHeroGame(heroId), [heroId])
  const counterItems = useAsync(() => getHeroCounters(), [])
  const counterSheet = useAsync(() => getCounterSheet(), [])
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
        <FieldRefresh
          loading={detail.loading || game.loading}
          onClick={() => {
            detail.reload()
            game.reload()
          }}
          label="Refresh hero data"
        />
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
      <HeroDetailContent
        data={data}
        game={game}
        counterItems={counterItems.data?.[heroId] ?? null}
        counterSheet={counterSheet.data ?? COUNTER_ITEMS}
      />
    </FieldPage>
  )
}

function HeroDetailContent({
  data,
  game,
  counterItems,
  counterSheet
}: {
  data: HeroDetailView
  game: AsyncState<HeroGameView>
  counterItems: HeroCounterItemsView | null
  counterSheet: CounterItemsData
}): ReactNode {
  const { hero, stats } = data
  const hue = hueOf(hero.id)
  const strong = stats.winRate >= 50
  const g = game.data
  const gameLoading = game.loading && !g

  const openItem = (itemId: number): void => navigate(`/items/${itemId}`)

  return (
    <div>
      {/* ----------------------------------------------------------- header */}
      <header className="intel-hero relative overflow-hidden rounded-2xl border border-[var(--f-line)] bg-[var(--f-panel)]">
        <div className="intel-hero-art pointer-events-none absolute inset-0" aria-hidden>
          <HeroImage
            src={hero.card || hero.image}
            name=""
            hue={hue}
            loading="eager"
            className="size-full object-cover object-[center_22%]"
            textClassName="hidden"
          />
          <div className="intel-hero-fade absolute inset-0" />
        </div>
        <div className="relative p-5 sm:p-7">
          <div className="flex flex-wrap items-start gap-5">
            <HeroAvatar
              src={hero.card || hero.image}
              name={hero.name}
              hue={hue}
              size="xl"
              className="size-[92px] rounded-2xl border border-white/15 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.7)]"
            />
            <div className="min-w-0 flex-1 basis-[280px]">
              <div className="flex flex-wrap items-center gap-1.5">
                {hero.heroType && (
                  <FieldTag tone="amber" className="capitalize">
                    {hero.heroType}
                  </FieldTag>
                )}
                <FieldTier tier={stats.tier} label />
                {stats.rank > 0 && <FieldTag>Rank #{stats.rank}</FieldTag>}
                <FieldTag>
                  {MODE_LABELS[data.mode]}, last 30 days
                </FieldTag>
              </div>
              <h1 className="f-display mt-2.5 text-[36px] leading-none font-bold tracking-tight text-[var(--f-ink)] sm:text-[46px]">
                {hero.name}
              </h1>
              {hero.role && (
                <p className="mt-2 text-[15px] leading-snug font-semibold text-[var(--f-amber)]">{hero.role}</p>
              )}
              {hero.description && (
                <p className="mt-2 max-w-[72ch] text-[13px] leading-relaxed text-[var(--f-dim)]">{hero.description}</p>
              )}
              {hero.lore && hero.lore !== hero.description && (
                <p className="mt-2 max-w-[72ch] text-[12.5px] leading-relaxed text-[var(--f-mute)]">{hero.lore}</p>
              )}
              {(hero.tags.length > 0 || hero.complexity > 0) && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {hero.tags.map((t) => (
                    <span
                      key={t}
                      className="rounded-md border border-[var(--f-line)] bg-[var(--f-panel)]/70 px-2 py-0.5 text-[10.5px] text-[var(--f-dim)] capitalize"
                    >
                      {t.replace(/_/g, ' ')}
                    </span>
                  ))}
                  {hero.complexity > 0 && (
                    <span className="f-num rounded-md border border-[var(--f-line)] bg-[var(--f-panel)]/70 px-2 py-0.5 text-[10.5px] text-[var(--f-dim)]">
                      Complexity {hero.complexity}/3
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* stat band */}
          <div className="f-panel mt-6 grid grid-cols-2 sm:grid-cols-5" aria-label="Hero stats">
            <div className="border-r border-b border-[var(--f-line)] px-4 py-3.5 sm:border-b-0">
              <p className="f-kicker">Tier</p>
              <p className="mt-2 flex items-center gap-2">
                <span
                  className="f-display f-num text-[26px] leading-none font-bold"
                  style={{ color: TIER_STYLES[stats.tier].text }}
                >
                  {stats.tier}
                </span>
                {stats.rank > 0 && <span className="f-num text-[11px] text-[var(--f-mute)]">#{stats.rank} overall</span>}
              </p>
              <p className="mt-3 text-[11px] text-[var(--f-mute)]">Win-rate tier, last 30 days</p>
            </div>
            <div className="border-b border-[var(--f-line)] px-4 py-3.5 sm:border-r sm:border-b-0">
              <p className="f-kicker">Win rate</p>
              <p className={cn('f-num mt-2 text-[26px] leading-none font-bold', strong ? 'text-[var(--f-win)]' : 'text-[var(--f-loss)]')}>
                {stats.winRate.toFixed(1)}
                <span className="ml-0.5 text-[15px] text-[var(--f-dim)]">%</span>
              </p>
              <div className="mt-3">
                <FieldBar value={stats.winRate} tone={strong ? 'win' : 'loss'} className="h-1" />
              </div>
            </div>
            <div className="border-r border-[var(--f-line)] px-4 py-3.5">
              <p className="f-kicker">Pick rate</p>
              <p className="f-num mt-2 text-[26px] leading-none font-bold text-[var(--f-ink)]">
                {stats.pickRate.toFixed(1)}
                <span className="ml-0.5 text-[15px] text-[var(--f-dim)]">%</span>
              </p>
              <p className="mt-3 text-[11px] text-[var(--f-mute)]">Share of {MODE_LABELS[data.mode]} games</p>
            </div>
            <div className="border-r border-b border-[var(--f-line)] px-4 py-3.5 sm:border-b-0">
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
        </div>
      </header>

      {/* --------------------------------------------------- game data error */}
      {game.error && !g && (
        <div className="mt-6">
          <FieldError message={game.error} onRetry={game.reload} />
        </div>
      )}

      {/* --------------------------------------------------------- abilities */}
      <section className="mt-8" aria-labelledby="hd-abilities-head">
        <SectionHeading
          id="hd-abilities-head"
          title="Abilities"
          hint="The four signature abilities for this hero, with stats, cooldown and tier upgrades."
        />
        {gameLoading ? (
          <div className="grid gap-3 md:grid-cols-2" aria-busy="true" aria-label="Loading abilities">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="f-panel space-y-2.5 p-4">
                <div className="flex items-center gap-3">
                  <Skeleton className="size-12 rounded-xl" />
                  <Skeleton className="h-5 w-40 rounded-md" />
                </div>
                <Skeleton className="h-3 w-full rounded-md" />
                <Skeleton className="h-3 w-3/4 rounded-md" />
              </div>
            ))}
          </div>
        ) : g && g.abilities.length > 0 ? (
          <div className="grid items-start gap-3 md:grid-cols-2">
            {g.abilities.map((ab) => (
              <AbilityCard key={`${ab.slot}-${ab.id}`} ability={ab} />
            ))}
          </div>
        ) : g ? (
          <p className="f-panel px-4 py-6 text-center text-[12px] text-[var(--f-mute)]">No ability data returned for this hero.</p>
        ) : null}
      </section>

      {/* -------------------------------------------------------- base stats */}
      {gameLoading ? (
        <section className="mt-8" aria-busy="true" aria-label="Loading base stats">
          <Skeleton className="mb-3.5 h-6 w-36 rounded-md" />
          <div className="f-panel grid grid-cols-2 gap-px overflow-hidden sm:grid-cols-4 lg:grid-cols-6">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="px-4 py-3">
                <Skeleton className="h-3 w-20 rounded-md" />
                <Skeleton className="mt-2 h-5 w-12 rounded-md" />
              </div>
            ))}
          </div>
        </section>
      ) : g && g.baseStats.length > 0 ? (
        <section className="mt-8" aria-labelledby="hd-basestats-head">
          <SectionHeading
            id="hd-basestats-head"
            title="Base stats"
            hint="Starting stats as stored in the game hero data, before items and upgrades."
          />
          <dl className="f-panel grid grid-cols-2 gap-px overflow-hidden bg-[var(--f-line)] sm:grid-cols-4 lg:grid-cols-6">
            {g.baseStats.map((s) => (
              <div key={s.label} className="bg-[var(--f-panel)] px-4 py-3">
                <dt className="text-[11px] leading-snug text-[var(--f-mute)]">{s.label}</dt>
                <dd className="f-num mt-1 text-[17px] leading-none font-bold text-[var(--f-ink)]">{s.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {/* ------------------------------------------------- popular by stage */}
      {g && g.popularStages.length > 0 && (
        <section className="mt-8" aria-labelledby="hd-popular-head">
          <SectionHeading
            id="hd-popular-head"
            title="Popular items by game stage"
            hint={`Most-bought items on ${hero.name}, split into early, mid and late game. Pick a row to open the item.`}
          />
          <div className="grid items-start gap-3 lg:grid-cols-3">
            {g.popularStages.map((stage) => (
              <StageCard key={stage.stage} stage={stage} onOpenItem={openItem} />
            ))}
          </div>
        </section>
      )}

      {/* --------------------------------------------------------- matchups */}
      <section className="mt-8 grid gap-4 lg:grid-cols-2" aria-label="Matchups">
        <MatchupList
          icon={<ShieldAlert className="size-4" aria-hidden />}
          title="Strong against"
          hint={`Enemies ${hero.name} beats most often (weak matchups for them)`}
          rows={data.favored}
          kind="for"
        />
        <MatchupList
          icon={<Swords className="size-4" aria-hidden />}
          title="Weak against"
          hint={`Enemies with the highest win rate against ${hero.name}`}
          rows={data.counters}
          kind="against"
        />
      </section>

      {/* ---------------------------------------------------- counter items */}
      <CounterItemsSection
        heroName={hero.name}
        data={counterItems}
        sheet={counterSheet}
      />

      {/* ----------------------------------------------------------- builds */}
      <section className="mt-8" aria-labelledby="hd-builds-head">
        <SectionHeading
          id="hd-builds-head"
          title="Top community builds"
          hint={`Most-played builds on ${hero.name} in the last 30 days. Items are ordered as the build lists them.`}
        />
        {data.builds.length === 0 ? (
          <FieldEmpty
            icon={<PackageOpen className="size-4" aria-hidden />}
            title="No build data for this mode yet"
            hint="Community builds appear once enough matches have been recorded for this hero."
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {data.builds.map((b) => (
              <BuildCard key={b.buildId} build={b} onOpenItem={openItem} />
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
                  <ItemPerfRow key={item.itemId} item={item} onOpen={openItem} />
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------- patch changes */}
      {g && g.patchChanges.length > 0 && (
        <div className="mt-8">
          <PatchChanges changes={g.patchChanges} />
        </div>
      )}
      {g && g.patchChanges.length === 0 && (
        <section className="mt-8" aria-labelledby="hd-patches-head">
          <SectionHeading id="hd-patches-head" title="Latest patch changes" />
          <div className="f-panel flex items-start gap-2.5 px-4 py-4 text-[12px] leading-relaxed text-[var(--f-mute)]">
            <FileClock className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>No lines in the newest patch notes on deadlock-api.com mention {hero.name}.</span>
          </div>
        </section>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ pieces */

function AbilityCard({ ability }: { ability: HeroAbilityView }): ReactNode {
  return (
    <article className="f-panel p-4">
      <div className="flex items-start gap-3">
        <ItemImage
          src={ability.image}
          name={ability.name}
          loading="lazy"
          className="size-12 rounded-xl border border-[var(--f-line)] bg-[var(--f-ground)] p-0.5"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="f-display text-[15px] leading-tight font-bold tracking-tight text-[var(--f-ink)]">{ability.name}</h3>
            <FieldTag tone="amber">{ability.kindLabel}</FieldTag>
            {ability.cooldown && <FieldTag>Cooldown {ability.cooldown}</FieldTag>}
          </div>
          {ability.quip && <p className="mt-1 text-[11.5px] leading-snug text-[var(--f-mute)] italic">{ability.quip}</p>}
        </div>
      </div>

      {ability.description && (
        <p className="mt-3 text-[12.5px] leading-relaxed whitespace-pre-line text-[var(--f-dim)]">{ability.description}</p>
      )}

      {ability.stats.length > 0 && (
        <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5">
          {ability.stats.map((s) => (
            <div key={s.label} className="flex items-baseline gap-1.5">
              <dt className="text-[11px] text-[var(--f-mute)]">{s.label}</dt>
              <dd className="f-num text-[12px] font-semibold text-[var(--f-ink)]">{s.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {ability.upgrades.length > 0 && (
        <div className="mt-3 space-y-2 border-t border-[var(--f-line)] pt-3">
          {ability.upgrades.map((u) => (
            <div key={u.tier} className="flex items-start gap-2.5">
              <span className="f-num mt-px inline-grid h-5 min-w-6 shrink-0 place-items-center rounded border border-[var(--f-amber)]/40 bg-[var(--f-amber)]/10 px-1.5 text-[10.5px] font-bold text-[var(--f-amber)]">
                T{u.tier}
              </span>
              <div className="min-w-0 flex-1">
                {u.description && (
                  <p className="text-[12px] leading-relaxed whitespace-pre-line text-[var(--f-dim)]">{u.description}</p>
                )}
                {u.changes.length > 0 && (
                  <p className="f-num mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[var(--f-mute)]">
                    {u.changes.map((c, i) => (
                      <span key={i}>
                        {c.label} <span className="font-semibold text-[var(--f-win)]">{c.bonus}</span>
                      </span>
                    ))}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </article>
  )
}

function StageCard({ stage, onOpenItem }: { stage: HeroPopularStageView; onOpenItem: (itemId: number) => void }): ReactNode {
  const [expanded, setExpanded] = useState(false)
  const visible = expanded ? stage.items : stage.items.slice(0, 6)
  const hiddenCount = stage.items.length - visible.length
  return (
    <div className="f-panel p-4">
      <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-[var(--f-line)] pb-2.5">
        <h3 className="f-display text-[14px] font-semibold tracking-tight text-[var(--f-ink)]">{stage.label}</h3>
        <span className="f-num text-[11px] text-[var(--f-mute)]">{stage.items.length} items</span>
      </div>
      <div className="space-y-0.5">
        {visible.map((it) => {
          const strong = it.winRatePct >= 52
          const weak = it.winRatePct < 49
          return (
            <button
              key={it.itemId}
              type="button"
              onClick={() => onOpenItem(it.itemId)}
              title={`Open ${it.name}`}
              className="group flex w-full items-center gap-2.5 rounded-md px-1.5 py-1.5 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--f-ink)_5%,transparent)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--f-amber)]"
            >
              <ItemImage
                src={it.image}
                name={it.name}
                loading="lazy"
                className="size-8 rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)] p-0.5"
              />
              <span className="min-w-0 flex-1">
                <span className="f-display block truncate text-[12px] font-semibold text-[var(--f-ink)]">{it.name}</span>
                <span className="f-num mt-0.5 flex items-center gap-2 text-[10.5px] text-[var(--f-mute)]">
                  <span>{it.pickPct.toFixed(1)}% pick</span>
                  <FieldBar value={it.pickPct} className="h-1 max-w-[70px] flex-1" />
                </span>
              </span>
              <span
                className={cn(
                  'f-num w-[44px] shrink-0 text-right text-[12px] font-semibold',
                  strong ? 'text-[var(--f-win)]' : weak ? 'text-[var(--f-loss)]' : 'text-[var(--f-ink)]'
                )}
              >
                {it.winRatePct.toFixed(1)}%
              </span>
            </button>
          )
        })}
      </div>
      {stage.items.length > 6 && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="f-btn f-btn--quiet mt-2 !h-8 w-full !justify-center !px-2 text-[11.5px]"
        >
          {expanded ? (
            <>
              <ChevronUp className="size-3.5" aria-hidden /> Show top 6
            </>
          ) : (
            <>
              <ChevronDown className="size-3.5" aria-hidden /> Show {hiddenCount} more
            </>
          )}
        </button>
      )}
    </div>
  )
}

export function CounterItemsSection({
  heroName,
  data,
  sheet = COUNTER_ITEMS
}: {
  heroName: string
  data: HeroCounterItemsView | null
  sheet?: CounterItemsData
}): ReactNode {
  const breakdown = getMatchupBreakdown(heroName, sheet)
  if (!breakdown) return null

  const counterAssets: CounterItemAssetMap = {}
  if (data) {
    for (const stageRows of Object.values(data.rows)) {
      for (const item of stageRows) {
        counterAssets[item.name] = {
          id: item.itemId,
          name: item.name,
          cost: 0,
          image: item.image
        }
      }
    }
  }

  return (
    <div className="mt-8" aria-labelledby="hd-counters-head">
      <MatchupBreakdownPanel
        matchup={breakdown}
        sheet={sheet}
        itemThumb={(name) => counterAssets[name]?.image || itemIconSrc(name)}
        counterAssets={counterAssets}
        weakPoints={data?.weakPoints ?? []}
        title={`Counter items against ${heroName}`}
      />
    </div>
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

function BuildCard({ build, onOpenItem }: { build: BuildView; onOpenItem: (itemId: number) => void }): ReactNode {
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
          <button
            key={it.id}
            type="button"
            onClick={() => onOpenItem(it.id)}
            title={`Open ${it.name}`}
            aria-label={`Open ${it.name}`}
            className="press rounded-lg transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--f-amber)]"
          >
            <ItemImage
              src={it.image}
              name={it.name}
              loading="lazy"
              className="size-8 border border-[var(--f-line)] bg-[var(--f-ground)] p-0.5"
            />
          </button>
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
              loading="lazy"
              className="size-8 rounded-lg border border-[var(--f-line)] bg-[var(--f-panel)] p-0.5"
            />
          )
        })}
        {order.abilities.length === 0 && <span className="text-[11.5px] text-[var(--f-mute)]">Ability list unavailable.</span>}
      </div>
    </div>
  )
}

function ItemPerfRow({ item, onOpen }: { item: ItemPerfView; onOpen: (itemId: number) => void }): ReactNode {
  const strong = item.winRate >= 52
  const weak = item.winRate < 49
  return (
    <button
      type="button"
      onClick={() => onOpen(item.itemId)}
      title={`Open ${item.name}`}
      className="flex w-full items-center gap-3 rounded-md px-1.5 py-2 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--f-ink)_4%,transparent)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--f-amber)]"
    >
      <ItemImage
        src={item.image}
        name={item.name}
        loading="lazy"
        className="size-9 rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)] p-0.5"
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="f-display truncate text-[12.5px] font-semibold text-[var(--f-ink)]">{item.name}</span>
          {item.slot && (
            <span
              className="size-1.5 shrink-0 rounded-full"
              style={{ background: SLOT_COLORS[item.slot] ?? 'var(--f-mute)' }}
              title={item.slot}
            />
          )}
          {item.tier > 0 && <span className="f-num shrink-0 text-[10.5px] text-[var(--f-mute)]">T{item.tier}</span>}
        </span>
        <span className="mt-1.5 flex items-center gap-2.5">
          <FieldBar value={item.winRate} tone={strong ? 'win' : weak ? 'loss' : 'amber'} className="h-1 max-w-[150px] flex-1" />
          <span className="f-num shrink-0 text-[10.5px] whitespace-nowrap text-[var(--f-mute)]">
            {item.pickRate.toFixed(1)}% pick, {compactNumber(item.matches)} games
          </span>
        </span>
      </span>
      <span
        className={cn(
          'f-num w-[48px] shrink-0 text-right text-[12px] font-semibold',
          strong ? 'text-[var(--f-win)]' : weak ? 'text-[var(--f-loss)]' : 'text-[var(--f-ink)]'
        )}
      >
        {item.winRate.toFixed(1)}%
      </span>
    </button>
  )
}
