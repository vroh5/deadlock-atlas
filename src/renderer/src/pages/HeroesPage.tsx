import { useMemo, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, LayoutGrid, Search, Swords, X } from 'lucide-react'
import { MODE_LABELS, type HeroCounterItemsView, type HeroStatView, type Tier } from '@shared/types'
import { TIER_ORDER, TIER_STYLES } from '@shared/tiers'
import { compactNumber } from '@shared/format'
import { getHeroCounters, getHeroStats } from '@/lib/data'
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
  FieldHeader,
  FieldModeTabs,
  FieldPage,
  FieldRefresh,
  FieldTier
} from '@/components/field'

type SortKey = 'winrate' | 'pickrate' | 'matches' | 'kda' | 'name'

const SORT_DIR: Record<SortKey, 'asc' | 'desc'> = {
  winrate: 'desc',
  pickrate: 'desc',
  matches: 'desc',
  kda: 'desc',
  name: 'asc'
}

const COUNTER_STAGE_LABELS = [
  ['early', 'Early'],
  ['mid', 'Mid'],
  ['late', 'Late']
] as const

function hueOf(heroId: number): number {
  return (heroId * 47 + 13) % 360
}

function titleCase(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s
}

export function HeroesPage(): ReactNode {
  const { mode, setMode } = useAtlas()
  const payload = useAsync(() => getHeroStats(mode), [mode], { keepPrevious: true })
  const counterItems = useAsync(() => getHeroCounters(), [])
  const [query, setQuery] = useState('')
  const [role, setRole] = useState<string>('all')
  const [tier, setTier] = useState<Tier | 'all'>('all')
  const [sort, setSort] = useState<SortKey>('winrate')

  const list = payload.data?.list ?? []
  const loading = payload.loading && !payload.data

  const roles = useMemo(() => {
    const set = new Set<string>()
    for (const h of list) if (h.role) set.add(h.role.toLowerCase())
    return [...set].sort()
  }, [list])

  const tierCounts = useMemo(() => {
    const counts: Record<Tier, number> = { S: 0, A: 0, B: 0, C: 0, D: 0 }
    for (const h of list) counts[h.tier]++
    return counts
  }, [list])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const rows = list.filter((h) => {
      if (q && !h.name.toLowerCase().includes(q) && !h.role.toLowerCase().includes(q)) return false
      if (role !== 'all' && h.role.toLowerCase() !== role) return false
      if (tier !== 'all' && h.tier !== tier) return false
      return true
    })
    const sorted = [...rows]
    sorted.sort((a, b) => {
      switch (sort) {
        case 'pickrate':
          return b.pickRate - a.pickRate || b.winRate - a.winRate
        case 'matches':
          return b.matches - a.matches
        case 'kda':
          return b.kda - a.kda
        case 'name':
          return a.name.localeCompare(b.name)
        default:
          return b.winRate - a.winRate || b.matches - a.matches
      }
    })
    return sorted
  }, [list, query, role, tier, sort])

  const filtersActive = query.trim() !== '' || role !== 'all' || tier !== 'all'

  const clearFilters = (): void => {
    setQuery('')
    setRole('all')
    setTier('all')
  }

  const sortHeader = (key: SortKey, label: string, align: 'left' | 'right' = 'left'): ReactNode => {
    const active = sort === key
    const dir = SORT_DIR[key]
    const Icon = dir === 'asc' ? ArrowUp : ArrowDown
    return (
      <th
        scope="col"
        aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}
        className={cn('py-2.5', align === 'right' ? 'px-2 text-right' : 'px-2 text-left')}
      >
        <button
          type="button"
          className="f-th-sort"
          data-active={active ? 'true' : undefined}
          onClick={() => setSort(key)}
        >
          {label}
          {active && <Icon className="size-3 text-[var(--f-amber)]" aria-hidden />}
        </button>
      </th>
    )
  }

  return (
    <FieldPage>
      <FieldHeader
        title="Every hero, ranked by results."
        description={`Win rate, pick rate and sample size across the last 30 days of public ${MODE_LABELS[mode]} matches. Select a column to sort. Select a hero for counters, builds and items.`}
        actions={
          <>
            <FieldModeTabs value={mode} onChange={setMode} />
            <FieldRefresh loading={payload.loading} onClick={payload.reload} label="Refresh hero stats" />
          </>
        }
      />

      {/* ---------------------------------------------------------- toolbar */}
      <div className="mb-5 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="f-field min-w-[220px] flex-1">
            <Search className="size-4 shrink-0 text-[var(--f-amber)]" aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search heroes or roles"
              aria-label="Search heroes or roles"
              className="f-input"
              spellCheck={false}
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} className="f-icon-btn !size-7 !border-0" aria-label="Clear search">
                <X className="size-3.5" aria-hidden />
              </button>
            )}
          </div>
          <select value={role} onChange={(e) => setRole(e.target.value)} className="f-select" aria-label="Filter by role">
            <option value="all">All roles</option>
            {roles.map((r) => (
              <option key={r} value={r}>
                {titleCase(r)}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" aria-pressed={tier === 'all'} onClick={() => setTier('all')} className="f-chip">
            <LayoutGrid className="size-3.5" aria-hidden />
            All tiers ({list.length})
          </button>
          {TIER_ORDER.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={tier === t}
              onClick={() => setTier(tier === t ? 'all' : t)}
              className="f-chip"
            >
              <span className="size-1.5 rounded-full" style={{ background: TIER_STYLES[t].text }} aria-hidden />
              {t} tier ({tierCounts[t]})
            </button>
          ))}
          {filtersActive && (
            <button type="button" onClick={clearFilters} className="f-btn f-btn--quiet !h-8 !px-2 text-[12px]">
              <X className="size-3.5" aria-hidden /> Clear filters
            </button>
          )}
        </div>
      </div>

      {payload.error && !payload.data ? (
        <FieldError message={payload.error} onRetry={payload.reload} />
      ) : loading ? (
        <div className="f-panel space-y-2 p-4" aria-busy="true" aria-label="Loading hero table">
          {Array.from({ length: 10 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full rounded-md" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <FieldEmpty
          icon={<Swords className="size-4" aria-hidden />}
          title={list.length === 0 ? 'Not enough matches yet' : 'No heroes match these filters'}
          hint={
            list.length === 0
              ? 'The analytics endpoint returned no heroes above the sample threshold for this mode. Try another mode.'
              : 'Try clearing the search or tier filter to see more heroes.'
          }
          action={
            filtersActive ? (
              <button type="button" onClick={clearFilters} className="f-btn">
                Clear filters
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="f-panel overflow-hidden">
          <div className="f-scroll overflow-x-auto">
            <table className="field-table">
              <caption className="sr-only">
                Heroes ranked by {sort === 'name' ? 'name' : sort === 'winrate' ? 'win rate' : sort === 'pickrate' ? 'pick rate' : sort === 'matches' ? 'sample size' : 'KDA'}, last 30 days
              </caption>
              <thead>
                <tr className="border-b border-[var(--f-line)]">
                  <th scope="col" className="hidden w-[48px] py-2.5 pr-1 pl-4 text-right md:table-cell">
                    Rank
                  </th>
                  {sortHeader('name', 'Hero')}
                  {sortHeader('winrate', 'Win rate', 'right')}
                  <th scope="col" aria-sort={sort === 'pickrate' ? 'descending' : 'none'} className="hidden w-[96px] px-2 py-2.5 text-right sm:table-cell">
                    <button type="button" className="f-th-sort" data-active={sort === 'pickrate' ? 'true' : undefined} onClick={() => setSort('pickrate')}>
                      Pick rate
                      {sort === 'pickrate' && <ArrowDown className="size-3 text-[var(--f-amber)]" aria-hidden />}
                    </button>
                  </th>
                  <th scope="col" aria-sort={sort === 'matches' ? 'descending' : 'none'} className="hidden w-[104px] px-2 py-2.5 text-right md:table-cell">
                    <button type="button" className="f-th-sort" data-active={sort === 'matches' ? 'true' : undefined} onClick={() => setSort('matches')}>
                      Sample
                      {sort === 'matches' && <ArrowDown className="size-3 text-[var(--f-amber)]" aria-hidden />}
                    </button>
                  </th>
                  <th scope="col" aria-sort={sort === 'kda' ? 'descending' : 'none'} className="hidden w-[76px] px-2 py-2.5 text-right lg:table-cell">
                    <button type="button" className="f-th-sort" data-active={sort === 'kda' ? 'true' : undefined} onClick={() => setSort('kda')}>
                      KDA
                      {sort === 'kda' && <ArrowDown className="size-3 text-[var(--f-amber)]" aria-hidden />}
                    </button>
                  </th>
                  <th scope="col" className="hidden w-[124px] py-2.5 pr-4 pl-2 text-left xl:table-cell">
                    Counter items
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((hero) => (
                  <HeroRow key={hero.heroId} hero={hero} counters={counterItems.data?.[hero.heroId] ?? null} />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {payload.data && (
        <p className="mt-3 text-[11.5px] text-[var(--f-mute)]">
          Showing {filtered.length} of {list.length} heroes with at least {payload.data.minMatches} matches. Based on{' '}
          <span className="f-num">{compactNumber(payload.data.totalMatches)}</span> {MODE_LABELS[mode]} matches analysed
          {role !== 'all' ? `. Role: ${titleCase(role)}.` : '.'} Source: deadlock-api.com hero stats, ranked window 30 days.
        </p>
      )}
    </FieldPage>
  )
}

function HeroRow({ hero, counters }: { hero: HeroStatView; counters: HeroCounterItemsView | null }): ReactNode {
  const strong = hero.winRate >= 50
  const icons = counters
    ? COUNTER_STAGE_LABELS.map(([stage, label]) => {
        const first = counters.rows[stage][0]
        return first ? { ...first, stageLabel: label } : null
      }).filter((x): x is NonNullable<typeof x> => x !== null)
    : []
  return (
    <tr className="field-row">
      <td className="f-num hidden py-2.5 pr-1 pl-4 text-right text-[12px] text-[var(--f-mute)] md:table-cell">{hero.rank}</td>
      <td className="py-2.5 pr-2 pl-4 md:pl-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <HeroAvatar src={hero.image} name={hero.name} hue={hueOf(hero.heroId)} size="sm" />
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <span className="f-display truncate text-[13px] font-semibold text-[var(--f-ink)]">{hero.name}</span>
              <FieldTier tier={hero.tier} />
            </div>
            <p className="truncate text-[11.5px] text-[var(--f-mute)] capitalize max-sm:normal-case md:normal-case">
              {hero.pickRate.toFixed(1)}% pick, {compactNumber(hero.matches)} games, {hero.kda.toFixed(2)} KDA
            </p>
            <p className="hidden truncate text-[11.5px] text-[var(--f-mute)] md:block">
              {hero.role ? titleCase(hero.role) : 'Hero'}
              <span className="sm:hidden">
                , {hero.pickRate.toFixed(1)}% pick, {compactNumber(hero.matches)} games
              </span>
            </p>
          </div>
        </div>
        <button
          type="button"
          className="field-row-hit"
          onClick={() => navigate(`/heroes/${hero.heroId}`)}
          aria-label={`Open ${hero.name} hero page. Tier ${hero.tier}, ${hero.winRate.toFixed(1)} percent win rate, ${hero.pickRate.toFixed(1)} percent pick rate, ${compactNumber(hero.matches)} matches, ${hero.kda.toFixed(2)} KDA.`}
        />
      </td>
      <td className="w-[120px] py-2.5 pr-2 pl-2 sm:w-[168px]">
        <div className="flex items-center justify-end gap-2.5">
          <FieldBar
            value={hero.winRate}
            tone={strong ? 'win' : 'loss'}
            className="hidden max-w-[84px] flex-1 sm:block"
          />
          <span
            className={cn(
              'f-num w-[52px] text-right text-[12.5px] font-semibold whitespace-nowrap',
              strong ? 'text-[var(--f-win)]' : 'text-[var(--f-loss)]'
            )}
          >
            {hero.winRate.toFixed(1)}%
          </span>
        </div>
      </td>
      <td className="f-num hidden px-2 py-2.5 text-right text-[12.5px] whitespace-nowrap text-[var(--f-dim)] sm:table-cell">
        {hero.pickRate.toFixed(1)}%
      </td>
      <td className="f-num hidden px-2 py-2.5 text-right text-[12.5px] whitespace-nowrap text-[var(--f-dim)] md:table-cell">
        {compactNumber(hero.matches)}
      </td>
      <td className="f-num hidden px-2 py-2.5 text-right text-[12.5px] whitespace-nowrap text-[var(--f-dim)] lg:table-cell">
        {hero.kda.toFixed(2)}
      </td>
      <td className="hidden py-2.5 pr-4 pl-2 xl:table-cell">
        {icons.length > 0 ? (
          <span className="flex items-center gap-1.5">
            {icons.map((it) => (
              <ItemImage
                key={it.itemId}
                src={it.image}
                name={`${it.stageLabel}: ${it.name}, ${it.reason}`}
                className="size-6"
              />
            ))}
          </span>
        ) : (
          <span className="text-[11.5px] text-[var(--f-mute)]">Not loaded</span>
        )}
      </td>
    </tr>
  )
}