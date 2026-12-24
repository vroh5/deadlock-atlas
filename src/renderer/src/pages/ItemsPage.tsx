import { useMemo, useState, type ReactNode } from 'react'
import { Crosshair, HeartPulse, LayoutGrid, PackageOpen, Search, Sparkles, X } from 'lucide-react'
import { MODE_LABELS, type ItemPerfView } from '@shared/types'
import { SLOT_COLORS } from '@shared/tiers'
import { compactNumber, formatMinutes, formatNumber } from '@shared/format'
import { getItemStats } from '@/lib/data'
import { useAsync } from '@/lib/hooks'
import { useAtlas } from '@/state/AtlasContext'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/Feedback'
import { ItemImage } from '@/components/ui/HeroImage'
import {
  FieldBar,
  FieldEmpty,
  FieldError,
  FieldHeader,
  FieldModeTabs,
  FieldPage,
  FieldRefresh
} from '@/components/field'

type SortKey = 'winrate' | 'pickrate' | 'matches' | 'cost' | 'name'

const SLOT_ICONS: Record<string, ReactNode> = {
  all: <LayoutGrid className="size-3.5" aria-hidden />,
  weapon: <Crosshair className="size-3.5" aria-hidden />,
  spirit: <Sparkles className="size-3.5" aria-hidden />,
  vitality: <HeartPulse className="size-3.5" aria-hidden />
}

const SLOTS: Array<{ key: string; label: string }> = [
  { key: 'all', label: 'All slots' },
  { key: 'weapon', label: 'Weapon' },
  { key: 'spirit', label: 'Spirit' },
  { key: 'vitality', label: 'Vitality' }
]

function slotLabel(slot: string): string {
  if (!slot) return 'Upgrade'
  return slot.charAt(0).toUpperCase() + slot.slice(1)
}

