import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode
} from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Filter, Plus, Search, Trash2, X } from 'lucide-react'
import {
  BEST_ITEMS_COUNT,
  MAX_ENEMY_PICKS,
  MATCH_STAGES,
  categoryColorForItem,
  counterAttribution,
  heroPortraitFallbackSrc,
  heroPortraitSrc,
  heroRingColor,
  itemIconFallbackSrc,
  itemIconSrc,
  liveCounterEnemies,
  normalizeEnemySelection,
  rankByEnemyCounters,
  rankTeamCounters,
  searchCounterHeroes,
  type ByEnemyItem,
  type CounterColor,
  type CounterItemsData,
  type MatchStage,
  type TeamCounterEntry
} from '@shared/counterItems'
import type { LiveMatchView } from '@shared/types'
import type { ScoreboardState } from '@shared/scoreboard'
import { cn } from '@/lib/utils'

export interface CounterOverlayProps {
  data: CounterItemsData
  /** Selected enemy heroes, in selection order. */
  heroes: readonly string[]
  /** Optional online hero portraits keyed by lowercased hero name. */
  heroImages?: Record<string, string>
  /** Optional online item icons keyed by exact item name. */
  itemImages?: Record<string, string>
  onChangeHeroes?: (heroes: string[]) => void
  /** Live phase ('standby'|'searching'|'inMatch'|'paused'|'demo'). */
  livePhase?: string
  /** Enemy heroes detected from live match (canonical names, in priority order). */
  liveEnemies?: readonly string[]
  /** Full live match data when in-match; null when not. */
  liveMatch?: LiveMatchView | null
  /** Tab shown on first render when no live enemies are known yet. */
  initialTab?: OverlayTab
  /** Text size multiplier inside the popup (1 = normal). */
  textScale?: number
  /** Automatic scoreboard detection result, when available. */
  scoreboard?: ScoreboardState | null
  /** True when the sidebar is collapsed to the narrow enemy-icon rail. */
  sidebarCollapsed?: boolean
  /** Toggle the sidebar between the full panel and the narrow rail. */
  onToggleSidebar?: () => void
}

type OverlayTab = 'counters' | 'live'

const UNDO_MS = 5000

function initials(name: string): string {
  const words = name.split(/[\s&]+/).filter(Boolean)
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase()
  return name.slice(0, 2).toUpperCase()
}

function ringStyle(hero: string, data: CounterItemsData): CSSProperties {
  return { ['--ring' as string]: heroRingColor(hero, data) }
}

function uniqueSources(list: Array<string | undefined | null>): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const src of list) {
    if (src && !seen.has(src)) {
      seen.add(src)
      out.push(src)
    }
  }
  return out
}

/** Bundled real image first, then an online copy if any, then plain placeholder art. */
function heroSources(hero: string, heroImages?: Record<string, string>): string[] {
  return uniqueSources([
    heroPortraitSrc(hero),
    heroImages?.[hero.toLowerCase()],
    heroPortraitFallbackSrc(hero)
  ])
}

function itemSources(item: string, itemImages?: Record<string, string>): string[] {
  return uniqueSources([itemIconSrc(item), itemImages?.[item], itemIconFallbackSrc(item)])
}

function AssetImage({
  sources,
  alt,
  className,
  fallback
}: {
  sources: string[]
  alt: string
  className: string
  fallback: string
}): ReactNode {
  const key = sources.join('|')
  const [failed, setFailed] = useState(0)
  useEffect(() => {
    setFailed(0)
  }, [key])
  const src = sources[Math.min(failed, sources.length - 1)]
  if (!src || failed >= sources.length) {
    return (
      <span className={cn(className, 'ao-img-fallback')} aria-hidden>
        {fallback}
      </span>
    )
  }
  return (
    <img
      className={className}
      src={src}
      alt={alt}
      draggable={false}
      onError={() => setFailed((n) => n + 1)}
    />
  )
}

