import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Box, LayoutGrid, PackageOpen, Search, ShoppingBag, Swords, X } from 'lucide-react'
import {
  MODE_LABELS,
  type HeroStatsPayload,
  type HeroStatView,
  type ItemPerfView,
  type ItemStatsPayload,
  type Tier
} from '@shared/types'
import { SLOT_COLORS, TIER_ORDER, TIER_STYLES } from '@shared/tiers'
import { compactNumber, formatNumber } from '@shared/format'
import { heroPortraitSrc } from '@shared/counterItems'
import { getHeroStats, getItemStats } from '@/lib/data'
import { useAsync } from '@/lib/hooks'
import { useAtlas } from '@/state/AtlasContext'
import { navigate } from '@/lib/router'
import { rememberScroll, consumePendingScroll, scrollContainer } from '@/lib/scrollMemory'
import { cn } from '@/lib/utils'
import { localItemIcon } from '@/lib/localItemIcons'
import { Skeleton } from '@/components/ui/Feedback'
import { HeroArt } from '@/components/ui/HeroArt'
import { FieldEmpty, FieldError, FieldHeader, FieldModeTabs, FieldPage, FieldRefresh, FieldTier } from '@/components/field'
import { SectionHeading, usePersistentFilters } from '@/components/intel/shared'

export type IntelTab = 'heroes' | 'items'

function hueOf(heroId: number): number {
  return (heroId * 47 + 13) % 360
}

function titleCase(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s
}

function slotColor(slot: string): string {
  return SLOT_COLORS[slot.toLowerCase()] ?? 'var(--f-amber)'
}

function slotLabel(slot: string): string {
  if (!slot) return 'Upgrade'
  return slot.charAt(0).toUpperCase() + slot.slice(1)
}

/** Restores the remembered scroll position once the grid content is on screen. */
function useScrollRestore(tabKey: string, ready: boolean): void {
  const restored = useRef(false)
  useEffect(() => {
    if (restored.current || !ready) return
    restored.current = true
    const y = consumePendingScroll(tabKey)
    if (y === null) return
    const scroller = scrollContainer()
    if (!scroller) return
    let raf2 = 0
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        scroller.scrollTop = y
      })
    })
    return () => {
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
    }
  }, [tabKey, ready])
}

export function GameIntelPage({ tab }: { tab: IntelTab }): ReactNode {
  const { mode, setMode } = useAtlas()
  const heroes = useAsync(() => getHeroStats(mode), [mode], { keepPrevious: true })
  const items = useAsync(() => getItemStats(mode), [mode], { keepPrevious: true })

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const next: IntelTab = tab === 'heroes' ? 'items' : 'heroes'
    navigate(next === 'heroes' ? '/heroes' : '/items')
  }

  const tabClass = (active: boolean): string =>
    cn(
      'f-tab relative inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-[12.5px] font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--f-amber)]',
      active && 'f-tab--on'
    )

  const heroCount = heroes.data?.list.length
  const itemCount = items.data?.list.length

  return (
    <FieldPage>
      <FieldHeader
        title="Game Intel."
        description={`Heroes, items, abilities and builds. Every number is live from deadlock-api.com public ${MODE_LABELS[mode]} matches over the last 30 days.`}
        actions={
          <>
            <FieldModeTabs value={mode} onChange={setMode} />
            <FieldRefresh
              loading={tab === 'heroes' ? heroes.loading : items.loading}
              onClick={tab === 'heroes' ? heroes.reload : items.reload}
              label={tab === 'heroes' ? 'Refresh hero stats' : 'Refresh item stats'}
            />
          </>
        }
      />

      <div
        role="tablist"
        aria-label="Game Intel sections"
        onKeyDown={onTabKey}
        className="mb-5 inline-flex items-center rounded-lg border border-[var(--f-line)] bg-[var(--f-panel)] p-1"
      >
        <button
          type="button"
          role="tab"
          id="intel-tab-heroes"
          aria-selected={tab === 'heroes'}
          aria-controls="intel-panel"
          tabIndex={tab === 'heroes' ? 0 : -1}
          onClick={() => navigate('/heroes')}
          className={tabClass(tab === 'heroes')}
        >
          <Swords className="size-3.5" aria-hidden />
          Heroes
          {heroCount !== undefined && <span className="f-num text-[11px] font-medium opacity-70">{heroCount}</span>}
        </button>
        <button
          type="button"
          role="tab"
          id="intel-tab-items"
          aria-selected={tab === 'items'}
          aria-controls="intel-panel"
          tabIndex={tab === 'items' ? 0 : -1}
          onClick={() => navigate('/items')}
          className={tabClass(tab === 'items')}
        >
          <ShoppingBag className="size-3.5" aria-hidden />
          Items
          {itemCount !== undefined && <span className="f-num text-[11px] font-medium opacity-70">{itemCount}</span>}
        </button>
      </div>

      <div id="intel-panel" role="tabpanel" aria-labelledby={`intel-tab-${tab}`}>
        {tab === 'heroes' ? <HeroesGrid payload={heroes} /> : <ItemsGrid payload={items} />}
      </div>
    </FieldPage>
  )
}

