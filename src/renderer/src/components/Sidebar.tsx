import { useState, type ReactNode } from 'react'
import { LayoutGroup, motion, useReducedMotion } from 'motion/react'
import {
  Activity,
  ChevronRight,
  Compass,
  Eye,
  EyeOff,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Search,
  Settings2,
  Shield,
  Swords,
  TriangleAlert,
  UserRoundSearch,
  type LucideIcon
} from 'lucide-react'
import type { OverlayConfig } from '@shared/types'
import { initials } from '@shared/format'
import { invoke } from '@/lib/bridge'
import { navigate, useRoute, type RouteName } from '@/lib/router'
import { useAtlas } from '@/state/AtlasContext'
import { liveSummary } from '@/lib/status'
import { cn } from '@/lib/utils'
import { Kbd } from './ui/Badge'
import { LogoWordmark } from './Logo'
import { useToast } from './ui/Toast'

const NAV_LINKS: Array<{ id: string; label: string; icon: LucideIcon; to: string; match: RouteName[] }> = [
  { id: 'home', label: 'Home', icon: LayoutDashboard, to: '/', match: ['home'] },
  { id: 'counters', label: 'Counters', icon: Shield, to: '/counters', match: ['counters'] },
  { id: 'intel', label: 'Game Intel', icon: Swords, to: '/heroes', match: ['heroes', 'hero', 'items', 'item'] },
  { id: 'players', label: 'Players', icon: UserRoundSearch, to: '/find', match: ['find', 'player'] },
  { id: 'settings', label: 'Settings', icon: Settings2, to: '/settings', match: ['settings'] }
]

const SIDEBAR_COLLAPSED_KEY = 'atlas.sidebar.collapsed.v1'

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

