import { useEffect, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { CommandPalette } from './CommandPalette'
import { Sidebar } from './Sidebar'
import { TitleBar } from './TitleBar'
import { PageSwitch } from '@/pages'
import { useRoute } from '@/lib/router'
import { EASE_OUT } from '@/lib/utils'
import { hasPendingScroll } from '@/lib/scrollMemory'

export function Layout(): ReactNode {
  const route = useRoute()
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    if (hasPendingScroll(route.key)) return
    const scroller = document.getElementById('atlas-scroll')
    if (scroller) scroller.scrollTop = 0
  }, [route.key])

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
            <div className="relative mx-auto w-full max-w-[1280px] px-4 pt-7 pb-10 sm:px-6 sm:pt-8 lg:px-8 lg:pb-14">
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
        </div>
      </div>
      <CommandPalette />
    </div>
  )
}