export function ItemsPage(): ReactNode {
  const { mode, setMode } = useAtlas()
  const payload = useAsync(() => getItemStats(mode), [mode], { keepPrevious: true })
  const [query, setQuery] = useState('')
  const [slot, setSlot] = useState('all')
  const [tier, setTier] = useState(0)
  const [sort, setSort] = useState<SortKey>('winrate')

  const list = payload.data?.list ?? []
  const loading = payload.loading && !payload.data

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const rows = list.filter((it) => {
      if (q && !it.name.toLowerCase().includes(q) && !it.slot.toLowerCase().includes(q)) return false
      if (slot !== 'all' && it.slot.toLowerCase() !== slot) return false
      if (tier !== 0 && it.tier !== tier) return false
      return true
    })
    const sorted = [...rows]
    sorted.sort((a, b) => {
      switch (sort) {
        case 'pickrate':
          return b.pickRate - a.pickRate || b.winRate - a.winRate
        case 'matches':
          return b.matches - a.matches
        case 'cost':
          return a.cost - b.cost || a.name.localeCompare(b.name)
        case 'name':
          return a.name.localeCompare(b.name)
        default:
          return b.winRate - a.winRate || b.pickRate - a.pickRate
      }
    })
    return sorted
  }, [list, query, slot, tier, sort])

  const topWin = useMemo(() => {
    const eligible = list.filter((i) => i.matches >= 120)
    return [...eligible].sort((a, b) => b.winRate - a.winRate)[0] ?? null
  }, [list])
  const mostBought = useMemo(() => [...list].sort((a, b) => b.pickRate - a.pickRate)[0] ?? null, [list])

  const filtersActive = query.trim() !== '' || slot !== 'all' || tier !== 0
  const clearFilters = (): void => {
    setQuery('')
    setSlot('all')
    setTier(0)
  }

  const slotCounts = useMemo(() => {
    const counts: Record<string, number> = { all: list.length, weapon: 0, spirit: 0, vitality: 0 }
    for (const it of list) {
      const key = it.slot.toLowerCase()
      if (key in counts) counts[key]++
    }
    return counts
  }, [list])

  return (
    <FieldPage>
      <FieldHeader
        title="Every item, by the numbers."
        description={`Win rate, pick rate and average buy time for shop upgrades across the last 30 days of public ${MODE_LABELS[mode]} matches. Use it to sanity-check your next purchase.`}
        actions={
          <>
            <FieldModeTabs value={mode} onChange={setMode} />
            <FieldRefresh loading={payload.loading} onClick={payload.reload} label="Refresh item stats" />
          </>
        }
      />

      {/* ------------------------------------------------------ summary band */}
      <section className="f-panel mb-5 grid sm:grid-cols-3" aria-label="Item summary">
        <div className="border-b border-[var(--f-line)] px-4 py-3.5 sm:border-r sm:border-b-0">
          <p className="f-kicker">Items tracked</p>
          <div className="mt-2 min-h-[30px]">
            {loading ? (
              <Skeleton className="h-7 w-20 rounded-md" />
            ) : (
              <p className="f-display f-num text-[26px] leading-none font-bold text-[var(--f-ink)]">{list.length}</p>
            )}
          </div>
          <p className="mt-1.5 text-[11.5px] text-[var(--f-mute)]">Shop upgrades above the sample threshold</p>
        </div>
        <div className="border-b border-[var(--f-line)] px-4 py-3.5 sm:border-r sm:border-b-0">
          <p className="f-kicker">Highest win rate</p>
          <div className="mt-2 min-h-[30px]">
            {loading ? (
              <Skeleton className="h-7 w-32 rounded-md" />
            ) : topWin ? (
              <p className="f-display truncate text-[20px] leading-[30px] font-bold text-[var(--f-ink)]">{topWin.name}</p>
            ) : (
              <p className="text-[13px] leading-[30px] text-[var(--f-mute)]">No data yet</p>
            )}
          </div>
          <p className="f-num mt-1.5 truncate text-[11.5px] text-[var(--f-mute)]">
            {topWin ? `${topWin.winRate.toFixed(1)}% win rate, ${compactNumber(topWin.matches)} games` : 'Not enough data yet'}
          </p>
        </div>
        <div className="px-4 py-3.5">
          <p className="f-kicker">Most bought</p>
          <div className="mt-2 min-h-[30px]">
            {loading ? (
              <Skeleton className="h-7 w-32 rounded-md" />
            ) : mostBought ? (
              <p className="f-display truncate text-[20px] leading-[30px] font-bold text-[var(--f-ink)]">{mostBought.name}</p>
            ) : (
              <p className="text-[13px] leading-[30px] text-[var(--f-mute)]">No data yet</p>
            )}
          </div>
          <p className="f-num mt-1.5 truncate text-[11.5px] text-[var(--f-mute)]">
            {mostBought
              ? `${mostBought.pickRate.toFixed(1)}% pick rate, ${mostBought.winRate.toFixed(1)}% win rate`
              : 'Not enough data yet'}
          </p>
        </div>
      </section>

      {/* ---------------------------------------------------------- toolbar */}
      <div className="mb-5 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="f-field min-w-[220px] flex-1">
            <Search className="size-4 shrink-0 text-[var(--f-amber)]" aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search items"
              aria-label="Search items"
              className="f-input"
              spellCheck={false}
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} className="f-icon-btn !size-7 !border-0" aria-label="Clear search">
                <X className="size-3.5" aria-hidden />
              </button>
            )}
          </div>

          <select value={tier} onChange={(e) => setTier(Number(e.target.value))} className="f-select" aria-label="Filter by tier">
            <option value={0}>All tiers</option>
            {[1, 2, 3, 4].map((t) => (
              <option key={t} value={t}>
                Tier {t}
              </option>
            ))}
          </select>

          <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="f-select" aria-label="Sort items">
            <option value="winrate">Sort: Win rate</option>
            <option value="pickrate">Sort: Pick rate</option>
            <option value="matches">Sort: Games played</option>
            <option value="cost">Sort: Cost (low to high)</option>
            <option value="name">Sort: Name (A to Z)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {SLOTS.map((s) => (
            <button key={s.key} type="button" aria-pressed={slot === s.key} onClick={() => setSlot(s.key)} className="f-chip">
              <span style={{ color: s.key === 'all' ? undefined : SLOT_COLORS[s.key] }}>{SLOT_ICONS[s.key]}</span>
              {s.label}
              <span className="f-num text-[11px] opacity-70">{slotCounts[s.key] ?? 0}</span>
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
        <div className="f-panel space-y-2 p-4" aria-busy="true" aria-label="Loading item table">
          {Array.from({ length: 10 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full rounded-md" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <FieldEmpty
          icon={<PackageOpen className="size-4" aria-hidden />}
          title="No items match these filters"
          hint="Try a different slot, tier or search term."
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
              <caption className="sr-only">Shop upgrades with win rate, pick rate, games and average buy time</caption>
              <thead>
                <tr className="border-b border-[var(--f-line)]">
                  <th scope="col" className="px-4 py-2.5">
                    Item
                  </th>
                  <th scope="col" className="hidden w-[84px] px-2 py-2.5 text-right md:table-cell">
                    Cost
                  </th>
                  <th scope="col" className="w-[150px] px-2 py-2.5 text-right">
                    Win rate
                  </th>
                  <th scope="col" className="hidden w-[92px] px-2 py-2.5 text-right sm:table-cell">
                    Pick rate
                  </th>
                  <th scope="col" className="hidden w-[92px] px-2 py-2.5 text-right md:table-cell">
                    Games
                  </th>
                  <th scope="col" className="hidden w-[108px] py-2.5 pr-4 pl-2 text-right lg:table-cell">
                    Avg buy
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => (
                  <ItemRow key={item.itemId} item={item} />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {payload.data && (
        <p className="mt-3 text-[11.5px] text-[var(--f-mute)]">
          Showing {filtered.length} of {list.length} items. Win rate is measured among games where the item was purchased,
          across <span className="f-num">{compactNumber(payload.data.totalMatches)}</span> {MODE_LABELS[mode]} matches
          analysed. Source: deadlock-api.com item stats, last 30 days.
        </p>
      )}
    </FieldPage>
  )
}

function ItemRow({ item }: { item: ItemPerfView }): ReactNode {
  const slotColor = SLOT_COLORS[item.slot.toLowerCase()] ?? 'var(--f-mute)'
  const strong = item.winRate >= 52
  const weak = item.winRate < 49
  return (
    <tr className="field-row">
      <td className="py-2.5 pr-2 pl-4">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)]"
            style={{ backgroundColor: `color-mix(in srgb, ${slotColor} 8%, transparent)` }}
          >
            <ItemImage src={item.image} name={item.name} className="size-8 p-0.5" />
          </span>
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="f-display truncate text-[13px] font-semibold text-[var(--f-ink)]">{item.name}</span>
              {item.tier > 0 && <span className="f-num text-[11.5px] text-[var(--f-mute)]">Tier {item.tier}</span>}
            </div>
            <p className="f-num truncate text-[11.5px] text-[var(--f-mute)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-1.5 rounded-full" style={{ background: slotColor }} aria-hidden />
                {slotLabel(item.slot)}
              </span>
              <span className="md:hidden">, {formatNumber(item.cost)} souls</span>
              <span className="sm:hidden">, {item.pickRate.toFixed(1)}% pick, {compactNumber(item.matches)} games</span>
            </p>
          </div>
        </div>
      </td>
      <td className="f-num hidden px-2 py-2.5 text-right text-[12.5px] whitespace-nowrap text-[var(--f-dim)] md:table-cell">
        {formatNumber(item.cost)}
      </td>
      <td className="py-2.5 pr-2 pl-2">
        <div className="flex items-center justify-end gap-2.5">
          <FieldBar value={item.winRate} tone={strong ? 'win' : weak ? 'loss' : 'amber'} className="hidden max-w-[64px] flex-1 sm:block" />
          <span
            className={cn(
              'f-num w-[52px] text-right text-[12.5px] font-semibold whitespace-nowrap',
              strong ? 'text-[var(--f-win)]' : weak ? 'text-[var(--f-loss)]' : 'text-[var(--f-ink)]'
            )}
          >
            {item.winRate.toFixed(1)}%
          </span>
        </div>
      </td>
      <td className="f-num hidden px-2 py-2.5 text-right text-[12.5px] whitespace-nowrap text-[var(--f-dim)] sm:table-cell">
        {item.pickRate.toFixed(1)}%
      </td>
      <td className="f-num hidden px-2 py-2.5 text-right text-[12.5px] whitespace-nowrap text-[var(--f-dim)] md:table-cell">
        {compactNumber(item.matches)}
      </td>
      <td className="f-num hidden py-2.5 pr-4 pl-2 text-right text-[12.5px] whitespace-nowrap text-[var(--f-dim)] lg:table-cell">
        {item.avgBuyTimeS !== null ? formatMinutes(item.avgBuyTimeS) : 'n/a'}
      </td>
    </tr>
  )
}