function ItemTile({
  item,
  color,
  size,
  reason,
  tipTitle,
  itemImages
}: {
  item: string
  color: CounterColor
  size: 'lg' | 'sm'
  reason: string
  tipTitle: string
  itemImages?: Record<string, string>
}): ReactNode {
  return (
    <span className={cn('ao-item-tip', size === 'lg' && 'ao-item-tip-lg')}>
      <span
        className={cn('ao-tile', `ao-tile-${color}`, size === 'lg' ? 'ao-tile-lg' : 'ao-tile-sm')}
        data-item={item}
        data-color={color}
      >
        <AssetImage
          sources={itemSources(item, itemImages)}
          alt=""
          className="ao-tile-img"
          fallback=""
        />
      </span>
      <span className="ao-tip" role="tooltip">
        <strong>{tipTitle}</strong>
        <span>{reason}</span>
      </span>
    </span>
  )
}

function BestCard({
  entry,
  selected,
  data,
  heroImages,
  itemImages
}: {
  entry: TeamCounterEntry
  selected: readonly string[]
  data: CounterItemsData
  heroImages?: Record<string, string>
  itemImages?: Record<string, string>
}): ReactNode {
  return (
    <article className="ao-card" data-item={entry.item} data-applicable={entry.applicable ? 'true' : 'false'}>
      <span className="ao-cover">
        {entry.count}/{selected.length}
      </span>
      <ItemTile
        item={entry.item}
        color={entry.color}
        size="lg"
        reason={entry.reason}
        tipTitle={`${entry.item} — counters ${entry.heroes.join(', ')}`}
        itemImages={itemImages}
      />
      <p className="ao-card-name">{entry.item}</p>
      <div className="ao-minis" aria-hidden>
        {selected.map((hero) => {
          const hit = entry.heroes.includes(hero)
          return (
            <span
              key={hero}
              className={cn('ao-mini', !hit && 'is-off')}
              style={ringStyle(hero, data)}
              title={hit ? `${hero}: countered` : `${hero}: not countered`}
            >
              <AssetImage
                sources={heroSources(hero, heroImages)}
                alt=""
                className="ao-mini-img"
                fallback={initials(hero)}
              />
            </span>
          )
        })}
      </div>
    </article>
  )
}

function EnemyRow({
  hero,
  items,
  data,
  heroImages,
  itemImages
}: {
  hero: string
  items: ByEnemyItem[]
  data: CounterItemsData
  heroImages?: Record<string, string>
  itemImages?: Record<string, string>
}): ReactNode {
  return (
    <div className="ao-hero-row" data-hero={hero}>
      <div className="ao-portrait" style={ringStyle(hero, data)}>
        <AssetImage
          sources={heroSources(hero, heroImages)}
          alt={hero}
          className="ao-portrait-img"
          fallback=""
        />
      </div>
      <span className="ao-hero-name">{hero}</span>
      <div className="ao-hero-items">
        {items.map((entry) => (
          <span
            key={entry.item}
            className={cn(
              'ao-by-item',
              entry.highlighted && 'is-shared',
              entry.applicable && 'is-applicable'
            )}
            data-by-item={entry.item}
            data-highlighted={entry.highlighted ? 'true' : 'false'}
            data-applicable={entry.applicable ? 'true' : 'false'}
          >
            <ItemTile
              item={entry.item}
              color={categoryColorForItem(entry.item, data)}
              size="sm"
              reason={entry.reason}
              tipTitle={`${entry.item} vs ${hero}`}
              itemImages={itemImages}
            />
          </span>
        ))}
        {items.length === 0 && <span className="ao-none">No items in filter</span>}
      </div>
    </div>
  )
}

function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(Number(seconds) || 0))
  const minutes = Math.floor(total / 60)
  return `${minutes}:${String(total % 60).padStart(2, '0')}`
}

