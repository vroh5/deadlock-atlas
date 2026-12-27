import { useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Copy, Minus, Moon, Search, Square, Sun, X } from 'lucide-react'
import { invoke } from '@/lib/bridge'
import { useAtlas } from '@/state/AtlasContext'
import { EASE_OUT } from '@/lib/utils'
import { Badge, Kbd } from './ui/Badge'
import { LogoWordmark } from './Logo'

export function TitleBar({ onOpenPalette }: { onOpenPalette: () => void }): ReactNode {
  const { live, settings, setTheme, hotkeyErrors } = useAtlas()
  const [maximized, setMaximized] = useState(false)
  const [isMac, setIsMac] = useState(false)

  useEffect(() => {
    setIsMac(window.atlasBridge?.platform === 'darwin')
    const check = (): void => {
      // The main process returns the new maximized state when toggling.
      // On resize we optimistically keep our local state in sync via a probe.
      void invoke<boolean>('window:isMaximized')
        .then((v) => setMaximized(Boolean(v)))
        .catch(() => undefined)
    }
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  const toggleMaximize = async (): Promise<void> => {
    const next = await invoke<boolean>('window:maximizeToggle')
    setMaximized(Boolean(next))
  }

  const toggleTheme = (e: React.MouseEvent<HTMLButtonElement>): void => {
    const rect = e.currentTarget.getBoundingClientRect()
    const next = settings.theme === 'dark' ? 'light' : 'dark'
    void setTheme(next, { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) })
  }

  const match = live.match
  const isDark = settings.theme === 'dark'

  return (
    <header
      className="app-drag relative z-30 flex h-11 shrink-0 items-center justify-between border-b border-foreground/[0.07] bg-background/55 pl-4 backdrop-blur-xl select-none"
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest('.app-no-drag')) return
        void toggleMaximize()
      }}
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className="lg:hidden">
          <LogoWordmark compact />
        </div>
        <div className="hidden items-center gap-2 lg:flex">
          {live.phase === 'inMatch' && match ? (
            <>
              <Badge tone="primary" dot pulse>
                LIVE
              </Badge>
              <span className="truncate text-xs text-muted-foreground">
                {match.myHeroName}, {match.modeLabel}, {match.region}
              </span>
            </>
          ) : live.demo ? (
            <Badge tone="gold" dot pulse>
              Demo overlay running
            </Badge>
          ) : live.phase === 'paused' ? (
            <Badge tone="neutral" dot>
              Live tracking paused
            </Badge>
          ) : live.tracked ? (
            <>
              <Badge tone="neutral" dot>
                Standby
              </Badge>
              <span className="truncate text-xs text-muted-foreground">
                Waiting for {live.tracked.name ?? 'your'}&apos;s next match
              </span>
            </>
          ) : (
            <span className="text-xs text-muted-foreground">No player tracked yet</span>
          )}
          {hotkeyErrors.length > 0 && (
            <Badge tone="danger" title={`Could not register: ${hotkeyErrors.join(', ')}`}>
              Hotkey unavailable
            </Badge>
          )}
        </div>
      </div>

      <div className="app-no-drag flex items-center gap-1.5 pr-1">
        <button
          onClick={onOpenPalette}
          className="mr-1 hidden h-8 w-52 items-center gap-2 rounded-lg border border-foreground/10 bg-foreground/[0.035] px-2.5 text-xs text-muted-foreground transition-colors duration-200 outline-none hover:border-foreground/20 hover:bg-foreground/[0.055] hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/50 md:flex lg:w-64"
        >
          <Search className="size-3.5" />
          <span className="flex-1 text-left">Search Atlas…</span>
          <Kbd>Ctrl K</Kbd>
        </button>
        <button
          onClick={onOpenPalette}
          className="mr-1 flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors duration-200 hover:bg-foreground/[0.06] hover:text-foreground md:hidden"
          aria-label="Search"
        >
          <Search className="size-4" />
        </button>
        <button
          onClick={toggleTheme}
          className="relative flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors duration-200 hover:bg-foreground/[0.06] hover:text-foreground"
          title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          <span className="relative flex size-4 items-center justify-center" aria-hidden>
            <AnimatePresence initial={false}>
              <motion.span
                key={settings.theme}
                initial={{ opacity: 0, rotate: -80, scale: 0.5 }}
                animate={{ opacity: 1, rotate: 0, scale: 1 }}
                exit={{ opacity: 0, rotate: 80, scale: 0.5 }}
                transition={{ duration: 0.2, ease: EASE_OUT }}
                className="absolute inset-0 flex items-center justify-center"
              >
                {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
              </motion.span>
            </AnimatePresence>
          </span>
        </button>
        <div className="mx-1 h-4 w-px bg-foreground/10" />
        {isMac ? (
          <>
            <WindowButton onClick={() => void invoke('window:close')} label="Close" tone="close">
              <span className="size-3 rounded-full bg-mac-close" />
            </WindowButton>
            <WindowButton onClick={() => void invoke('window:minimize')} label="Minimize">
              <span className="size-3 rounded-full bg-mac-min" />
            </WindowButton>
            <WindowButton onClick={() => void toggleMaximize()} label="Maximize">
              <span className="size-3 rounded-full bg-mac-max" />
            </WindowButton>
          </>
        ) : (
          <>
            <WindowButton onClick={() => void invoke('window:minimize')} label="Minimize">
              <Minus className="size-4" />
            </WindowButton>
            <WindowButton onClick={() => void toggleMaximize()} label={maximized ? 'Restore' : 'Maximize'}>
              {maximized ? <Copy className="size-3.5" /> : <Square className="size-3.5" />}
            </WindowButton>
            <WindowButton onClick={() => void invoke('window:close')} label="Close to tray" tone="close">
              <X className="size-4" />
            </WindowButton>
          </>
        )}
      </div>
    </header>
  )
}

function WindowButton({
  children,
  onClick,
  label,
  tone
}: {
  children: ReactNode
  onClick: () => void
  label: string
  tone?: 'close'
}): ReactNode {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={
        tone === 'close'
          ? 'flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150 hover:bg-danger/85 hover:text-primary-foreground focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none'
          : 'flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150 hover:bg-foreground/[0.07] hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none'
      }
    >
      {children}
    </button>
  )
}
