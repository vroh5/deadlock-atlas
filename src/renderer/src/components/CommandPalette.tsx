import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowRight,
  Compass,
  CornerDownLeft,
  Eye,
  LayoutDashboard,
  Lock,
  Moon,
  Newspaper,
  Package,
  Pause,
  Play,
  RefreshCw,
  Search,
  Settings2,
  Sun,
  Swords,
  UserRoundSearch
} from 'lucide-react'
import type { HeroInfo, PlayerSearchHit } from '@shared/types'
import { parseSteamInput } from '@shared/steam'
import { invoke } from '@/lib/bridge'
import { getHeroesCached, searchPlayers } from '@/lib/data'
import { navigate } from '@/lib/router'
import { useAtlas } from '@/state/AtlasContext'
import { useDebounced } from '@/lib/hooks'
import { cn, EASE_OUT, errorMessage } from '@/lib/utils'
import { HeroAvatar } from './ui/HeroImage'
import { Kbd } from './ui/Badge'
import { useToast } from './ui/Toast'

interface PaletteItem {
  id: string
  group: string
  label: string
  hint?: string
  icon: ReactNode
  run: () => void | Promise<void>
}

const PAGE_ITEMS: Array<{ label: string; hint: string; to: string; icon: ReactNode }> = [
  { label: 'Home', hint: 'Meta dashboard', to: '/', icon: <LayoutDashboard className="size-4" /> },
  { label: 'Heroes', hint: 'Tier list & hero detail', to: '/heroes', icon: <Swords className="size-4" /> },
  { label: 'Items', hint: 'Item win & pick rates', to: '/items', icon: <Package className="size-4" /> },
  { label: 'Patches', hint: 'Patch notes & impact', to: '/patches', icon: <Newspaper className="size-4" /> },
  { label: 'Players', hint: 'Steam search & profiles', to: '/find', icon: <UserRoundSearch className="size-4" /> },
  { label: 'Settings', hint: 'Overlay, hotkeys, theme', to: '/settings', icon: <Settings2 className="size-4" /> }
]

