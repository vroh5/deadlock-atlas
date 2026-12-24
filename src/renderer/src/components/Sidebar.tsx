import type { ReactNode } from 'react'
import { LayoutGroup, motion, useReducedMotion } from 'motion/react'
import {
  Activity,
  ChevronRight,
  Compass,
  Eye,
  EyeOff,
  LayoutDashboard,
  Lock,
  LockOpen,
  Newspaper,
  Package,
  Play,
  Search,
  Settings2,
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
  { id: 'welcome', label: 'Overview', icon: Compass, to: '/welcome', match: ['welcome'] },
  { id: 'heroes', label: 'Heroes', icon: Swords, to: '/heroes', match: ['heroes', 'hero'] },
  { id: 'items', label: 'Items', icon: Package, to: '/items', match: ['items'] },
  { id: 'patches', label: 'Patches', icon: Newspaper, to: '/patches', match: ['patches'] },
  { id: 'players', label: 'Players', icon: UserRoundSearch, to: '/find', match: ['find', 'player'] },
  { id: 'settings', label: 'Settings', icon: Settings2, to: '/settings', match: ['settings'] }
]

export function Sidebar(): ReactNode {
  const { live, settings, overlayConfig } = useAtlas()
  const route = useRoute()
  const reduced = useReducedMotion()
  const toast = useToast()
  const summary = liveSummary(live)

  const locked = settings.overlay.locked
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
    <aside className="relative hidden h-full w-[232px] shrink-0 flex-col border-r border-foreground/[0.07] bg-background-soft lg:flex">
      <div className="px-4 pt-4 pb-3">
        <LogoWordmark />
      </div>

      <div className="px-2.5 pb-2">
        <button
          type="button"
          onClick={togglePalette}
          className="group press flex h-10 w-full items-center gap-2.5 rounded-xl border border-foreground/[0.08] bg-foreground/[0.03] px-2 text-[13px] font-medium text-muted-foreground hover:border-foreground/20 hover:bg-foreground/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none"
        >
          <Search className="size-3.5 shrink-0" />
          Quick search
          <Kbd className="ml-auto">Ctrl K</Kbd>
        </button>
      </div>

      <div className="scroll-slim relative flex-1 overflow-y-auto px-2.5 pb-3">
        <p className="px-2 pt-1 pb-2 text-label">Navigate</p>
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
                    className={cn(
                      'group press relative flex h-9 w-full items-center gap-2.5 rounded-lg px-2 text-left text-[13px] font-medium focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none',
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
                    <span className="relative">{link.label}</span>
                    <ChevronRight
                      aria-hidden
                      className={cn(
                        'relative ml-auto size-3.5 transition-opacity duration-150',
                        active ? 'opacity-60' : 'opacity-0 group-hover:opacity-50'
                      )}
                    />
                  </button>
                )
              })}
            </div>
          </LayoutGroup>
        </nav>

        <div className="mx-1 mb-3 h-px bg-foreground/[0.07]" />

        <p className="px-2 pb-2 text-label">Live tracker</p>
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
            {locked ? <Lock className="size-3" aria-hidden /> : <LockOpen className="size-3 text-accent" aria-hidden />}
            <span>{locked ? 'Overlay locked, clicks pass through' : 'Overlay unlocked, drag to move'}</span>
          </div>
        </div>

        <p className="mt-3 px-1 text-[11px] leading-relaxed text-muted-foreground">
          Use Borderless Windowed in Deadlock so the overlay can sit above the game.
        </p>
      </div>

      <div className="border-t border-foreground/[0.07] p-2.5">
        {settings.accountId ? (
          <button
            type="button"
            onClick={() => navigate(`/players/${settings.accountId}`)}
            className="group press flex w-full items-center gap-2.5 rounded-xl border border-foreground/[0.08] bg-card p-2 text-left hover:border-foreground/20 focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none"
            title="Open tracked player's profile"
          >
            {settings.accountAvatar ? (
              <img
                src={settings.accountAvatar}
                alt=""
                className="size-8 shrink-0 rounded-full border border-foreground/10 object-cover"
                draggable={false}
              />
            ) : (
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/15 text-[11px] font-bold text-primary">
                {initials(settings.accountName)}
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-semibold text-foreground">
                {settings.accountName ?? 'Tracked player'}
              </span>
              <span className="block text-[11px] text-muted-foreground">Tracking live matches</span>
            </span>
            <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => navigate('/find')}
            className="press flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-primary/30 bg-primary/[0.04] px-2.5 py-2.5 text-xs font-medium text-primary hover:border-primary/50 hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none"
          >
            <UserRoundSearch className="size-3.5" aria-hidden />
            Connect Steam account
          </button>
        )}
      </div>
    </aside>
  )
}
