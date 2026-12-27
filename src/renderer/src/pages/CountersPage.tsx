import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  Filter,
  Search,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  X
} from 'lucide-react'
import {
  BEST_ITEMS_COUNT,
  COUNTER_ITEMS,
  MAX_ENEMY_PICKS,
  MATCH_STAGES,
  MATCH_STAGE_LABELS,
  counterAttribution,
  filterCounterHeroesByRole,
  getMatchupBreakdown,
  heroPortraitSrc,
  heroRingColor,
  itemIconSrc,
  normalizeCounterData,
  normalizeEnemySelection,
  rankByEnemyCounters,
  rankTeamCounters,
  resolvePlayerBuildFocus,
  searchCounterHeroes,
  type BuildFocus,
  type CounterItemsData,
  type MatchStage
} from '@shared/counterItems'
import type { CounterItemAssetMap, HeroInfo, LiveMatchView, LivePhase } from '@shared/types'
import { on } from '@/lib/bridge'
import { getCounterSheet, getHeroesCached } from '@/lib/data'
import { useAtlas } from '@/state/AtlasContext'
import { cn } from '@/lib/utils'
import { FieldEmpty, FieldHeader, FieldPage, FieldTag } from '@/components/field'
import { MatchupBreakdownPanel } from '@/components/counters/MatchupBreakdownPanel'

const HERO_ROLES = ['all', 'Frontline', 'Gun Carry', 'Spirit Carry', 'Pick', 'Support'] as const

export interface CountersViewProps {
  sheet: CounterItemsData
  enemies: readonly string[]
  onChangeEnemies: (next: string[]) => void
  heroesInfo?: HeroInfo[]
  counterAssets?: CounterItemAssetMap
  livePhase?: LivePhase
  liveMatch?: LiveMatchView | null
  playerHero?: string | null
  onChangePlayerHero?: (hero: string | null) => void
  buildFocus?: BuildFocus | null
  onChangeBuildFocus?: (focus: BuildFocus | null) => void
  stage?: MatchStage | 'all'
  onChangeStage?: (stage: MatchStage | 'all') => void
  activeCategories?: string[]
  onToggleCategory?: (category: string) => void
  onClearCategories?: () => void
  onUseLiveEnemies?: () => void
}