/** Live tracker: enemy heroes from the running match and their counter items. */
function LivePanel({
  data,
  enemies,
  phase,
  match,
  heroImages,
  itemImages
}: {
  data: CounterItemsData
  enemies: readonly string[]
  phase?: string
  match?: LiveMatchView | null
  heroImages?: Record<string, string>
  itemImages?: Record<string, string>
}): ReactNode {
  const [liveStage, setLiveStage] = useState<MatchStage | 'all'>('all')
  const livePlayerHero = match?.myHeroName ?? null
  const ranked = useMemo(
    () => rankTeamCounters(enemies, null, data, { stage: liveStage, playerHero: livePlayerHero }),
    [enemies, data, liveStage, livePlayerHero]
  )
  const best = useMemo(() => ranked.slice(0, BEST_ITEMS_COUNT), [ranked])
  const rows = useMemo(
    () => rankByEnemyCounters(enemies, null, data, { stage: liveStage, playerHero: livePlayerHero }),
    [enemies, data, liveStage, livePlayerHero]
  )
  const inMatch = phase === 'inMatch' || Boolean(match)
  const active = inMatch && enemies.length > 0

  let stateLabel = 'Waiting for a match'
  let hint = 'Live tracking is on. Enemy heroes and counter items show here when a match starts.'
  if (phase === 'paused') {
    stateLabel = 'Tracking paused'
    hint = 'Resume live tracking to see the enemy team and its counter items.'
  } else if (phase === 'searching') {
    stateLabel = 'In queue'
    hint = 'Enemy heroes appear here when the draft locks in.'
  } else if (inMatch && !active) {
    stateLabel = 'In match'
    hint = 'Waiting for the enemy heroes. They appear here as soon as the lineup is known.'
  } else if (active) {
    stateLabel = 'Live match'
  }

  return (
    <div
      className="ao-body ao-live"
      data-live-phase={phase ?? 'standby'}
      data-live-enemies={enemies.length}
    >
      <div className="ao-live-head">
        <span className="ao-live-state">
          <span className={cn('ao-live-dot', active && 'is-live')} aria-hidden />
          {stateLabel}
        </span>
        {inMatch && match && (
          <span className="ao-live-meta">
            {match.modeLabel} · {formatClock(match.elapsedS)}
          </span>
        )}
      </div>
      {inMatch && match?.myHeroName ? (
        <p className="ao-live-you">
          You: <strong>{match.myHeroName}</strong>
        </p>
      ) : null}
      {!active ? (
        <p className="ao-live-hint">{hint}</p>
      ) : (
        <>
          <div className="ao-live-lineup" aria-label="Enemy heroes">
            {enemies.map((hero) => (
              <div key={hero} className="ao-live-hero" style={ringStyle(hero, data)} data-live-hero={hero}>
                <div className="ao-portrait">
                  <AssetImage
                    sources={heroSources(hero, heroImages)}
                    alt={hero}
                    className="ao-portrait-img"
                    fallback={initials(hero)}
                  />
                </div>
                <span className="ao-live-hero-name">{hero}</span>
              </div>
            ))}
          </div>

          <div className="ao-stages app-no-drag" role="group" aria-label="Filter live match stage">
            {(['all', ...MATCH_STAGES] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={liveStage === s}
                className={cn('ao-stage-btn', liveStage === s && 'is-active')}
                onClick={() => setLiveStage(s)}
              >
                {s === 'all' ? 'All' : s === 'lane' ? 'Lane' : s === 'mid' ? 'Mid' : 'Late'}
              </button>
            ))}
          </div>

          <section className="ao-section" aria-labelledby="ao-live-best-head">
            <div className="ao-sec-head">
              <h2 id="ao-live-best-head">Best vs this team</h2>
              <span>
                {enemies.length} {enemies.length === 1 ? 'enemy' : 'enemies'}
              </span>
            </div>
            {best.length === 0 ? (
              <p className="ao-empty">No counter items in the data for these heroes.</p>
            ) : (
              <div className="ao-grid">
                {best.map((entry) => (
                  <BestCard
                    key={entry.item}
                    entry={entry}
                    selected={enemies}
                    data={data}
                    heroImages={heroImages}
                    itemImages={itemImages}
                  />
                ))}
              </div>
            )}
          </section>

          <section className="ao-section" aria-labelledby="ao-live-by-head">
            <div className="ao-sec-head">
              <h2 id="ao-live-by-head">By enemy</h2>
              <span>live lineup</span>
            </div>
            <div className="ao-hero-rows">
              {rows.map(({ hero, items }) => (
                <EnemyRow
                  key={hero}
                  hero={hero}
                  items={items}
                  data={data}
                  heroImages={heroImages}
                  itemImages={itemImages}
                />
              ))}
            </div>
          </section>

          <footer className="ao-foot">{counterAttribution(data)}</footer>
        </>
      )}
    </div>
  )
}

