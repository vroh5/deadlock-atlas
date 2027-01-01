import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, Clock3, RefreshCw, RotateCcw, Swords, X } from 'lucide-react'
import type { MatchDetailView, MatchPlayerView, PlayerMatchRow, PlayerPatchView } from '@shared/types'
import { MODE_LABELS, type ModeKey } from '@shared/types'
import { compactNumber, formatDateTime, formatDuration, formatNumber, signed, timeAgo } from '@shared/format'
import { decodeRank } from '@shared/ranks'
import { navigate } from '@/lib/router'
import { cn, errorMessage } from '@/lib/utils'
import { getMatchDetail } from '@/lib/data'
import { FieldEmpty } from '@/components/field'
import { Skeleton } from '@/components/ui/Feedback'
import { HeroAvatar, HeroImage, ItemImage } from '@/components/ui/HeroImage'
import { RankCrest } from '@/components/RankCrest'
import { LineChart, type ChartSeries } from './charts'

function hueOf(heroId: number): number {
  return (heroId * 47 + 13) % 360
}

const MAX_PARALLEL = 3
let activeLoads = 0
const loadQueue: Array<() => void> = []
const detailCache = new Map<number, MatchDetailView>()

/** Fetch match details with a small queue so we never fire all requests at once. */
function queueDetail(matchId: number): Promise<MatchDetailView> {
  const cached = detailCache.get(matchId)
  if (cached) return Promise.resolve(cached)
  return new Promise<MatchDetailView>((resolve, reject) => {
    const run = (): void => {
      activeLoads++
      getMatchDetail(matchId)
        .then((detail) => {
          detailCache.set(matchId, detail)
          resolve(detail)
        })
        .catch((err) => reject(err instanceof Error ? err : new Error(errorMessage(err))))
        .finally(() => {
          activeLoads--
          const next = loadQueue.shift()
          if (next) next()
        })
    }
    if (activeLoads < MAX_PARALLEL) run()
    else loadQueue.push(run)
  })
}

interface DetailState {
  detail?: MatchDetailView
  loading?: boolean
  error?: string
}

function useMatchDetails(ids: number[], retryTick: number): Record<number, DetailState> {
  const [map, setMap] = useState<Record<number, DetailState>>({})
  const requested = useRef(new Set<number>())
  const idsKey = ids.join(',')

  useEffect(() => {
    requested.current = new Set()
    for (const id of ids) {
      const cached = detailCache.get(id)
      if (cached) {
        setMap((prev) => (prev[id]?.detail === cached ? prev : { ...prev, [id]: { detail: cached } }))
        continue
      }
      if (requested.current.has(id)) continue
      requested.current.add(id)
      setMap((prev) => ({ ...prev, [id]: { ...prev[id], loading: true, error: undefined } }))
      queueDetail(id)
        .then((detail) => setMap((prev) => ({ ...prev, [id]: { detail } })))
        .catch((err) =>
          setMap((prev) => ({ ...prev, [id]: { loading: false, error: err instanceof Error ? err.message : String(err) } }))
        )
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, retryTick])

  return map
}

function ResultBadge({ result }: { result: PlayerMatchRow['result'] }): ReactNode {
  if (result === 'win') {
    return (
      <span className="f-num inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-[var(--f-win)]/40 bg-[var(--f-win)]/10 px-2 text-[11.5px] font-semibold text-[var(--f-win)]">
        <Check className="size-3.5" aria-hidden /> Win
      </span>
    )
  }
  if (result === 'loss') {
    return (
      <span className="f-num inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-[var(--f-loss)]/40 bg-[var(--f-loss)]/10 px-2 text-[11.5px] font-semibold text-[var(--f-loss)]">
        <X className="size-3.5" aria-hidden /> Loss
      </span>
    )
  }
  return (
    <span className="f-num inline-flex h-6 shrink-0 items-center rounded-md border border-[var(--f-line)] px-2 text-[11.5px] font-medium text-[var(--f-dim)]">
      No result
    </span>
  )
}

interface MatchFilters {
  hero: number
  mode: 'all' | ModeKey
  result: 'all' | 'win' | 'loss' | 'unknown'
  patch: string
}

const DEFAULT_FILTERS: MatchFilters = { hero: 0, mode: 'all', result: 'all', patch: 'all' }

function readFilters(accountId: number): MatchFilters {
  try {
    const raw = sessionStorage.getItem(`atlas.player.matchFilters.${accountId}`)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MatchFilters>
      if (parsed && typeof parsed === 'object') return { ...DEFAULT_FILTERS, ...parsed }
    }
  } catch {
    /* storage is optional */
  }
  return DEFAULT_FILTERS
}

