import { useEffect, useMemo, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { LayoutDashboard, Newspaper, Package, Settings2, Swords, UserRoundSearch } from 'lucide-react'
import { CommandPalette } from './CommandPalette'
import { Sidebar } from './Sidebar'
import { TitleBar } from './TitleBar'
import { IconDock, type DockItem } from './ui/icon-dock'
import { PageSwitch } from '@/pages'
import { navigate, useRoute, type Route, type RouteName } from '@/lib/router'
import { EASE_OUT } from '@/lib/utils'

const DOCK_LINKS: Array<{ id: string; label: string; icon: DockItem['icon']; to: string; match: RouteName[] }> = [
  { id: 'home', label: 'Home', icon: LayoutDashboard, to: '/', match: ['home'] },
  { id: 'heroes', label: 'Heroes', icon: Swords, to: '/heroes', match: ['heroes', 'hero'] },
  { id: 'items', label: 'Items', icon: Package, to: '/items', match: ['items'] },
  { id: 'patches', label: 'Patches', icon: Newspaper, to: '/patches', match: ['patches'] },
  { id: 'players', label: 'Players', icon: UserRoundSearch, to: '/find', match: ['find', 'player'] },
  { id: 'settings', label: 'Settings', icon: Settings2, to: '/settings', match: ['settings'] }
]

export function Layout(): ReactNode {
  const route = useRoute()
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    const scroller = document.getElementById('atlas-scroll')
    if (scroller) scroller.scrollTop = 0
  }, [route.key])

  const dockItems = useMemo<DockItem[]>(
    () =>
      DOCK_LINKS.map((link) => ({
        id: link.id,
        label: link.label,
        icon: link.icon,
        active: link.match.includes(route.name),
        onSelect: () => navigate(link.to)
      })),
    [route.name]
  )

  return (
    <div className="relative flex h-full overflow-hidden bg-background text-foreground">
      <div
        aria-hidden
        className="atlas-app-bg pointer-events-none absolute inset-0 bg-cover bg-top bg-no-repeat"
        style={{
          backgroundImage:
            "linear-gradient(180deg, rgba(7, 10, 16, 0.42) 0%, rgba(7, 10, 16, 0.68) 42%, rgba(7, 10, 16, 0.93) 100%), url('assets/app-bg.webp')"
        }}
      />
      <Sidebar />
      <div className="relative flex min-w-0 flex-1 flex-col">
        <TitleBar onOpenPalette={() => window.dispatchEvent(new CustomEvent('atlas:open-palette'))} />
        <div className="relative min-h-0 flex-1">
          <main id="atlas-scroll" className="scroll-slim relative h-full overflow-x-hidden overflow-y-auto">
            <div className="relative mx-auto w-full max-w-[1280px] px-4 pt-7 pb-28 sm:px-6 sm:pt-8 lg:px-8 lg:pb-32">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={route.key}
                  initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8, transition: { duration: 0.12, ease: 'easeIn' } }}
                  transition={{ duration: 0.3, ease: EASE_OUT }}
                >
                  <PageSwitch route={route} />
                </motion.div>
              </AnimatePresence>
            </div>
            {/* Route progress line: replays on every page change. */}
            {!reducedMotion && (
              <motion.div
                key={`bar-${route.key}`}
                aria-hidden
                initial={{ scaleX: 0, opacity: 0.9 }}
                animate={{ scaleX: 1, opacity: 0 }}
                transition={{ duration: 0.8, ease: EASE_OUT }}
                className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[2px] origin-left bg-primary"
              />
            )}
          </main>

          {/* Floating primary dock — fixed height, centred over a soft fade. */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-28 bg-gradient-to-t from-background/95 via-background/55 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center px-3 pb-3 sm:pb-4">
            <div className="pointer-events-auto">
              <IconDock items={dockItems} />
            </div>
          </div>
        </div>
      </div>
      <CommandPalette />
    </div>
  )
}