export function CommandPalette(): ReactNode {
  const { settings, live, updateSettings, refreshLive } = useAtlas()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [heroes, setHeroes] = useState<HeroInfo[]>([])
  const [hits, setHits] = useState<PlayerSearchHit[]>([])
  const [searching, setSearching] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const debouncedQuery = useDebounced(query, 200)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const typing =
        !!target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable === true)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((o) => !o)
      } else if (e.key === '/' && !typing && !open && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        setOpen(true)
      }
    }
    const onOpen = () => setOpen(true)
    window.addEventListener('keydown', onKey)
    window.addEventListener('atlas:open-palette', onOpen)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('atlas:open-palette', onOpen)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    setQuery('')
    setActive(0)
    const t = setTimeout(() => inputRef.current?.focus(), 30)
    getHeroesCached()
      .then(setHeroes)
      .catch(() => setHeroes([]))
    return () => clearTimeout(t)
  }, [open])

  useEffect(() => {
    const q = debouncedQuery.trim()
    if (!open || q.length < 2) {
      setHits([])
      setSearching(false)
      return
    }
    let cancelled = false
    setSearching(true)
    searchPlayers(q)
      .then((res) => {
        if (cancelled) return
        setHits(res.slice(0, 4))
      })
      .catch(() => {
        if (!cancelled) setHits([])
      })
      .finally(() => {
        if (!cancelled) setSearching(false)
      })
    return () => {
      cancelled = true
    }
  }, [debouncedQuery, open])

  const close = (): void => setOpen(false)

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase()
    const list: PaletteItem[] = []

    for (const p of PAGE_ITEMS) {
      if (!q || p.label.toLowerCase().includes(q) || p.hint.toLowerCase().includes(q)) {
        list.push({
          id: `page:${p.to}`,
          group: 'Pages',
          label: p.label,
          hint: p.hint,
          icon: p.icon,
          run: () => navigate(p.to)
        })
      }
    }

    if (q) {
      for (const h of heroes.filter((h) => h.name.toLowerCase().includes(q) || h.role.toLowerCase().includes(q)).slice(0, 5)) {
        list.push({
          id: `hero:${h.id}`,
          group: 'Heroes',
          label: h.name,
          hint: h.role ? `${h.role}: view counters, builds and items` : 'View hero',
          icon: <HeroAvatar src={h.image} name={h.name} hue={h.hue} size="sm" />,
          run: () => navigate(`/heroes/${h.id}`)
        })
      }
    }

    const parsed = q ? parseSteamInput(query.trim()) : null
    if (parsed && (parsed.kind === 'accountId' || parsed.kind === 'steam64' || parsed.kind === 'profileUrl')) {
      const accountId = parsed.accountId
      list.push({
        id: `steam:${accountId}`,
        group: 'Steam',
        label: `Open profile ${accountId}`,
        hint: 'Look up this Steam account',
        icon: <Compass className="size-4" />,
        run: () => navigate(`/players/${accountId}`)
      })
    }

    for (const hit of hits) {
      list.push({
        id: `player:${hit.accountId}`,
        group: 'Players',
        label: hit.name,
        hint: hit.matches30d !== null ? `${hit.matches30d} matches in the last 30 days` : 'Steam player',
        icon: <img src={hit.avatar} alt="" className="size-7 rounded-full object-cover" draggable={false} />,
        run: () => navigate(`/players/${hit.accountId}`)
      })
    }

    const actions: PaletteItem[] = [
      {
        id: 'action:toggle-overlay',
        group: 'Actions',
        label: live.demo ? 'Close demo overlay' : 'Toggle overlay',
        hint: 'Show or hide the in-game HUD',
        icon: <Eye className="size-4" />,
        run: async () => {
          await invoke('overlay:toggle')
        }
      },
      {
        id: 'action:test-overlay',
        group: 'Actions',
        label: 'Preview overlay with demo match',
        hint: 'Launch a mock live HUD',
        icon: <Play className="size-4" />,
        run: async () => {
          await invoke('overlay:test')
          toast.info('Demo overlay launched', 'It closes itself after 90 seconds or via the toggle hotkey.')
        }
      },
      {
        id: 'action:lock',
        group: 'Actions',
        label: settings.overlay.locked ? 'Unlock overlay position' : 'Lock overlay (click-through)',
        hint: settings.overlay.locked ? 'Lets you drag the overlay' : 'Clicks pass through to the game',
        icon: <Lock className="size-4" />,
        run: async () => {
          await invoke('overlay:setLocked', !settings.overlay.locked)
        }
      },
      {
        id: 'action:pause',
        group: 'Actions',
        label: settings.paused ? 'Resume live tracking' : 'Pause live tracking',
        hint: settings.paused ? 'Poll the live feed again' : 'Stop polling for active matches',
        icon: settings.paused ? <Play className="size-4" /> : <Pause className="size-4" />,
        run: async () => {
          await updateSettings({ paused: !settings.paused })
        }
      },
      {
        id: 'action:refresh',
        group: 'Actions',
        label: 'Refresh live status now',
        hint: 'Poll the active match feed',
        icon: <RefreshCw className="size-4" />,
        run: async () => {
          await refreshLive()
          toast.info('Live status refreshed')
        }
      },
      {
        id: 'action:theme',
        group: 'Actions',
        label: settings.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
        hint: 'Appearance',
        icon: settings.theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />,
        run: async () => {
          await updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
        }
      }
    ]
    for (const a of actions) {
      if (!q || a.label.toLowerCase().includes(q) || (a.hint ?? '').toLowerCase().includes(q)) {
        list.push(a)
      }
    }
    if (!q) {
      // Without a query, keep the palette focused: pages first, then key actions.
      return list.filter((i) => i.group === 'Pages' || ['action:toggle-overlay', 'action:test-overlay', 'action:theme'].includes(i.id))
    }
    return list
  }, [query, heroes, hits, settings.overlay.locked, settings.paused, settings.theme, live.demo, updateSettings, refreshLive, toast])

  useEffect(() => {
    setActive((a) => Math.min(Math.max(0, a), Math.max(0, items.length - 1)))
  }, [items.length])

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const runItem = (item: PaletteItem | undefined): void => {
    if (!item) return
    close()
    window.setTimeout(() => {
      try {
        Promise.resolve(item.run()).catch((err) => {
          toast.error('Action failed', errorMessage(err))
        })
      } catch (err) {
        toast.error('Action failed', errorMessage(err))
      }
    }, 20)
  }

  const onInputKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => (items.length ? (a + 1) % items.length : 0))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => (items.length ? (a - 1 + items.length) % items.length : 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      runItem(items[active])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      close()
    }
  }

  let lastGroup = ''

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[100] flex items-start justify-center bg-background/80 px-4 pt-[13vh]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) close()
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: -14, scale: 0.975 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.98 }}
            transition={{ duration: 0.24, ease: EASE_OUT }}
            className="w-full max-w-[600px] overflow-hidden rounded-2xl border border-foreground/15 bg-card"
            role="dialog"
            aria-label="Command palette"
          >
            <div className="flex items-center gap-3 border-b border-foreground/[0.07] px-4">
              <Search className="size-[18px] shrink-0 text-primary" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setActive(0)
                }}
                onKeyDown={onInputKeyDown}
                placeholder="Search pages, heroes, or a Steam name / ID…"
                className="h-14 flex-1 bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground/70"
                spellCheck={false}
              />
              {searching && <span className="size-4 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />}
              <Kbd>Esc</Kbd>
            </div>

            <div ref={listRef} className="scroll-slim max-h-[52vh] overflow-y-auto p-2">
              {items.length === 0 ? (
                <div className="flex flex-col items-center gap-1.5 px-6 py-10 text-center">
                  <Compass className="size-6 text-muted-foreground/60" />
                  <p className="text-sm font-medium text-foreground">No results for “{query.trim()}”</p>
                  <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
                    Try a hero name, or paste a SteamID64, Steam profile link, or a player&apos;s name.
                  </p>
                </div>
              ) : (
                items.map((item, index) => {
                  const showGroup = item.group !== lastGroup
                  lastGroup = item.group
                  return (
                    <div key={item.id}>
                      {showGroup && (
                        <p className="px-2.5 pt-2.5 pb-1.5 text-label">{item.group}</p>
                      )}
                      <button
                        data-index={index}
                        onMouseEnter={() => setActive(index)}
                        onClick={() => runItem(item)}
                        className={cn(
                          'flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors',
                          index === active ? 'bg-primary/[0.11]' : 'hover:bg-foreground/[0.045]'
                        )}
                      >
                        <span
                          className={cn(
                            'flex size-8 shrink-0 items-center justify-center rounded-lg border border-foreground/[0.08] bg-foreground/[0.04]',
                            index === active ? 'text-primary' : 'text-muted-foreground'
                          )}
                        >
                          {item.icon}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium text-foreground">{item.label}</span>
                          {item.hint && <span className="block truncate text-[11.5px] text-muted-foreground">{item.hint}</span>}
                        </span>
                        {index === active && <ArrowRight className="size-3.5 shrink-0 text-primary" aria-hidden />}
                      </button>
                    </div>
                  )
                })
              )}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-foreground/[0.07] px-4 py-2.5 text-[10.5px] text-muted-foreground">
              <span className="flex items-center gap-3">
                <span className="flex items-center gap-1">
                  <Kbd>↑</Kbd>
                  <Kbd>↓</Kbd> navigate
                </span>
                <span className="flex items-center gap-1">
                  <Kbd>
                    <CornerDownLeft className="size-2.5" />
                  </Kbd>{' '}
                  open
                </span>
              </span>
              <span className="text-[11px]">Deadlock Atlas</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