export function MatchList({
  matches,
  accountId,
  now,
  filterable = false,
  patches = [],
  initialLimit = 10,
  onSeeAll
}: {
  matches: PlayerMatchRow[]
  accountId: number
  now: number
  filterable?: boolean
  patches?: PlayerPatchView[]
  initialLimit?: number
  onSeeAll?: () => void
}): ReactNode {
  const [limit, setLimit] = useState(initialLimit)
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const [retryTick, setRetryTick] = useState(0)
  const [filters, setFilters] = useState<MatchFilters>(() => (filterable ? readFilters(accountId) : DEFAULT_FILTERS))

  useEffect(() => {
    if (!filterable) return
    try {
      sessionStorage.setItem(`atlas.player.matchFilters.${accountId}`, JSON.stringify(filters))
    } catch {
      /* storage is optional */
    }
  }, [filterable, accountId, filters])
  useEffect(() => {
    setLimit(initialLimit)
  }, [initialLimit, filters, filterable])

  const heroesInMatches = useMemo(() => {
    const map = new Map<number, { id: number; name: string; count: number }>()
    for (const m of matches) {
      const cur = map.get(m.heroId) ?? { id: m.heroId, name: m.heroName, count: 0 }
      cur.count++
      map.set(m.heroId, cur)
    }
    return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  }, [matches])

  const filtered = useMemo(() => {
    if (!filterable) return matches
    return matches.filter((m) => {
      if (filters.hero !== 0 && m.heroId !== filters.hero) return false
      if (filters.mode !== 'all' && m.mode !== filters.mode) return false
      if (filters.result !== 'all' && m.result !== filters.result) return false
      if (filters.patch !== 'all' && String(m.patchDate ?? '') !== filters.patch) return false
      return true
    })
  }, [matches, filterable, filters])

  const shown = useMemo(() => filtered.slice(0, limit), [filtered, limit])
  const ids = useMemo(() => shown.map((m) => m.matchId), [shown])
  const details = useMatchDetails(ids, retryTick)
  const filtersActive =
    filterable && (filters.hero !== 0 || filters.mode !== 'all' || filters.result !== 'all' || filters.patch !== 'all')

  const setFilter = (patch: Partial<MatchFilters>): void => setFilters((prev) => ({ ...prev, ...patch }))

  return (
    <section aria-label="Matches" className="min-w-0">
      {filterable && (
        <div className="f-panel mb-4 space-y-3 p-3.5 sm:p-4" aria-label="Match filters">
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex min-w-[170px] flex-1 flex-col gap-1">
              <span className="f-kicker">Hero</span>
              <select
                value={filters.hero}
                onChange={(e) => setFilter({ hero: Number(e.target.value) })}
                className="f-select w-full"
                aria-label="Filter matches by hero"
              >
                <option value={0}>All heroes ({matches.length})</option>
                {heroesInMatches.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} ({h.count})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-w-[140px] flex-col gap-1">
              <span className="f-kicker">Mode</span>
              <select
                value={filters.mode}
                onChange={(e) => setFilter({ mode: e.target.value as MatchFilters['mode'] })}
                className="f-select w-full"
                aria-label="Filter matches by mode"
              >
                <option value="all">All modes</option>
                <option value="ranked">{MODE_LABELS.ranked}</option>
                <option value="unranked">{MODE_LABELS.unranked}</option>
                <option value="brawl">{MODE_LABELS.brawl}</option>
              </select>
            </label>
            <label className="flex min-w-[130px] flex-col gap-1">
              <span className="f-kicker">Result</span>
              <select
                value={filters.result}
                onChange={(e) => setFilter({ result: e.target.value as MatchFilters['result'] })}
                className="f-select w-full"
                aria-label="Filter matches by result"
              >
                <option value="all">All results</option>
                <option value="win">Wins</option>
                <option value="loss">Losses</option>
                <option value="unknown">No result</option>
              </select>
            </label>
            <label className="flex min-w-[200px] flex-[1.4] flex-col gap-1">
              <span className="f-kicker">Patch</span>
              <select
                value={filters.patch}
                onChange={(e) => setFilter({ patch: e.target.value })}
                className="f-select w-full"
                aria-label="Filter matches by patch"
              >
                <option value="all">All patches ({matches.length})</option>
                {patches.map((p) => (
                  <option key={p.date} value={String(p.date)}>
                    {p.title} ({matches.filter((m) => m.patchDate === p.date).length})
                  </option>
                ))}
              </select>
            </label>
            {filtersActive && (
              <button
                type="button"
                onClick={() => setFilters(DEFAULT_FILTERS)}
                className="f-btn f-btn--quiet mt-4 !h-9 !px-2.5 text-[12px]"
              >
                <RotateCcw className="size-3.5" aria-hidden /> Clear filters
              </button>
            )}
          </div>
          {filtersActive && (
            <p className="text-[11.5px] text-[var(--f-mute)]">
              Showing {filtered.length} of {matches.length} loaded matches.
            </p>
          )}
        </div>
      )}

      {matches.length === 0 ? (
        <FieldEmpty
          icon={<Swords className="size-4" aria-hidden />}
          title="No public matches on record"
          hint="This account has no public match history yet. New matches appear here after the game ends."
        />
      ) : filtered.length === 0 ? (
        <FieldEmpty
          icon={<Swords className="size-4" aria-hidden />}
          title="No matches with these filters"
          hint="Try another hero, mode, result or patch."
          action={
            <button type="button" onClick={() => setFilters(DEFAULT_FILTERS)} className="f-btn">
              Clear filters
            </button>
          }
        />
      ) : (
        <>
          <ul className="space-y-2">
            {shown.map((row) => {
              const open = expandedId === row.matchId
              const state = details[row.matchId]
              const detail = state?.detail
              const me = detail?.players.find((p) => p.accountId === accountId)
              const items = me?.items ?? []
              return (
                <li key={row.matchId} className="f-panel overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setExpandedId(open ? null : row.matchId)}
                    aria-expanded={open}
                    aria-controls={`match-panel-${row.matchId}`}
                    className="flex w-full flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--f-ink)_4%,transparent)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--f-amber)] sm:px-4"
                  >
                    <HeroImage
                      src={row.heroImage}
                      name={row.heroName}
                      hue={hueOf(row.heroId)}
                      loading="lazy"
                      className="h-14 w-12 shrink-0 rounded-lg border border-[var(--f-line)] object-top"
                    />

                    <span className="min-w-0 flex-1 basis-[150px]">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="f-display truncate text-[14px] font-semibold text-[var(--f-ink)]">{row.heroName}</span>
                        <ResultBadge result={row.result} />
                        {row.lowPri && (
                          <span className="f-num rounded border border-[var(--f-line)] px-1.5 text-[10.5px] text-[var(--f-mute)]">
                            Low priority
                          </span>
                        )}
                        {row.abandoned && (
                          <span className="f-num rounded border border-[var(--f-loss)]/40 px-1.5 text-[10.5px] text-[var(--f-loss)]">
                            Left early
                          </span>
                        )}
                      </span>
                      <span className="f-num mt-1 block text-[11.5px] text-[var(--f-mute)]">
                        {row.modeLabel} · {formatDuration(row.durationS)}
                        {row.heroLevel > 0 ? ` · Level ${row.heroLevel}` : ''}
                        {row.mode === 'ranked' && row.rankedDelta !== null && (
                          <>
                            {' '}
                            · Rank{' '}
                            <span
                              className={cn('font-semibold', row.rankedDelta >= 0 ? 'text-[var(--f-win)]' : 'text-[var(--f-loss)]')}
                            >
                              {row.rankedDelta > 0 ? 'up' : row.rankedDelta < 0 ? 'down' : 'same'} ({signed(row.rankedDelta, 0)})
                            </span>
                          </>
                        )}
                      </span>
                    </span>

                    <span className="hidden shrink-0 items-center gap-1 md:flex" aria-hidden>
                      {items.length > 0 ? (
                        items.slice(0, 4).map((it, idx) => (
                          <ItemImage
                            key={`${it.id}-${idx}`}
                            src={it.image}
                            name={`${it.name}, bought at ${formatDuration(it.timeS)}${it.sold ? ', sold' : ''}`}
                            loading="lazy"
                            className={cn(
                              'size-6 rounded-md border border-[var(--f-line)] bg-[var(--f-ground)] p-0.5',
                              it.sold && 'opacity-40 grayscale'
                            )}
                          />
                        ))
                      ) : state?.loading ? (
                        <>
                          <Skeleton className="size-6 rounded-md" />
                          <Skeleton className="size-6 rounded-md" />
                          <Skeleton className="size-6 rounded-md" />
                        </>
                      ) : null}
                    </span>

                    <span className="f-num min-w-[72px] text-right text-[14px] leading-tight font-semibold text-[var(--f-ink)]">
                      {row.kills}/{row.deaths}/{row.assists}
                      <span className="block text-[10.5px] font-normal text-[var(--f-mute)]">K / D / A</span>
                    </span>

                    <span className="f-num min-w-[68px] text-right text-[13px] leading-tight text-[var(--f-dim)]">
                      {compactNumber(row.netWorth)}
                      <span className="block text-[10.5px] text-[var(--f-mute)]">souls</span>
                    </span>

                    <span className="f-num ml-auto flex shrink-0 items-center gap-1.5 text-[11.5px] whitespace-nowrap text-[var(--f-mute)]">
                      <span className="min-w-[72px] text-right">{timeAgo(row.startTime, now)}</span>
                      <ChevronDown className={cn('size-4 shrink-0 transition-transform', open && 'rotate-180')} aria-hidden />
                    </span>
                  </button>

                  {open && (
                    <div id={`match-panel-${row.matchId}`} className="border-t border-[var(--f-line)] bg-[var(--f-ground)]/60 p-3 sm:p-4">
                      {state?.loading && !detail ? (
                        <div className="grid gap-4 lg:grid-cols-2" aria-busy="true" aria-label="Loading scoreboard">
                          {[0, 1].map((col) => (
                            <div key={col} className="space-y-2.5">
                              <Skeleton className="h-10 w-full rounded-lg" />
                              {Array.from({ length: 5 }).map((_, i) => (
                                <Skeleton key={i} className="h-12 w-full rounded-lg" />
                              ))}
                            </div>
                          ))}
                        </div>
                      ) : state?.error && !detail ? (
                        <div className="flex flex-col items-center gap-2.5 py-6 text-center" role="alert">
                          <p className="f-display text-[15px] font-semibold text-[var(--f-ink)]">Match details unavailable</p>
                          <p className="max-w-lg text-[12.5px] leading-relaxed text-[var(--f-dim)]">{state.error}</p>
                          <button type="button" onClick={() => setRetryTick((t) => t + 1)} className="f-btn mt-1">
                            <RefreshCw className="size-3.5" aria-hidden /> Try again
                          </button>
                        </div>
                      ) : detail ? (
                        <Scoreboard detail={detail} accountId={accountId} now={now} />
                      ) : null}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[12px] text-[var(--f-mute)]">
              Showing {shown.length} of {filtered.length} {filterable || filtered.length === matches.length ? 'loaded ' : ''}matches.
            </p>
            {shown.length < filtered.length ? (
              <button type="button" onClick={() => setLimit((n) => n + initialLimit)} className="f-btn">
                Load {Math.min(initialLimit, filtered.length - shown.length)} more matches
              </button>
            ) : (
              !filterable &&
              onSeeAll &&
              matches.length > initialLimit && (
                <button type="button" onClick={onSeeAll} className="f-btn">
                  Open all matches with filters
                </button>
              )
            )}
          </div>
        </>
      )}
    </section>
  )
}

const TEAM0_SHADES = ['hsl(152 46% 68%)', 'hsl(152 40% 58%)', 'hsl(152 36% 48%)', 'hsl(164 38% 56%)', 'hsl(164 34% 44%)', 'hsl(176 34% 52%)']
const TEAM1_SHADES = ['hsl(38 92% 68%)', 'hsl(38 84% 58%)', 'hsl(30 82% 55%)', 'hsl(48 78% 60%)', 'hsl(22 74% 58%)', 'hsl(14 68% 56%)']

function colorFor(player: MatchPlayerView, indexInTeam: number): string {
  const shades = player.team === 1 ? TEAM1_SHADES : TEAM0_SHADES
  return shades[indexInTeam % shades.length]
}

function Scoreboard({ detail, accountId, now }: { detail: MatchDetailView; accountId: number; now: number }): ReactNode {
  const [focus, setFocus] = useState<number | null>(null)
  const hasTimeline = detail.players.some((p) => p.timeline.length >= 2)
  const maxT = useMemo(() => {
    let max = 0
    for (const p of detail.players) for (const pt of p.timeline) if (pt.t > max) max = pt.t
    return max > 0 ? max : detail.durationS
  }, [detail])

  const series = useMemo<ChartSeries[]>(() => {
    const counter = { 0: 0, 1: 0 }
    const out: ChartSeries[] = []
    for (const p of detail.players) {
      const idx = p.team === 1 ? counter[1]++ : counter[0]++
      if (p.timeline.length < 2) continue
      const isFocus = focus === null || focus === p.accountId
      out.push({
        key: `${p.accountId}`,
        color: colorFor(p, idx),
        points: p.timeline.map((pt) => ({ x: pt.t, y: pt.netWorth })),
        width: focus === p.accountId ? 2.6 : 1.8,
        opacity: isFocus ? 1 : 0.12
      })
    }
    return out
  }, [detail.players, focus])

  const maxSouls = useMemo(() => {
    let max = 0
    for (const p of detail.players) for (const pt of p.timeline) if (pt.netWorth > max) max = pt.netWorth
    return Math.max(1000, max)
  }, [detail.players])

  const teamColor = (team: number, idx: number): string => (team === 1 ? TEAM1_SHADES[idx % 6] : TEAM0_SHADES[idx % 6])

  return (
    <div>
      <div className="grid gap-4 xl:grid-cols-2">
        {[0, 1].map((team) => {
          const players = detail.players.filter((p) => (p.team === 1 ? 1 : 0) === team)
          const won = detail.winningTeam !== null && detail.winningTeam === (team === 1 ? 1 : 0)
          return (
            <div key={team} className="f-panel overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--f-line)] px-3.5 py-2.5">
                <p className="f-display text-[13px] font-semibold text-[var(--f-ink)]">
                  {team === 1 ? 'Team 1' : 'Team 0'}
                  {detail.winningTeam !== null && (
                    <span
                      className={cn(
                        'f-num ml-2 rounded border px-1.5 py-0.5 text-[10.5px] font-semibold',
                        won
                          ? 'border-[var(--f-win)]/40 bg-[var(--f-win)]/10 text-[var(--f-win)]'
                          : 'border-[var(--f-line)] text-[var(--f-mute)]'
                      )}
                    >
                      {won ? 'Winner' : 'Loser'}
                    </span>
                  )}
                </p>
                <p className="f-num text-[11.5px] text-[var(--f-mute)]">
                  {compactNumber(detail.teamNetWorth[team] ?? 0)} souls · {formatNumber(detail.teamKills[team] ?? 0)} kills
                </p>
              </div>
              {players.length === 0 ? (
                <p className="px-4 py-5 text-center text-[12px] text-[var(--f-dim)]">No player data for this team.</p>
              ) : (
                <div className="divide-y divide-[var(--f-line)]">
                  {players.map((p, idx) => {
                    const isMe = p.accountId === accountId
                    const rank = decodeRank(p.rankBadge)
                    return (
                      <div key={`${p.accountId}-${p.heroId}`} className={cn('px-3.5 py-2.5', isMe && 'bg-[var(--f-amber)]/[0.07]')}>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                          <span
                            className="inline-block h-9 w-1 shrink-0 rounded-full"
                            style={{ background: teamColor(team, idx) }}
                            aria-hidden
                          />
                          <HeroAvatar src={p.heroImage} name={p.heroName} hue={hueOf(p.heroId)} size="sm" />
                          <div className="min-w-0 flex-1 basis-[120px]">
                            <div className="flex items-center gap-2">
                              <p className="f-display truncate text-[13px] font-semibold text-[var(--f-ink)]">{p.heroName}</p>
                              {isMe && (
                                <span className="f-num rounded border border-[var(--f-amber)]/40 px-1.5 text-[10.5px] font-semibold text-[var(--f-amber)]">
                                  This player
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => navigate(`/players/${p.accountId}`)}
                              disabled={isMe}
                              title={isMe ? undefined : `Open ${p.name}'s profile`}
                              className={cn(
                                'block max-w-full truncate text-left text-[11.5px] text-[var(--f-mute)]',
                                !isMe && 'hover:text-[var(--f-amber)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--f-amber)]'
                              )}
                            >
                              {p.name}
                            </button>
                          </div>

                          {p.rankBadge !== null && (
                            <span className="hidden shrink-0 sm:block" title={`Rank at match start: ${rank.label}`}>
                              <RankCrest badge={p.rankBadge} size="sm" showLabel={false} />
                            </span>
                          )}

                          <div className="f-num ml-auto shrink-0 text-right text-[12px] leading-tight text-[var(--f-dim)]">
                            <p className="text-[12.5px] font-semibold text-[var(--f-ink)]">
                              {p.kills}/{p.deaths}/{p.assists}
                            </p>
                            <p>K / D / A · Lv {p.level}</p>
                          </div>
                        </div>

                        <dl className="f-num mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 pl-4 text-[11px] text-[var(--f-mute)]">
                          <div className="flex items-baseline gap-1">
                            <dt>souls</dt>
                            <dd className="font-semibold text-[var(--f-dim)]">{formatNumber(p.netWorth)}</dd>
                          </div>
                          {p.damage !== null && (
                            <div className="flex items-baseline gap-1">
                              <dt>hero damage</dt>
                              <dd className="font-semibold text-[var(--f-dim)]">{compactNumber(p.damage)}</dd>
                            </div>
                          )}
                          {p.healing !== null && (
                            <div className="flex items-baseline gap-1">
                              <dt>healing</dt>
                              <dd className="font-semibold text-[var(--f-dim)]">{compactNumber(p.healing)}</dd>
                            </div>
                          )}
                          {p.lastHits > 0 && (
                            <div className="flex items-baseline gap-1">
                              <dt>last hits / denies</dt>
                              <dd className="font-semibold text-[var(--f-dim)]">
                                {p.lastHits} / {p.denies}
                              </dd>
                            </div>
                          )}
                        </dl>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {hasTimeline ? (
        <section className="f-panel mt-4 p-3.5 sm:p-4" aria-label="Souls timeline">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="f-display text-[15px] font-semibold tracking-tight text-[var(--f-ink)]">Souls timeline</h3>
            <p className="text-[11.5px] text-[var(--f-mute)]">
              Net worth per snapshot. Green lines are Team 0, amber lines are Team 1. Select a player to highlight.
            </p>
          </div>
          <LineChart
            series={series}
            xMin={0}
            xMax={maxT}
            yMin={0}
            yMax={maxSouls}
            yTicks={[0, maxSouls / 2, maxSouls]}
            xTicks={[0, maxT / 2, maxT]}
            formatY={(v) => compactNumber(v)}
            formatX={(v) => formatDuration(v).replace(/^0:/, '')}
            height={210}
            ariaLabel={`Souls over match time for all 12 players, up to ${compactNumber(maxSouls)} souls at ${formatDuration(maxT)}.`}
          />
          <div className="mt-3 flex flex-wrap gap-1.5" role="list" aria-label="Players in the souls timeline">
            {[0, 1].map((team) => {
              const players = detail.players.filter((p) => (p.team === 1 ? 1 : 0) === team)
              return players.map((p, idx) => {
                const active = focus === null || focus === p.accountId
                const final = p.timeline.length > 0 ? p.timeline[p.timeline.length - 1].netWorth : p.netWorth
                return (
                  <button
                    key={`${team}-${p.accountId}`}
                    type="button"
                    role="listitem"
                    onClick={() => setFocus((cur) => (cur === p.accountId ? null : p.accountId))}
                    aria-pressed={focus === p.accountId}
                    title={`${p.heroName}: ${formatNumber(final)} souls at ${formatDuration(p.timeline[p.timeline.length - 1]?.t ?? detail.durationS)}`}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[11px] font-medium transition-opacity focus-visible:outline-2 focus-visible:outline-[var(--f-amber)]',
                      focus === p.accountId
                        ? 'border-[var(--f-amber)]/60 bg-[var(--f-amber)]/10 text-[var(--f-ink)]'
                        : 'border-[var(--f-line)] text-[var(--f-dim)] hover:border-[var(--f-line-2)]',
                      !active && 'opacity-35'
                    )}
                  >
                    <span className="size-2 shrink-0 rounded-full" style={{ background: teamColor(team, idx) }} aria-hidden />
                    {p.heroName}
                    <span className="f-num text-[10.5px] text-[var(--f-mute)]">{compactNumber(final)}</span>
                  </button>
                )
              })
            })}
          </div>
        </section>
      ) : (
        <p className="f-num mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-[11.5px] text-[var(--f-mute)]">
          <span className="inline-flex items-center gap-1.5">
            <Clock3 className="size-3" aria-hidden /> {formatDateTime(detail.startTime)} · {formatDuration(detail.durationS)} ·{' '}
            {detail.modeLabel}
          </span>
          <span>The game data has no souls snapshots for this match.</span>
        </p>
      )}
      <p className="f-num mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-[11px] text-[var(--f-mute)]">
        <span className="inline-flex items-center gap-1.5">
          <Clock3 className="size-3" aria-hidden /> {formatDateTime(detail.startTime)}
        </span>
        <span>{formatDuration(detail.durationS)}</span>
        <span>{detail.modeLabel}</span>
      </p>
    </div>
  )
}