/* ------------------------------------------------------------------ heroes */

type HeroSortKey = 'winrate' | 'pickrate' | 'matches' | 'kda' | 'name'

interface HeroFilters {
  q: string
  role: string
  tier: string
  sort: HeroSortKey
}

const HERO_FILTER_DEFAULTS: HeroFilters = { q: '', role: 'all', tier: 'all', sort: 'winrate' }

function HeroesGrid({ payload }: { payload: ReturnType<typeof useAsync<HeroStatsPayload>> }): ReactNode {
  const { mode } = useAtlas()
  const [filters, update] = usePersistentFilters<HeroFilters>('atlas.intel.heroFilters.v1', HERO_FILTER_DEFAULTS)
  const { q, role, tier, sort } = filters
  const list = payload.data?.list ?? []
  const loading = payload.loading && !payload.data
  useScrollRestore('heroes', !loading && list.length >= 0)

  const roles = useMemo(() => {
    const counts = new Map<string, number>()
    for (const h of list) {
      const key = h.heroType.trim().toLowerCase()
      if (!key) continue
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1])
  }, [list])

  const tierCounts = useMemo(() => {
    const counts: Record<Tier, number> = { S: 0, A: 0, B: 0, C: 0, D: 0 }
    for (const h of list) counts[h.tier]++
    return counts
  }, [list])

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase()
    const rows = list.filter((h) => {
      if (query && !h.name.toLowerCase().includes(query) && !h.role.toLowerCase().includes(query) && !h.heroType.toLowerCase().includes(query)) {
        return false
      }
      if (role !== 'all' && h.heroType.trim().toLowerCase() !== role) return false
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
  }, [list, q, role, tier, sort])

  const filtersActive = q.trim() !== '' || role !== 'all' || tier !== 'all'
  const clearFilters = (): void => update({ q: '', role: 'all', tier: 'all' })

  const openHero = (heroId: number): void => {
    rememberScroll('heroes', scrollContainer()?.scrollTop ?? 0)
    navigate(`/heroes/${heroId}`)
  }

  return (
    <div>
      <div className="mb-5 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="f-field min-w-[220px] flex-1">
            <Search className="size-4 shrink-0 text-[var(--f-amber)]" aria-hidden />
            <input
              value={q}
              onChange={(e) => update({ q: e.target.value })}
              placeholder="Search heroes, roles or types"
              aria-label="Search heroes"
              className="f-input"
              spellCheck={false}
            />
            {q && (
              <button type="button" onClick={() => update({ q: '' })} className="f-icon-btn !size-7 !border-0" aria-label="Clear search">
                <X className="size-3.5" aria-hidden />
              </button>
            )}
          </div>
          <select
            value={sort}
            onChange={(e) => update({ sort: e.target.value as HeroSortKey })}
            className="f-select"
            aria-label="Sort heroes"
          >
            <option value="winrate">Sort: Win rate</option>
            <option value="pickrate">Sort: Pick rate</option>
            <option value="matches">Sort: Games played</option>
            <option value="kda">Sort: KDA</option>
            <option value="name">Sort: Name (A to Z)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter heroes by type">
          <button type="button" aria-pressed={role === 'all'} onClick={() => update({ role: 'all' })} className="f-chip">
            <LayoutGrid className="size-3.5" aria-hidden />
            All types
            <span className="f-num text-[11px] opacity-70">{list.length}</span>
          </button>
          {roles.map(([key, count]) => (
            <button key={key} type="button" aria-pressed={role === key} onClick={() => update({ role: role === key ? 'all' : key })} className="f-chip">
              {titleCase(key)}
              <span className="f-num text-[11px] opacity-70">{count}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter heroes by tier">
          <button type="button" aria-pressed={tier === 'all'} onClick={() => update({ tier: 'all' })} className="f-chip">
            All tiers
          </button>
          {TIER_ORDER.map((t) => (
            <button key={t} type="button" aria-pressed={tier === t} onClick={() => update({ tier: tier === t ? 'all' : t })} className="f-chip">
              <span className="size-1.5 rounded-full" style={{ background: TIER_STYLES[t].text }} aria-hidden />
              {t} tier
              <span className="f-num text-[11px] opacity-70">{tierCounts[t]}</span>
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
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" aria-busy="true" aria-label="Loading heroes">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="f-panel overflow-hidden">
              <Skeleton className="aspect-[3/4] w-full rounded-none" />
              <div className="space-y-2 p-3">
                <Skeleton className="h-4 w-24 rounded-md" />
                <Skeleton className="h-3 w-16 rounded-md" />
              </div>
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <FieldEmpty
          icon={<Swords className="size-4" aria-hidden />}
          title={list.length === 0 ? 'Not enough matches yet' : 'No heroes match these filters'}
          hint={
            list.length === 0
              ? 'The analytics endpoint returned no heroes above the sample threshold for this mode. Try another mode.'
              : 'Try clearing the search, type or tier filter to see more heroes.'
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
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {filtered.map((hero) => (
            <HeroCard key={hero.heroId} hero={hero} onOpen={openHero} />
          ))}
        </div>
      )}

      {payload.data && (
        <p className="mt-4 text-[11.5px] text-[var(--f-mute)]">
          Showing {filtered.length} of {list.length} heroes with at least {payload.data.minMatches} matches. Based on{' '}
          <span className="f-num">{compactNumber(payload.data.totalMatches)}</span> {MODE_LABELS[mode]} matches analysed. Source:
          deadlock-api.com hero stats, last 30 days.
        </p>
      )}
    </div>
  )
}

function HeroCard({ hero, onOpen }: { hero: HeroStatView; onOpen: (heroId: number) => void }): ReactNode {
  const strong = hero.winRate >= 50
  return (
    <button
      type="button"
      onClick={() => onOpen(hero.heroId)}
      aria-label={`Open ${hero.name}. Tier ${hero.tier}, ${hero.winRate.toFixed(1)} percent win rate, ${hero.pickRate.toFixed(1)} percent pick rate.`}
      className="intel-card group relative block overflow-hidden rounded-xl border border-[var(--f-line)] bg-[var(--f-panel)] text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--f-amber)]"
    >
      <span className="block p-2 pb-0">
        <HeroArt
          src={hero.card}
          fallbackSrc={hero.image}
          lastResortSrc={heroPortraitSrc(hero.name)}
          name={hero.name}
          hue={hueOf(hero.heroId)}
          view="card"
          loading="lazy"
        />
      </span>
      <span className="block px-3 pt-2.5 pb-3">
        <span className="flex min-w-0 items-center justify-between gap-2">
          <span className="f-display truncate text-[15px] leading-tight font-bold tracking-tight text-[var(--f-ink)]">
            {hero.name}
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            {hero.rank > 0 && (
              <span className="f-num rounded border border-[var(--f-line-2)] bg-[var(--f-ground)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--f-dim)]">
                #{hero.rank}
              </span>
            )}
            <FieldTier tier={hero.tier} />
          </span>
        </span>
        <span className="mt-1.5 flex items-baseline gap-1.5">
          <span className={cn('f-num text-[21px] leading-none font-bold', strong ? 'text-[var(--f-win)]' : 'text-[var(--f-loss)]')}>
            {hero.winRate.toFixed(1)}%
          </span>
          <span className="text-[10.5px] text-[var(--f-mute)]">win rate</span>
        </span>
        <span className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[var(--f-mute)]">
          <span className="f-num truncate">{hero.pickRate.toFixed(1)}% pick</span>
          {hero.heroType && <span className="truncate capitalize">{hero.heroType}</span>}
        </span>
      </span>
    </button>
  )
}

/* ------------------------------------------------------------------- items */

type ShopCategory = 'weapon' | 'vitality' | 'spirit'

interface ItemFilters {
  q: string
  activation: string
}

const ITEM_FILTER_DEFAULTS: ItemFilters = { q: '', activation: 'all' }

const TIER_PRICES: Record<number, number> = { 1: 800, 2: 1600, 3: 3200, 4: 6400 }

const SHOP_CATEGORY_ORDER: ShopCategory[] = ['spirit', 'vitality', 'weapon']

function shopCategory(slot: string): ShopCategory | null {
  const key = slot.toLowerCase()
  if (key === 'weapon' || key === 'vitality' || key === 'spirit') return key
  return null
}

function categoryColor(category: ShopCategory): string {
  if (category === 'weapon') return '#d8b383'
  if (category === 'vitality') return '#6fd28c'
  return '#b78ff2'
}

function itemIsActive(item: ItemPerfView): boolean {
  const activation = (item.activation ?? '').toLowerCase()
  return Boolean(item.isActive) || activation.includes('active') || activation === 'press' || activation.startsWith('instant')
}

function tierPrice(items: ItemPerfView[], tier: number): number {
  const counts = new Map<number, number>()
  for (const item of items) {
    if (item.cost > 0) counts.set(item.cost, (counts.get(item.cost) ?? 0) + 1)
  }
  let best = 0
  let bestCount = 0
  for (const [cost, count] of counts) {
    if (count > bestCount) {
      best = cost
      bestCount = count
    }
  }
  return best || TIER_PRICES[tier] || 0
}

function SoulGlyph(): ReactNode {
  return (
    <svg className="shop-soul-glyph" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M8 1.4c2.5 1.9 4 3.7 4 5.9 0 1.5-.8 2.7-2 3.5 1.9.7 3.2 1.8 3.2 3.2 0 1.1-1 1.9-2.4 1.9-1.2 0-2.1-.5-2.8-1.4-.7.9-1.6 1.4-2.8 1.4-1.4 0-2.4-.8-2.4-1.9 0-1.4 1.3-2.5 3.2-3.2-1.2-.8-2-2-2-3.5 0-2.2 1.5-4 4-5.9Z"
        fill="currentColor"
      />
    </svg>
  )
}

function ItemsGrid({ payload }: { payload: ReturnType<typeof useAsync<ItemStatsPayload>> }): ReactNode {
  const [filters, update] = usePersistentFilters<ItemFilters>('atlas.intel.itemFilters.v2', ITEM_FILTER_DEFAULTS)
  const { q, activation } = filters
  const list = payload.data?.list ?? []
  const loading = payload.loading && !payload.data
  const [failedIcons, setFailedIcons] = useState<Record<number, boolean>>({})
  useScrollRestore('items', !loading)

  const shopItems = useMemo(() => list.filter((it) => shopCategory(it.slot) !== null), [list])

  const rows = useMemo(() => {
    const query = q.trim().toLowerCase()
    return shopItems.filter((it) => {
      if (query && !it.name.toLowerCase().includes(query) && !it.slot.toLowerCase().includes(query)) return false
      if (activation !== 'all') {
        const isActive = itemIsActive(it)
        if (activation === 'active' && !isActive) return false
        if (activation === 'passive' && isActive) return false
      }
      return true
    })
  }, [shopItems, q, activation])

  const tierGroups = useMemo(() => {
    const groups: Record<number, ItemPerfView[]> = { 1: [], 2: [], 3: [], 4: [] }
    for (const it of rows) {
      const t = Math.max(1, Math.min(4, it.tier || 1))
      groups[t].push(it)
    }
    for (const key of [1, 2, 3, 4]) {
      groups[key].sort((a, b) => {
        const ca = shopCategory(a.slot) ?? 'weapon'
        const cb = shopCategory(b.slot) ?? 'weapon'
        const order = SHOP_CATEGORY_ORDER.indexOf(ca) - SHOP_CATEGORY_ORDER.indexOf(cb)
        return order || a.name.localeCompare(b.name)
      })
    }
    return groups
  }, [rows])

  const filtersActive = q.trim() !== '' || activation !== 'all'
  const clearFilters = (): void => update({ q: '', activation: 'all' })

  const openItem = (itemId: number): void => {
    rememberScroll('items', scrollContainer()?.scrollTop ?? 0)
    navigate(`/items/${itemId}`)
  }

  const missingList = useMemo(
    () =>
      shopItems
        .filter((it) => !localItemIcon(it.name) && (!it.image || failedIcons[it.itemId]))
        .map((it) => it.name)
        .sort((a, b) => a.localeCompare(b)),
    [shopItems, failedIcons]
  )

  const tierBlocks = [1, 2, 3, 4].map((tier) => ({ tier, items: tierGroups[tier] ?? [] })).filter((b) => b.items.length > 0)

  return (
    <div className="shop-list">
      {/* ------------------------------------------------------- filters */}
      <div className="shop-filters mb-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="f-field min-w-[220px] flex-1">
            <Search className="size-4 shrink-0 text-[var(--f-amber)]" aria-hidden />
            <input
              value={q}
              onChange={(e) => update({ q: e.target.value })}
              placeholder="Search items"
              aria-label="Search items"
              className="f-input"
              spellCheck={false}
            />
            {q && (
              <button type="button" onClick={() => update({ q: '' })} className="f-icon-btn !size-7 !border-0" aria-label="Clear search">
                <X className="size-3.5" aria-hidden />
              </button>
            )}
          </div>

          <div className="shop-segment" role="group" aria-label="Filter by activation">
            {(
              [
                ['all', 'All'],
                ['active', 'Active'],
                ['passive', 'Passive']
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={activation === id}
                onClick={() => update({ activation: id })}
                className={cn('shop-segment-btn', activation === id && 'is-active')}
              >
                {label}
              </button>
            ))}
          </div>

          {filtersActive && (
            <button type="button" onClick={clearFilters} className="f-btn f-btn--quiet !h-8 !px-2 text-[12px]">
              <X className="size-3.5" aria-hidden /> Clear filters
            </button>
          )}
        </div>
      </div>

      {/* ------------------------------------------------------- empty states */}
      {payload.error && !payload.data ? (
        <FieldError message={payload.error} onRetry={payload.reload} />
      ) : loading ? (
        <div className="shop-rows" aria-busy="true" aria-label="Loading items">
          {Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className="shop-row shop-row--skeleton">
              <Skeleton className="h-[104px] w-[104px] rounded-lg" />
              <div className="flex flex-1 flex-col gap-2 py-1">
                <Skeleton className="h-4 w-40 rounded" />
                <Skeleton className="h-3 w-28 rounded" />
                <Skeleton className="h-3 w-full rounded" />
                <Skeleton className="h-3 w-3/4 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : rows.length === 0 ? (
        <FieldEmpty
          icon={<PackageOpen className="size-4" aria-hidden />}
          title={list.length === 0 ? 'Not enough item data yet' : 'No items match these filters'}
          hint={
            list.length === 0
              ? 'The analytics endpoint returned no shop upgrades above the sample threshold for this mode. Try another mode.'
              : 'Try another activation filter or search term.'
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
        /* ------------------------------------------------------- tier list */
        <>
          {tierBlocks.map(({ tier, items }) => (
            <section key={tier} className="shop-tier-block" aria-label={`Tier ${tier} items`}>
              <div className="shop-tier-heading">
                <h3 className="shop-tier-name">Tier {tier}</h3>
                <span className="shop-tier-meta">
                  <SoulGlyph />
                  {formatNumber(tierPrice(items, tier))} souls · {items.length} items
                </span>
              </div>
              <div className="shop-rows">
                {items.map((item) => {
                  const category = shopCategory(item.slot) ?? 'weapon'
                  const isActive = itemIsActive(item)
                  const iconSrc = localItemIcon(item.name) ?? item.image
                  const showFallback = !iconSrc || failedIcons[item.itemId]
                  return (
                    <button
                      key={item.itemId}
                      type="button"
                      onClick={() => openItem(item.itemId)}
                      aria-label={`Open ${item.name}. ${slotLabel(item.slot)}, tier ${item.tier}.`}
                      className="shop-row"
                      style={{ ['--cat' as string]: categoryColor(category) }}
                    >
                      <span className="shop-row-icon">
                        {showFallback ? (
                          <span className="shop-row-fallback" title={`${item.name} icon missing`} aria-label={`${item.name} icon missing`}>
                            <Box aria-hidden />
                          </span>
                        ) : (
                          <img
                            src={iconSrc}
                            alt={item.name}
                            title={item.name}
                            draggable={false}
                            loading="lazy"
                            decoding="async"
                            onError={() =>
                              setFailedIcons((prev) => (prev[item.itemId] ? prev : { ...prev, [item.itemId]: true }))
                            }
                          />
                        )}
                      </span>
                      <span className="shop-row-body">
                        <span className="shop-row-top">
                          <span className="shop-row-name">{item.name}</span>
                          {item.isCounter && <span className="shop-row-counter">Counter</span>}
                        </span>
                        <span className="shop-row-meta">
                          <SoulGlyph />
                          <span className="f-num">{formatNumber(item.cost)}</span>
                          <span className="shop-row-dot">·</span>
                          <span>{slotLabel(item.slot)}</span>
                          {isActive && (
                            <>
                              <span className="shop-row-dot">·</span>
                              <span>Active</span>
                            </>
                          )}
                        </span>
                        <span className="shop-row-desc">{item.description || 'No description available.'}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </section>
          ))}
        </>
      )}

      {missingList.length > 0 && (
        <p className="shop-missing mt-2 text-[11.5px] text-[var(--f-mute)]">
          Missing icons ({missingList.length}): {missingList.join(', ')}
        </p>
      )}
    </div>
  )
}