export function Sidebar(): ReactNode {
  const { live, settings, overlayConfig } = useAtlas()
  const route = useRoute()
  const reduced = useReducedMotion()
  const toast = useToast()
  const summary = liveSummary(live)
  const [collapsed, setCollapsed] = useState<boolean>(readCollapsed)

  const toggleCollapsed = (): void => {
    setCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0')
      } catch {
        /* ignore storage errors */
      }
      return next
    })
  }

  const visible = Boolean(overlayConfig?.forceShown) || live.phase === 'inMatch' || live.demo

  const toneDot =
    summary.tone === 'primary'
      ? 'bg-primary'
      : summary.tone === 'gold'
        ? 'bg-accent'
        : summary.tone === 'info'
          ? 'bg-info'
          : 'bg-muted-foreground/60'

  const toneChip =
    summary.tone === 'primary'
      ? 'border-primary/30 bg-primary/12 text-primary'
      : summary.tone === 'gold'
        ? 'border-accent/30 bg-accent/12 text-accent'
        : summary.tone === 'info'
          ? 'border-info/30 bg-info/12 text-info'
          : 'border-foreground/10 bg-foreground/[0.05] text-muted-foreground'

  const togglePalette = (): void => {
    window.dispatchEvent(new CustomEvent('atlas:open-palette'))
  }

  const quickToggleOverlay = async (): Promise<void> => {
    try {
      const cfg = await invoke<OverlayConfig>('overlay:toggle')
      if (cfg.demo) {
        toast.info('Demo overlay closed')
      } else {
        toast.info(cfg.forceShown || live.phase === 'inMatch' ? 'Overlay shown' : 'Overlay hidden')
      }
    } catch {
      /* ignore */
    }
  }

  const testOverlay = async (): Promise<void> => {
    try {
      await invoke('overlay:test')
      toast.info('Demo overlay launched', 'Real matches replace it automatically.')
    } catch (err) {
      toast.error('Could not launch demo overlay', err instanceof Error ? err.message : undefined)
    }
  }

  const layoutTransition = reduced ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' as const }

  return (
    <aside
      aria-label="Sidebar"
      data-collapsed={collapsed ? 'true' : 'false'}
      className={cn(
        'relative hidden h-full shrink-0 flex-col overflow-hidden border-r border-foreground/[0.07] bg-background-soft/70 backdrop-blur-xl transition-[width] duration-200 ease-out lg:flex',
        collapsed ? 'w-[64px]' : 'w-[232px]'
      )}
    >
      {/* Fixed width inner column: text does not wrap while the width animates. */}
      <div className="flex h-full w-[232px] shrink-0 flex-col">
        <div
          className={cn(
            'flex items-center',
            collapsed ? 'w-16 flex-col gap-2 pt-4 pb-3' : 'justify-between px-4 pt-4 pb-3'
          )}
        >
          <LogoWordmark compact={collapsed} />
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="press grid size-8 shrink-0 place-items-center rounded-lg border border-foreground/[0.08] bg-foreground/[0.03] text-muted-foreground hover:border-foreground/20 hover:bg-foreground/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none"
          >
            {collapsed ? <PanelLeftOpen className="size-4" aria-hidden /> : <PanelLeftClose className="size-4" aria-hidden />}
          </button>
        </div>

        <div className={cn(collapsed ? 'pb-2' : 'px-2.5 pb-2')}>
          {collapsed ? (
            <button
              type="button"
              onClick={togglePalette}
              aria-label="Quick search"
              title="Quick search (Ctrl K)"
              className="press ml-3 grid size-10 place-items-center rounded-xl border border-foreground/[0.08] bg-foreground/[0.03] text-muted-foreground hover:border-foreground/20 hover:bg-foreground/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none"
            >
              <Search className="size-4 shrink-0" />
            </button>
          ) : (
            <button
              type="button"
              onClick={togglePalette}
              className="group press flex h-10 w-full items-center gap-2.5 rounded-xl border border-foreground/[0.08] bg-foreground/[0.03] px-2 text-[13px] font-medium text-muted-foreground hover:border-foreground/20 hover:bg-foreground/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none"
            >
              <Search className="size-3.5 shrink-0" />
              Quick search
              <Kbd className="ml-auto">Ctrl K</Kbd>
            </button>
          )}
        </div>

        <div className={cn('scroll-slim relative flex-1 overflow-x-hidden overflow-y-auto pb-3', collapsed ? 'px-0' : 'px-2.5')}>
          {!collapsed && <p className="px-2 pt-1 pb-2 text-label">Navigate</p>}
          <nav aria-label="Primary" className="pb-3">
            <LayoutGroup id="sidebar-nav">
              <div className="space-y-0.5">
                {NAV_LINKS.map((link) => {
                  const active = link.match.includes(route.name)
                  const Icon = link.icon
                  return (
                    <button
                      key={link.id}
                      type="button"
                      onClick={() => navigate(link.to)}
                      aria-current={active ? 'page' : undefined}
                      aria-label={collapsed ? link.label : undefined}
                      title={collapsed ? link.label : undefined}
                      className={cn(
                        'group press relative flex items-center text-left text-[13px] font-medium focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none',
                        collapsed
                          ? 'ml-3 h-10 w-10 justify-center rounded-lg px-0'
                          : 'h-9 w-full gap-2.5 rounded-lg px-2',
                        active ? 'text-foreground' : 'text-muted-foreground hover:bg-foreground/[0.045] hover:text-foreground'
                      )}
                    >
                      {active && (
                        <motion.span
                          layoutId="sidebar-nav-active"
                          aria-hidden
                          transition={layoutTransition}
                          className="pointer-events-none absolute inset-0 rounded-lg border border-primary/25 bg-primary/[0.09]"
                        />
                      )}
                      <Icon
                        className={cn(
                          'relative size-4 shrink-0 transition-colors duration-150',
                          active ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground'
                        )}
                        strokeWidth={active ? 2.1 : 1.8}
                        aria-hidden
                      />
                      {!collapsed && (
                        <>
                          <span className="relative">{link.label}</span>
                          <ChevronRight
                            aria-hidden
                            className={cn(
                              'relative ml-auto size-3.5 transition-opacity duration-150',
                              active ? 'opacity-60' : 'opacity-0 group-hover:opacity-50'
                            )}
                          />
                        </>
                      )}
                    </button>
                  )
                })}
              </div>
            </LayoutGroup>
          </nav>

          <div className={cn('mb-3 h-px bg-foreground/[0.07]', collapsed ? 'ml-3 w-10' : 'mx-1')} />

          {!collapsed && <p className="px-2 pb-2 text-label">Live tracker</p>}
          {collapsed ? (
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => void quickToggleOverlay()}
                aria-label={visible ? 'Hide overlay' : 'Show overlay'}
                title={`${summary.label} · ${visible ? 'Hide overlay' : 'Show overlay'}`}
                className={cn(
                  'press relative ml-3 grid size-10 place-items-center rounded-xl border focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none',
                  toneChip
                )}
              >
                <Activity className="size-4" aria-hidden />
                <span className={cn('absolute top-1.5 right-1.5 size-2 rounded-full', toneDot)} aria-hidden />
              </button>
              {!live.demo && (
                <button
                  type="button"
                  onClick={() => void testOverlay()}
                  aria-label="Preview the overlay with a mock match"
                  title="Preview the overlay with a mock match"
                  className="press ml-3 grid size-10 place-items-center rounded-xl border border-primary/25 bg-primary/10 text-primary hover:border-primary/40 hover:bg-primary/20 focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none"
                >
                  <Play className="size-4" aria-hidden />
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-foreground/[0.08] bg-card p-3">
                <div className="flex items-center gap-2">
                  <span className={cn('grid size-7 shrink-0 place-items-center rounded-lg border', toneChip)}>
                    <Activity className="size-3.5" aria-hidden />
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className={cn('size-2 rounded-full', toneDot)} aria-hidden />
                    <span className="text-xs font-semibold text-foreground">{summary.label}</span>
                  </span>
                  {live.demo && (
                    <span className="ml-auto rounded-full border border-accent/30 bg-accent/10 px-1.5 py-0.5 text-[10px] text-accent">
                      demo
                    </span>
                  )}
                </div>
                <p className="mt-2 line-clamp-2 text-[11.5px] leading-relaxed text-muted-foreground">{summary.detail}</p>
                {live.error && !live.match && (
                  <p className="mt-1.5 flex items-start gap-1.5 text-[11px] leading-snug text-danger">
                    <TriangleAlert className="mt-0.5 size-3 shrink-0" aria-hidden />
                    <span className="line-clamp-2">{live.error}</span>
                  </p>
                )}

                <div className="mt-3 flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => void quickToggleOverlay()}
                    className="press flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-foreground/10 bg-foreground/[0.045] text-[11.5px] font-medium text-foreground hover:border-foreground/20 hover:bg-foreground/[0.09] focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none"
                    title={visible ? 'Hide overlay' : 'Show overlay'}
                  >
                    {visible ? <EyeOff className="size-3.5" aria-hidden /> : <Eye className="size-3.5" aria-hidden />}
                    {live.demo ? 'Close demo' : visible ? 'Hide' : 'Show'}
                  </button>
                  {!live.demo && (
                    <button
                      type="button"
                      onClick={() => void testOverlay()}
                      className="press flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-primary/25 bg-primary/10 text-[11.5px] font-medium text-primary hover:border-primary/40 hover:bg-primary/20 focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none"
                      title="Preview the overlay with a mock match"
                    >
                      <Play className="size-3.5" aria-hidden />
                      Test
                    </button>
                  )}
                </div>

                <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Compass className="size-3 text-accent" aria-hidden />
                  <span>Drag the overlay header to move it</span>
                </div>
              </div>

              <p className="mt-3 px-1 text-[11px] leading-relaxed text-muted-foreground">
                Use Borderless Windowed in Deadlock so the overlay can sit above the game.
              </p>
            </>
          )}
        </div>

        <div className={cn('border-t border-foreground/[0.07]', collapsed ? 'py-2.5' : 'p-2.5')}>
          {settings.accountId ? (
            <button
              type="button"
              onClick={() => navigate(`/players/${settings.accountId}`)}
              title={`Open tracked player's profile${collapsed ? ` · ${settings.accountName ?? 'Tracked player'}` : ''}`}
              aria-label={collapsed ? 'Open tracked player profile' : undefined}
              className={cn(
                'group press flex items-center text-left focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none',
                collapsed
                  ? 'ml-3 size-10 justify-center rounded-full border border-foreground/[0.08] bg-card p-0 hover:border-foreground/20'
                  : 'w-full gap-2.5 rounded-xl border border-foreground/[0.08] bg-card p-2 hover:border-foreground/20'
              )}
            >
              {settings.accountAvatar ? (
                <img
                  src={settings.accountAvatar}
                  alt=""
                  className={cn(
                    'shrink-0 rounded-full border border-foreground/10 object-cover',
                    collapsed ? 'size-8' : 'size-8'
                  )}
                  draggable={false}
                />
              ) : (
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/15 text-[11px] font-bold text-primary">
                  {initials(settings.accountName)}
                </span>
              )}
              {!collapsed && (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-foreground">
                      {settings.accountName ?? 'Tracked player'}
                    </span>
                    <span className="block text-[11px] text-muted-foreground">Tracking live matches</span>
                  </span>
                  <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/find')}
              title={collapsed ? 'Connect Steam account' : undefined}
              aria-label={collapsed ? 'Connect Steam account' : undefined}
              className={cn(
                'press flex items-center justify-center gap-2 rounded-xl border border-dashed border-primary/30 bg-primary/[0.04] text-xs font-medium text-primary hover:border-primary/50 hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none',
                collapsed ? 'ml-3 size-10 p-0' : 'w-full px-2.5 py-2.5'
              )}
            >
              <UserRoundSearch className="size-3.5 shrink-0" aria-hidden />
              {!collapsed && 'Connect Steam account'}
            </button>
          )}
        </div>
      </div>
    </aside>
  )
}