function CompassLogo(): ReactNode {
  return (
    <span className="ao-logo" aria-hidden>
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="8.6" opacity="0.4" />
        <path d="m15.6 8.4-2.3 5-4.9 2.2 2.3-5 4.9-2.2Z" fill="currentColor" stroke="none" />
      </svg>
    </span>
  )
}

/** Pure overlay view (no IPC or context), exported so it can be rendered in tests. */
export function CounterOverlay({
  data,
  heroes,
  heroImages,
  itemImages,
  onChangeHeroes,
  livePhase,
  liveEnemies,
  liveMatch,
  initialTab = 'counters',
  textScale = 1,
  scoreboard = null,
  sidebarCollapsed = false,
  onToggleSidebar
}: CounterOverlayProps): ReactNode {
  // Manual picks for the Counters tab; live enemies are tracked separately.
  const selected = useMemo(() => normalizeEnemySelection(heroes, data), [heroes, data])

  // Enemy slots: the scoreboard result (with "?" markers) when there is one,
  // otherwise the plain manual picks.
  type SlotView = { key: string; name: string | null; uncertain: boolean; title: string }
  const slotViews = useMemo((): SlotView[] => {
    const detected = scoreboard?.heroes ?? []
    if (detected.length === 0) {
      return selected.map((name) => ({ key: name, name, uncertain: false, title: name }))
    }
    return detected.map((slot) => {
      const confidence = `${Math.round(slot.confidence * 100)}%`
      const items = slot.items
        .filter((it) => it.name)
        .map((it) => `${it.name}${it.status === 'uncertain' ? '?' : ''}`)
      const title = slot.name
        ? `${slot.name} — ${slot.status === 'match' ? `match ${confidence}` : `not sure (${confidence}), previous value kept`}${items.length ? ` · items: ${items.join(', ')}` : ''}`
        : `Not sure (${confidence}). Pick the hero.`
      return { key: `sb-${slot.slot}`, name: slot.name, uncertain: slot.status === 'uncertain', title }
    })
  }, [scoreboard, selected])

  // Enemy heroes from the running match, mapped to counter-sheet names.
  const liveSelected = useMemo(() => {
    const names =
      liveEnemies && liveEnemies.length > 0
        ? liveEnemies
        : liveCounterEnemies(liveMatch?.enemies)
    return normalizeEnemySelection(names, data)
  }, [liveEnemies, liveMatch, data])

  // Enemy icons shown in the collapsed rail: live enemies first, then the picks.
  const railHeroes = useMemo(
    () => (liveSelected.length > 0 ? liveSelected : selected),
    [liveSelected, selected]
  )

  const categories = useMemo(() => Object.keys(data.categories), [data])

  const [tab, setTab] = useState<OverlayTab>(() =>
    liveEnemies && liveEnemies.length > 0 ? 'live' : initialTab
  )
  const tabTouched = useRef(false)
  const prevLiveKey = useRef('')
  const [collapsed, setCollapsed] = useState(false)
  const [drawerMounted, setDrawerMounted] = useState(!sidebarCollapsed)
  const [adding, setAdding] = useState(false)
  const [query, setQuery] = useState('')
  const [filterOpen, setFilterOpen] = useState(false)
  const [activeCategories, setActiveCategories] = useState<string[]>([])
  const [stage, setStage] = useState<MatchStage | 'all'>('all')
  const [undo, setUndo] = useState<string[] | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const undoTimer = useRef<number | null>(null)

  const clearUndoTimer = (): void => {
    if (undoTimer.current !== null) {
      window.clearTimeout(undoTimer.current)
      undoTimer.current = null
    }
  }

  useEffect(() => clearUndoTimer, [])

  // Keep the drawer mounted for the 200 ms slide-out, then unmount it so the
  // collapsed window is only as tall as the left rail.
  useEffect(() => {
    if (!sidebarCollapsed) {
      setDrawerMounted(true)
      return
    }
    const t = window.setTimeout(() => setDrawerMounted(false), 200)
    return () => window.clearTimeout(t)
  }, [sidebarCollapsed])

  // Open the live tracker by itself when a match with enemy heroes starts,
  // unless the user already chose a tab for this match.
  useEffect(() => {
    const key = liveSelected.join('|')
    const prev = prevLiveKey.current
    prevLiveKey.current = key
    if (!key) {
      tabTouched.current = false
      return
    }
    if (!prev && !tabTouched.current) setTab('live')
  }, [liveSelected])

  useEffect(() => {
    if (adding) inputRef.current?.focus()
  }, [adding, selected.length])

  useEffect(() => {
    if (adding && selected.length >= MAX_ENEMY_PICKS) {
      setAdding(false)
      setQuery('')
    }
  }, [adding, selected.length])

  // Drop active filter names that no longer exist in an edited data file.
  useEffect(() => {
    setActiveCategories((prev) => prev.filter((name) => categories.includes(name)))
  }, [categories])

  const commit = (next: readonly string[]): void => {
    const normalized = normalizeEnemySelection(next, data)
    onChangeHeroes?.(normalized)
  }

  const dropUndo = (): void => {
    clearUndoTimer()
    setUndo(null)
  }

  const addHero = (hero: string): void => {
    if (selected.length >= MAX_ENEMY_PICKS || selected.includes(hero)) return
    const next = [...selected, hero]
    dropUndo()
    commit(next)
    setQuery('')
    if (next.length >= MAX_ENEMY_PICKS) setAdding(false)
  }

  const removeHero = (hero: string): void => {
    dropUndo()
    commit(selected.filter((name) => name !== hero))
    setQuery('')
  }

  const clearAll = (): void => {
    if (selected.length === 0) return
    const previous = [...selected]
    setAdding(false)
    setQuery('')
    setFilterOpen(false)
    dropUndo()
    commit([])
    setUndo(previous)
    undoTimer.current = window.setTimeout(() => {
      undoTimer.current = null
      setUndo(null)
    }, UNDO_MS)
  }

  const undoClear = (): void => {
    if (!undo) return
    const previous = undo
    dropUndo()
    commit(previous)
  }

  const openSearch = (): void => {
    if (selected.length >= MAX_ENEMY_PICKS) return
    tabTouched.current = true
    setTab('counters')
    setCollapsed(false)
    setFilterOpen(false)
    setAdding(true)
  }

  const toggleCategory = (category: string): void => {
    setActiveCategories((prev) =>
      prev.includes(category) ? prev.filter((name) => name !== category) : [...prev, category]
    )
  }

  const matches = useMemo(() => {
    if (!adding) return []
    return searchCounterHeroes(query, data).filter((hero) => !selected.includes(hero))
  }, [adding, query, data, selected])

  const ranked = useMemo(
    () => rankTeamCounters(selected, activeCategories, data, { stage }),
    [selected, activeCategories, data, stage]
  )
  const best = useMemo(() => ranked.slice(0, BEST_ITEMS_COUNT), [ranked])

  const rowItems = useMemo(
    () => rankByEnemyCounters(selected, activeCategories, data, { stage }),
    [selected, activeCategories, data, stage]
  )

  const onSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      setAdding(false)
      setQuery('')
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      const pick = matches[0]
      if (pick) addHero(pick)
    }
  }

  const panelStyle = {
    ['--ao-text' as string]: textScale,
    backgroundImage: "linear-gradient(180deg, rgba(8, 14, 18, 0.2) 0%, rgba(9, 15, 20, 0.42) 42%, rgba(11, 15, 22, 0.85) 68%, #0b0f16 88%), url('assets/overlay-bg.png')",
    backgroundSize: 'cover, cover',
    backgroundPosition: 'center top, center top',
    backgroundRepeat: 'no-repeat, no-repeat'
  }

  return (
    <div
      className={cn('counter-overlay ao-panel', sidebarCollapsed && !drawerMounted && 'is-rail')}
      style={panelStyle}
      data-tab={tab}
      data-collapsed={collapsed ? 'true' : 'false'}
      data-sidebar={sidebarCollapsed ? 'collapsed' : 'expanded'}
      data-heroes={selected.length}
    >
      {/* Left slide bar: arrow + enemy hero icons. It stays visible in both states. */}
      <aside className="ao-rail app-no-drag" aria-label="Enemy sidebar">
        <button
          type="button"
          className="ao-collapse ao-rail-toggle"
          aria-label={sidebarCollapsed ? 'Expand overlay sidebar' : 'Collapse overlay sidebar'}
          aria-expanded={!sidebarCollapsed}
          title={sidebarCollapsed ? 'Expand overlay sidebar' : 'Collapse overlay sidebar'}
          onClick={onToggleSidebar}
        >
          {sidebarCollapsed ? <ChevronRight size={22} aria-hidden /> : <ChevronLeft size={22} aria-hidden />}
        </button>
        <div className="ao-rail-heroes" aria-label="Enemy heroes">
          {railHeroes.map((hero) => (
            <div
              key={hero}
              className="ao-portrait ao-rail-portrait"
              style={ringStyle(hero, data)}
              title={hero}
              data-hero={hero}
            >
              <AssetImage
                sources={heroSources(hero, heroImages)}
                alt={hero}
                className="ao-portrait-img"
                fallback={initials(hero)}
              />
            </div>
          ))}
        </div>
      </aside>

      {drawerMounted && (
        <div className={cn('ao-drawer', sidebarCollapsed && 'is-closing')}>
      <header className="ao-head app-drag">
        <div className="ao-brand">
          <CompassLogo />
          <span className="ao-name">
            <span className="ao-bracket">[</span>atlas<span className="ao-bracket">]</span>
          </span>
        </div>
        <div className="ao-tabs app-no-drag" role="tablist" aria-label="Overlay views">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'counters'}
            className={cn('ao-tab', tab === 'counters' && 'is-active')}
            onClick={() => {
              tabTouched.current = true
              setTab('counters')
            }}
          >
            Counters
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'live'}
            className={cn('ao-tab', tab === 'live' && 'is-active')}
            onClick={() => {
              tabTouched.current = true
              setTab('live')
              setAdding(false)
              setFilterOpen(false)
            }}
          >
            Live
            {liveSelected.length > 0 && <span className="ao-tab-dot" aria-hidden />}
          </button>
        </div>
        <button
          type="button"
          className="ao-collapse app-no-drag"
          aria-label={collapsed ? 'Expand overlay' : 'Collapse overlay'}
          aria-expanded={!collapsed}
          onClick={() => {
            setCollapsed((v) => !v)
            setAdding(false)
            setFilterOpen(false)
          }}
        >
          {collapsed ? <ChevronDown size={22} aria-hidden /> : <ChevronUp size={22} aria-hidden />}
        </button>
      </header>

      {!collapsed && tab === 'live' && (
        <LivePanel
          data={data}
          enemies={liveSelected}
          phase={livePhase}
          match={liveMatch}
          heroImages={heroImages}
          itemImages={itemImages}
        />
      )}

      {!collapsed && tab === 'counters' && (
        <div className="ao-body">
          <div className="ao-enemy-row">
            <div className="ao-slots app-no-drag">
              {slotViews.map((slot) => {
                const hero = slot.name
                return hero ? (
                  <div
                    key={slot.key}
                    className={cn('ao-slot ao-slot-filled', slot.uncertain && 'is-uncertain')}
                    style={ringStyle(hero, data)}
                    data-slot={hero}
                    data-uncertain={slot.uncertain ? 'true' : 'false'}
                    title={slot.title}
                  >
                    <AssetImage
                      sources={heroSources(hero, heroImages)}
                      alt={hero}
                      className="ao-slot-img"
                      fallback={initials(hero)}
                    />
                    {slot.uncertain && (
                      <span className="ao-slot-q ao-slot-q-badge" aria-label="Match not sure">
                        ?
                      </span>
                    )}
                    <button
                      type="button"
                      className="ao-slot-x"
                      aria-label={`Remove ${hero}`}
                      title={`Remove ${hero}`}
                      onClick={() => removeHero(hero)}
                    >
                      <X size={12} strokeWidth={3} aria-hidden />
                    </button>
                  </div>
                ) : (
                  <button
                    key={slot.key}
                    type="button"
                    className="ao-slot ao-slot-empty ao-slot-uncertain"
                    title={slot.title}
                    aria-label="Enemy hero not detected. Add it."
                    onClick={openSearch}
                  >
                    <span className="ao-slot-q" aria-hidden>
                      ?
                    </span>
                  </button>
                )
              })}
              {Array.from({ length: MAX_ENEMY_PICKS - slotViews.length }, (_, index) => (
                <button
                  key={`empty-${index}`}
                  type="button"
                  className={cn('ao-slot ao-slot-empty', adding && index === 0 && 'is-target')}
                  aria-label="Add enemy hero"
                  title="Add enemy hero"
                  onClick={openSearch}
                >
                  <Plus size={22} aria-hidden />
                </button>
              ))}
            </div>

            <div className="ao-row-actions app-no-drag">
              <button
                type="button"
                className={cn(
                  'ao-icon-btn',
                  filterOpen && 'is-open',
                  activeCategories.length > 0 && 'is-active'
                )}
                aria-label="Filter item categories"
                aria-pressed={filterOpen}
                title="Filter item categories"
                onClick={() => setFilterOpen((v) => !v)}
              >
                <Filter size={19} aria-hidden />
                {activeCategories.length > 0 && (
                  <span className="ao-count">{activeCategories.length}</span>
                )}
              </button>
              <button
                type="button"
                className="ao-icon-btn"
                aria-label="Clear all enemy heroes"
                title="Clear all enemy heroes"
                disabled={selected.length === 0}
                onClick={clearAll}
              >
                <Trash2 size={19} aria-hidden />
              </button>
            </div>

            {adding && (
              <div className="ao-search app-no-drag">
                <div className="ao-search-box">
                  <Search size={16} aria-hidden className="ao-search-icon" />
                  <input
                    ref={inputRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={onSearchKeyDown}
                    placeholder="Search hero…"
                    aria-label="Search hero"
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <kbd>Esc</kbd>
                </div>
                <div className="ao-suggest" role="listbox" aria-label="Heroes">
                  {matches.map((hero) => (
                    <button
                      key={hero}
                      type="button"
                      role="option"
                      aria-selected={false}
                      className="ao-suggest-row"
                      onClick={() => addHero(hero)}
                    >
                      <span className="ao-suggest-portrait" style={ringStyle(hero, data)}>
                        <AssetImage
                          sources={heroSources(hero, heroImages)}
                          alt=""
                          className="ao-mini-img"
                          fallback={initials(hero)}
                        />
                      </span>
                      <span>{hero}</span>
                    </button>
                  ))}
                  {matches.length === 0 && (
                    <p className="ao-suggest-empty">No hero matches “{query.trim()}”.</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {filterOpen && (
            <>
              <button
                type="button"
                className="ao-backdrop"
                aria-label="Close filter"
                tabIndex={-1}
                onClick={() => setFilterOpen(false)}
              />
              <div className="ao-filter app-no-drag" role="dialog" aria-label="Filter item categories">
                <div className="ao-filter-head">
                  <span>Item categories</span>
                  <button
                    type="button"
                    className="ao-filter-all"
                    onClick={() => setActiveCategories([])}
                    disabled={activeCategories.length === 0}
                  >
                    Show all
                  </button>
                </div>
                <p className="ao-filter-hint">
                  {activeCategories.length === 0
                    ? 'All categories shown.'
                    : `Showing ${activeCategories.length} selected ${activeCategories.length === 1 ? 'category' : 'categories'}.`}
                </p>
                <div className="ao-filter-list">
                  {categories.map((category) => {
                    const on = activeCategories.includes(category)
                    return (
                      <button
                        key={category}
                        type="button"
                        className={cn('ao-filter-row', on && 'is-on')}
                        role="checkbox"
                        aria-checked={on}
                        onClick={() => toggleCategory(category)}
                      >
                        <span className="ao-check" aria-hidden />
                        <span>{category}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </>
          )}

          <div className="ao-stages app-no-drag" role="group" aria-label="Filter match stage">
            {(['all', ...MATCH_STAGES] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={stage === s}
                className={cn('ao-stage-btn', stage === s && 'is-active')}
                onClick={() => setStage(s)}
              >
                {s === 'all' ? 'All' : s === 'lane' ? 'Lane' : s === 'mid' ? 'Mid' : 'Late'}
              </button>
            ))}
          </div>

          <section className="ao-section" aria-labelledby="ao-best-head">
            <div className="ao-sec-head">
              <h2 id="ao-best-head">Best vs this team</h2>
              <span>
                {selected.length} {selected.length === 1 ? 'enemy' : 'enemies'}
              </span>
            </div>
            {selected.length === 0 ? (
              <p className="ao-empty">Pick enemy heroes to see the best counter items.</p>
            ) : best.length === 0 ? (
              <p className="ao-empty">No items match the selected categories.</p>
            ) : (
              <div className="ao-grid">
                {best.map((entry) => (
                  <BestCard
                    key={entry.item}
                    entry={entry}
                    selected={selected}
                    data={data}
                    heroImages={heroImages}
                    itemImages={itemImages}
                  />
                ))}
              </div>
            )}
          </section>

          <section className="ao-section" aria-labelledby="ao-by-head">
            <div className="ao-sec-head">
              <h2 id="ao-by-head">By enemy</h2>
              <span>coverage first</span>
            </div>
            {selected.length === 0 ? (
              <p className="ao-empty">Each enemy gets a row with up to five counter items.</p>
            ) : (
              <div className="ao-hero-rows">
                {rowItems.map(({ hero, items }) => (
                  <EnemyRow
                    key={hero}
                    hero={hero}
                    items={items}
                    data={data}
                    heroImages={heroImages}
                    itemImages={itemImages}
                  />
                ))}
              </div>
            )}
          </section>

          <footer className="ao-foot">{counterAttribution(data)}</footer>
        </div>
      )}

      {undo && (
        <div className="ao-undo app-no-drag" role="status">
          <span>Cleared {undo.length} {undo.length === 1 ? 'hero' : 'heroes'}</span>
          <button type="button" className="ao-undo-btn" onClick={undoClear}>
            Undo
          </button>
        </div>
      )}
        </div>
      )}
    </div>
  )
}