export function CountersView({
  sheet,
  enemies,
  onChangeEnemies,
  heroesInfo = [],
  counterAssets = {},
  livePhase = 'standby',
  liveMatch = null,
  playerHero: playerHeroProp,
  onChangePlayerHero,
  buildFocus: buildFocusProp,
  onChangeBuildFocus,
  stage: stageProp,
  onChangeStage,
  activeCategories: activeCategoriesProp,
  onToggleCategory,
  onClearCategories,
  onUseLiveEnemies
}: CountersViewProps): ReactNode {
  const [query, setQuery] = useState('')
  const [role, setRole] = useState<string>('all')
  const [rosterStyle, setRosterStyle] = useState<'portraits' | 'art'>('portraits')
  const [localPlayerHero, setLocalPlayerHero] = useState<string | null>(null)
  const [localBuildFocus, setLocalBuildFocus] = useState<BuildFocus | null>(null)
  const [localStage, setLocalStage] = useState<MatchStage | 'all'>('all')
  const [localCategories, setLocalCategories] = useState<string[]>([])

  const selectedPlayerHero = playerHeroProp !== undefined ? playerHeroProp : localPlayerHero
  const selectedBuildFocus = buildFocusProp !== undefined ? buildFocusProp : localBuildFocus
  const activeStage = stageProp !== undefined ? stageProp : localStage
  const activeCategories = activeCategoriesProp !== undefined ? activeCategoriesProp : localCategories

  const setPlayerHero = (next: string | null): void => {
    if (onChangePlayerHero) onChangePlayerHero(next)
    else setLocalPlayerHero(next)
  }
  const setBuildFocus = (next: BuildFocus | null): void => {
    if (onChangeBuildFocus) onChangeBuildFocus(next)
    else setLocalBuildFocus(next)
  }
  const setStage = (next: MatchStage | 'all'): void => {
    if (onChangeStage) onChangeStage(next)
    else setLocalStage(next)
  }
  const toggleCategory = (category: string): void => {
    if (onToggleCategory) {
      onToggleCategory(category)
      return
    }
    setLocalCategories((prev) =>
      prev.includes(category) ? prev.filter((c) => c !== category) : [...prev, category]
    )
  }
  const clearCategories = (): void => {
    if (onClearCategories) onClearCategories()
    else setLocalCategories([])
  }

  const isInLiveMatch = livePhase === 'inMatch' && Boolean(liveMatch?.myHeroName)
  const effectivePlayerHero =
    selectedPlayerHero === '__usual__'
      ? null
      : (selectedPlayerHero ?? (isInLiveMatch ? (liveMatch?.myHeroName ?? null) : null))
  const isTrackingLiveHero = isInLiveMatch && selectedPlayerHero === null
  const playerContext = useMemo(
    () => resolvePlayerBuildFocus(effectivePlayerHero, selectedBuildFocus, sheet),
    [effectivePlayerHero, selectedBuildFocus, sheet]
  )
  const rosterHeroes = useMemo(() => Object.keys(sheet.heroes).sort(), [sheet])
  const categoryList = useMemo(() => Object.keys(sheet.categories), [sheet])
  const hasLiveEnemies = Boolean(isInLiveMatch && liveMatch?.enemies?.length && onUseLiveEnemies)

  const selected = useMemo(() => normalizeEnemySelection(enemies, sheet), [enemies, sheet])

  const heroInfoByName = useMemo(() => {
    const map = new Map<string, HeroInfo>()
    for (const h of heroesInfo) map.set(h.name.trim().toLowerCase(), h)
    return map
  }, [heroesInfo])

  const visibleHeroes = useMemo(() => {
    const byRole = filterCounterHeroesByRole(role, sheet)
    if (!query.trim()) return byRole
    const matches = new Set(searchCounterHeroes(query, sheet))
    return byRole.filter((h) => matches.has(h))
  }, [role, query, sheet])

  const toggleEnemy = (hero: string): void => {
    if (selected.includes(hero)) {
      onChangeEnemies(selected.filter((h) => h !== hero))
    } else if (selected.length < MAX_ENEMY_PICKS) {
      onChangeEnemies([...selected, hero])
    }
  }

  const heroThumb = (hero: string): string => {
    const info = heroInfoByName.get(hero.toLowerCase())
    if (rosterStyle === 'art') return info?.card || info?.image || heroPortraitSrc(hero)
    return info?.image || heroPortraitSrc(hero)
  }

  const itemThumb = (item: string): string => counterAssets[item]?.image || itemIconSrc(item)

  const rankedTeam = useMemo(
    () =>
      rankTeamCounters(selected, activeCategories, sheet, {
        stage: activeStage,
        playerHero: playerContext.playerHero,
        buildFocus: playerContext.buildFocus
      }),
    [selected, activeCategories, sheet, activeStage, playerContext.playerHero, playerContext.buildFocus]
  )
  const bestTeam = useMemo(() => rankedTeam.slice(0, BEST_ITEMS_COUNT), [rankedTeam])

  const byEnemy = useMemo(
    () =>
      rankByEnemyCounters(selected, activeCategories, sheet, {
        stage: activeStage,
        playerHero: playerContext.playerHero,
        buildFocus: playerContext.buildFocus
      }),
    [selected, activeCategories, sheet, activeStage, playerContext.playerHero, playerContext.buildFocus]
  )

  const singleMatchup = useMemo(
    () =>
      selected.length === 1
        ? getMatchupBreakdown(selected[0], sheet, {
            activeCategories,
            playerHero: playerContext.playerHero,
            buildFocus: playerContext.buildFocus
          })
        : null,
    [selected, sheet, activeCategories, playerContext.playerHero, playerContext.buildFocus]
  )

  return (
    <FieldPage>
      <FieldHeader
        title="Counter Item Helper"
        description="Select one enemy for a full matchup breakdown, or two to six enemies to rank shared counters by team coverage."
      />

      {/* ------------------------------------------------------- Enemy Picker */}
      <section className="f-panel p-4 sm:p-5" aria-label="Enemy hero picker">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="f-display text-[16px] font-semibold text-[var(--f-ink)]">Select enemy heroes</h2>
            <p className="mt-0.5 text-[12px] text-[var(--f-dim)]">Pick up to {MAX_ENEMY_PICKS} opponents from the roster.</p>
          </div>
          <div role="group" aria-label="Roster style" className="inline-flex rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)] p-0.5">
            {(['portraits', 'art'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={rosterStyle === mode}
                onClick={() => setRosterStyle(mode)}
                className="f-tab h-8 rounded-md px-2.5 text-[11.5px] font-medium capitalize"
              >
                {mode === 'portraits' ? 'Portraits' : 'Hero art'}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <div className="f-field min-w-[220px] flex-1">
            <Search className="size-4 shrink-0 text-[var(--f-amber)]" aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search for an enemy hero"
              aria-label="Search for an enemy hero"
              className="f-input"
              spellCheck={false}
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} className="f-icon-btn !size-7 !border-0" aria-label="Clear search">
                <X className="size-3.5" aria-hidden />
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by role">
            {HERO_ROLES.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={role === r}
                onClick={() => setRole(r)}
                className="f-chip"
              >
                {r === 'all' ? 'All' : r}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3.5 grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-11">
          {visibleHeroes.map((hero) => {
            const isPicked = selected.includes(hero)
            const disabled = !isPicked && selected.length >= MAX_ENEMY_PICKS
            return (
              <button
                key={hero}
                type="button"
                aria-pressed={isPicked}
                disabled={disabled}
                onClick={() => toggleEnemy(hero)}
                className={cn(
                  'group flex flex-col items-center gap-1.5 rounded-xl border p-2 text-center transition-colors',
                  isPicked
                    ? 'border-[var(--f-amber)] bg-[var(--f-amber)]/12 text-[var(--f-ink)]'
                    : 'border-[var(--f-line)] bg-[var(--f-ground)] text-[var(--f-dim)] hover:border-[var(--f-line-2)] hover:text-[var(--f-ink)]',
                  disabled && 'cursor-not-allowed opacity-40'
                )}
              >
                <img
                  src={heroThumb(hero)}
                  alt=""
                  className={cn(
                    'rounded-lg object-cover',
                    rosterStyle === 'art' ? 'h-12 w-10' : 'size-10 rounded-full'
                  )}
                  style={{ boxShadow: `0 0 0 2px ${heroRingColor(hero, sheet)}` }}
                  draggable={false}
                />
                <span className="line-clamp-1 w-full text-[11px] font-medium">{hero}</span>
              </button>
            )
          })}
        </div>
      </section>

      {/* -------------------------------------------------- Team + Results Area */}
      <div className="mt-6 grid items-start gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="space-y-4">
          <div className="f-panel p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="f-display text-[14px] font-semibold text-[var(--f-ink)]">Enemy team</h2>
              <span className="f-num text-[11.5px] text-[var(--f-mute)]">
                {selected.length} of {MAX_ENEMY_PICKS}
              </span>
            </div>
            <div className="mt-3 space-y-2">
              {Array.from({ length: MAX_ENEMY_PICKS }, (_, idx) => {
                const hero = selected[idx]
                if (!hero) {
                  return (
                    <div
                      key={`empty-${idx}`}
                      className="flex h-10 items-center rounded-lg border border-dashed border-[var(--f-line)] px-3 text-[12px] text-[var(--f-mute)]"
                    >
                      Select enemy
                    </div>
                  )
                }
                return (
                  <div
                    key={hero}
                    className="flex h-10 items-center gap-2.5 rounded-lg border border-[var(--f-line-2)] bg-[var(--f-ground)] px-2.5"
                  >
                    <img
                      src={heroThumb(hero)}
                      alt=""
                      className="size-6 rounded-full object-cover"
                      style={{ boxShadow: `0 0 0 1.5px ${heroRingColor(hero, sheet)}` }}
                    />
                    <span className="f-display min-w-0 flex-1 truncate text-[12.5px] font-semibold text-[var(--f-ink)]">
                      {hero}
                    </span>
                    <button
                      type="button"
                      onClick={() => onChangeEnemies(selected.filter((h) => h !== hero))}
                      className="rounded p-1 text-[var(--f-mute)] hover:text-[var(--f-ink)]"
                      aria-label={`Remove ${hero}`}
                    >
                      <X className="size-3.5" aria-hidden />
                    </button>
                  </div>
                )
              })}
            </div>
            {selected.length > 0 && (
              <button
                type="button"
                onClick={() => onChangeEnemies([])}
                className="f-btn f-btn--quiet mt-3 w-full justify-center !h-8 text-[12px]"
              >
                <Trash2 className="size-3.5" aria-hidden /> Clear team
              </button>
            )}
            <p className="mt-3 border-t border-[var(--f-line)] pt-2.5 text-[11.5px] leading-relaxed text-[var(--f-mute)]">
              <strong className="text-[var(--f-ink)]">1 enemy:</strong> full matchup advice.{' '}
              <strong className="text-[var(--f-ink)]">2–6 enemies:</strong> shared counters for your team.
            </p>
          </div>

          {/* ---------------------------------------------- You're playing */}
          <div className="f-panel p-4" aria-label="Player hero and build focus">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="f-display text-[14px] font-semibold text-[var(--f-ink)]">You&apos;re playing</h2>
              {isTrackingLiveHero ? (
                <FieldTag tone="win">Live match</FieldTag>
              ) : playerContext.active ? (
                <FieldTag tone="amber">{playerContext.playerHero ?? 'Custom focus'}</FieldTag>
              ) : (
                <FieldTag>Usual counters</FieldTag>
              )}
            </div>

            {isTrackingLiveHero && effectivePlayerHero && (
              <div className="mt-2.5 flex items-center gap-2.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-2.5">
                <img
                  src={heroThumb(effectivePlayerHero)}
                  alt=""
                  className="size-7 rounded-full object-cover"
                  style={{ boxShadow: `0 0 0 1.5px ${heroRingColor(effectivePlayerHero, sheet)}` }}
                />
                <div className="min-w-0 flex-1">
                  <div className="f-display truncate text-[12.5px] font-semibold text-[var(--f-ink)]">
                    {effectivePlayerHero}
                  </div>
                  <div className="text-[11px] text-[var(--f-dim)]">Auto-tracked live hero</div>
                </div>
              </div>
            )}

            <select
              aria-label="You're playing"
              value={selectedPlayerHero ?? ''}
              onChange={(e) => setPlayerHero(e.target.value || null)}
              className="mt-2.5 h-9 w-full rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)] px-2.5 text-[12.5px] text-[var(--f-ink)] outline-none focus:border-[var(--f-amber)]"
            >
              {isInLiveMatch && liveMatch?.myHeroName ? (
                <>
                  <option value="">Live hero: {liveMatch.myHeroName} (auto)</option>
                  <option value="__usual__">Usual counters (override)</option>
                </>
              ) : (
                <option value="">Usual counters (any hero)</option>
              )}
              {rosterHeroes.map((hero) => (
                <option key={hero} value={hero}>
                  {hero}
                </option>
              ))}
            </select>

            {!isTrackingLiveHero && !playerContext.active && (
              <p className="mt-2 text-[11.5px] leading-relaxed text-[var(--f-mute)]">
                Hero-agnostic defaults with no hero bias until you pick who you play.
              </p>
            )}

            <div className="mt-3">
              <div className="f-num mb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--f-mute)]">
                Build focus
              </div>
              <div role="group" aria-label="Build focus" className="grid grid-cols-3 gap-1.5">
                {(['weapon', 'spirit', 'hybrid'] as const).map((focus) => {
                  const active = playerContext.buildFocus === focus
                  return (
                    <button
                      key={focus}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setBuildFocus(selectedBuildFocus === focus ? null : focus)}
                      className={cn(
                        'h-8 rounded-lg border text-[11.5px] font-medium capitalize transition-colors',
                        active
                          ? 'border-[var(--f-amber)] bg-[var(--f-amber)]/15 text-[var(--f-ink)]'
                          : 'border-[var(--f-line)] bg-[var(--f-ground)] text-[var(--f-dim)] hover:text-[var(--f-ink)]'
                      )}
                    >
                      {focus === 'weapon' ? 'Weapon' : focus === 'spirit' ? 'Spirit' : 'Hybrid'}
                    </button>
                  )
                })}
              </div>
            </div>

            {hasLiveEnemies && (
              <button
                type="button"
                onClick={onUseLiveEnemies}
                className="f-btn f-btn--quiet mt-3 w-full justify-center !h-8 text-[12px]"
              >
                Use live enemies ({liveMatch?.enemies.length ?? 0})
              </button>
            )}
          </div>
        </aside>

        <div className="min-w-0 space-y-5">
          {selected.length > 0 && (
            <section className="f-panel p-4" aria-label="Stage and problem filters">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div role="group" aria-label="Match stage filter" className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    aria-pressed={activeStage === 'all'}
                    onClick={() => setStage('all')}
                    className="f-chip"
                  >
                    All stages
                  </button>
                  {MATCH_STAGES.map((stageKey) => {
                    const meta = MATCH_STAGE_LABELS[stageKey]
                    return (
                      <button
                        key={stageKey}
                        type="button"
                        aria-pressed={activeStage === stageKey}
                        onClick={() => setStage(stageKey)}
                        className="f-chip"
                      >
                        {meta.label} <span className="opacity-70">{meta.window}</span>
                      </button>
                    )
                  })}
                </div>
                {activeCategories.length > 0 && (
                  <button
                    type="button"
                    onClick={clearCategories}
                    className="f-num text-[11px] font-medium text-[var(--f-amber)] hover:underline"
                  >
                    Clear problems
                  </button>
                )}
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-1.5" role="group" aria-label="Problem category filter">
                {categoryList.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={activeCategories.includes(cat)}
                    onClick={() => toggleCategory(cat)}
                    className="f-chip"
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </section>
          )}
          {selected.length === 0 ? (
            <FieldEmpty
              icon={<Shield className="size-4" aria-hidden />}
              title="Who are you up against?"
              hint="Select enemy heroes above. One hero gives the full matchup breakdown. Two to six rank the shared counters for your team."
            />
          ) : selected.length === 1 && singleMatchup ? (
            <MatchupBreakdownPanel
              matchup={singleMatchup}
              sheet={sheet}
              heroThumb={heroThumb(singleMatchup.hero)}
              itemThumb={itemThumb}
              counterAssets={counterAssets}
              activeStage={activeStage}
            />
          ) : (
            <>
              {/* ------------------------------------------ Best vs this team */}
              <section className="f-panel p-5" aria-labelledby="counters-best-head">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 id="counters-best-head" className="f-display flex items-center gap-2 text-[18px] font-semibold text-[var(--f-ink)]">
                      <Sparkles className="size-4 text-[var(--f-amber)]" aria-hidden /> Best vs this team
                    </h2>
                    <p className="mt-0.5 text-[12px] text-[var(--f-dim)]">
                      Top shared counter buys ranked by how many selected enemies they answer.
                    </p>
                  </div>
                  <FieldTag tone="amber">{selected.length} enemies</FieldTag>
                </div>

                {bestTeam.length === 0 ? (
                  <p className="mt-4 rounded-lg border border-dashed border-[var(--f-line)] px-4 py-6 text-center text-[12px] text-[var(--f-mute)]">
                    No counter items match the current filters.
                  </p>
                ) : (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {bestTeam.map((entry) => (
                      <article
                        key={entry.item}
                        className={cn(
                          'rounded-xl border p-3.5',
                          entry.applicable
                            ? 'border-emerald-400/50 bg-emerald-500/[0.06]'
                            : entry.count >= 2
                              ? 'border-[var(--f-amber)]/45 bg-[var(--f-amber)]/[0.06]'
                              : 'border-[var(--f-line)] bg-[var(--f-ground)]'
                        )}
                        data-team-item={entry.item}
                        data-applicable={entry.applicable ? 'true' : 'false'}
                      >
                        <div className="flex items-start gap-3">
                          <span
                            className={cn(
                              'flex size-11 shrink-0 items-center justify-center rounded-xl border p-1',
                              entry.color === 'purple'
                                ? 'border-purple-400/35 bg-[#7b46a8]/30'
                                : 'border-emerald-400/35 bg-[#4f7a1f]/30'
                            )}
                          >
                            <img src={itemThumb(entry.item)} alt="" className="size-8 rounded-lg object-cover" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="f-display truncate text-[13.5px] font-semibold text-[var(--f-ink)]">
                                {entry.item}
                              </h3>
                              <div className="flex shrink-0 items-center gap-1">
                                {entry.applicable && (
                                  <span className="rounded bg-emerald-500/18 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                                    Fits you
                                  </span>
                                )}
                                <span className="f-num rounded bg-[var(--f-panel)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--f-amber)]">
                                  {entry.count}/{selected.length}
                                </span>
                              </div>
                            </div>
                            {(counterAssets[entry.item]?.cost || counterAssets[entry.item]?.slot) && (
                              <div className="f-num mt-0.5 flex items-center gap-2 text-[10.5px] text-[var(--f-mute)]">
                                {counterAssets[entry.item]?.slot && <span>{counterAssets[entry.item].slot}</span>}
                                {counterAssets[entry.item]?.cost ? (
                                  <span>{counterAssets[entry.item].cost.toLocaleString()} souls</span>
                                ) : null}
                              </div>
                            )}
                            <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-[var(--f-dim)]">
                              {entry.reason}
                            </p>
                          </div>
                        </div>
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          {selected.map((hero) => {
                            const hit = entry.heroes.includes(hero)
                            return (
                              <span
                                key={hero}
                                className={cn(
                                  'inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10.5px]',
                                  hit
                                    ? 'border-[var(--f-line-2)] text-[var(--f-ink)]'
                                    : 'border-[var(--f-line)] text-[var(--f-mute)] opacity-45'
                                )}
                              >
                                <img src={heroThumb(hero)} alt="" className="size-3.5 rounded-full object-cover" />
                                {hero}
                              </span>
                            )
                          })}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              {/* ------------------------------------------------- By enemy */}
              <section className="f-panel p-5" aria-labelledby="counters-by-enemy-head">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 id="counters-by-enemy-head" className="f-display flex items-center gap-2 text-[18px] font-semibold text-[var(--f-ink)]">
                      <Swords className="size-4 text-[var(--f-amber)]" aria-hidden /> By enemy
                    </h2>
                    <p className="mt-0.5 text-[12px] text-[var(--f-dim)]">
                      Shared counters covering more enemies appear first and highlighted below each hero.
                    </p>
                  </div>
                  <span className="f-num inline-flex items-center gap-1 text-[11px] text-[var(--f-mute)]">
                    <Filter className="size-3" aria-hidden /> Coverage first
                  </span>
                </div>

                <div className="mt-4 space-y-3">
                  {byEnemy.map((row) => (
                    <div
                      key={row.hero}
                      data-by-enemy-hero={row.hero}
                      className="rounded-xl border border-[var(--f-line)] bg-[var(--f-ground)] p-3.5"
                    >
                      <div className="flex items-center gap-2.5">
                        <img
                          src={heroThumb(row.hero)}
                          alt=""
                          className="size-8 rounded-full object-cover"
                          style={{ boxShadow: `0 0 0 2px ${heroRingColor(row.hero, sheet)}` }}
                        />
                        <span className="f-display text-[14px] font-semibold text-[var(--f-ink)]">{row.hero}</span>
                        {sheet.heroProfiles?.[row.hero]?.role && (
                          <FieldTag>{sheet.heroProfiles[row.hero].role}</FieldTag>
                        )}
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {row.items.map((item) => (
                          <div
                            key={item.item}
                            data-by-enemy-item={item.item}
                            data-highlighted={item.highlighted ? 'true' : 'false'}
                            data-applicable={item.applicable ? 'true' : 'false'}
                            className={cn(
                              'flex items-center gap-2 rounded-lg border px-2.5 py-1.5',
                              item.highlighted
                                ? 'border-[var(--f-amber)]/65 bg-[var(--f-amber)]/12'
                                : 'border-[var(--f-line)] bg-[var(--f-panel)]',
                              item.applicable && 'ring-1 ring-emerald-400/55'
                            )}
                            title={item.whenToBuy}
                          >
                            <img src={itemThumb(item.item)} alt="" className="size-6 rounded object-cover" />
                            <span className="f-display text-[12px] font-semibold text-[var(--f-ink)]">
                              {item.item}
                            </span>
                            {item.highlighted && (
                              <span className="f-num rounded bg-[var(--f-amber)]/20 px-1 py-0.5 text-[10px] font-bold text-[var(--f-amber)]">
                                {item.teamCount}/{selected.length}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <p className="text-[11.5px] text-[var(--f-mute)]">{counterAttribution(sheet)}</p>
            </>
          )}
        </div>
      </div>
    </FieldPage>
  )
}

export function CountersPage(): ReactNode {
  const { settings, updateSettings, live } = useAtlas()
  const [sheet, setSheet] = useState<CounterItemsData>(COUNTER_ITEMS)
  const [heroesInfo, setHeroesInfo] = useState<HeroInfo[]>([])
  const [playerHero, setPlayerHero] = useState<string | null>(null)
  const [buildFocus, setBuildFocus] = useState<BuildFocus | null>(null)
  const [stage, setStage] = useState<MatchStage | 'all'>('all')
  const [activeCategories, setActiveCategories] = useState<string[]>([])

  useEffect(() => {
    let cancelled = false
    getCounterSheet()
      .then((data) => {
        if (!cancelled) setSheet(data)
      })
      .catch(() => undefined)
    getHeroesCached()
      .then((list) => {
        if (!cancelled) setHeroesInfo(list)
      })
      .catch(() => undefined)
    const off = on<CounterItemsData>('counters:changed', (next) => {
      if (next) setSheet(normalizeCounterData(next, COUNTER_ITEMS))
    })
    return () => {
      cancelled = true
      off()
    }
  }, [])

  const onChangeEnemies = (next: string[]): void => {
    void updateSettings({
      overlay: { panel: { selectedHeroes: normalizeEnemySelection(next, sheet) } }
    })
  }

  const onUseLiveEnemies = (): void => {
    const names = live.match?.enemies.map((e) => e.heroName).filter(Boolean) ?? []
    if (names.length > 0) onChangeEnemies(names)
  }

  return (
    <CountersView
      sheet={sheet}
      enemies={settings.overlay.panel.selectedHeroes}
      onChangeEnemies={onChangeEnemies}
      heroesInfo={heroesInfo}
      counterAssets={live.counterAssets}
      livePhase={live.phase}
      liveMatch={live.match}
      playerHero={playerHero}
      onChangePlayerHero={setPlayerHero}
      buildFocus={buildFocus}
      onChangeBuildFocus={setBuildFocus}
      stage={stage}
      onChangeStage={setStage}
      activeCategories={activeCategories}
      onToggleCategory={(cat) =>
        setActiveCategories((prev) => (prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]))
      }
      onClearCategories={() => setActiveCategories([])}
      onUseLiveEnemies={onUseLiveEnemies}
    />
  )
}
