import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { useAtlas } from '@/state/AtlasContext'
import { isOverlayWindow } from '@/lib/bridge'
import { Layout } from '@/components/Layout'
import { Onboarding } from '@/components/Onboarding'
import { ToastProvider } from '@/components/ui/Toast'
import { AtlasProvider } from '@/state/AtlasContext'
import { LogoMark } from '@/components/Logo'
import { Button } from '@/components/ui/Button'
import { OverlayApp } from '@/overlay/OverlayApp'

function Splash(): ReactNode {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 bg-background text-foreground">
      <LogoMark className="size-14 rounded-2xl" />
      <div className="text-center">
        <p className="font-display text-lg font-bold tracking-tight">Deadlock Atlas</p>
        <p className="mt-1 text-xs text-muted-foreground">Warming up the feed…</p>
      </div>
    </div>
  )
}

function MainShell(): ReactNode {
  const { ready, bootError, settings } = useAtlas()
  const [showOnboarding, setShowOnboarding] = useState(false)
  const autoOpened = useRef(false)

  useEffect(() => {
    if (ready && !autoOpened.current && !settings.hasOnboarded) {
      autoOpened.current = true
      setShowOnboarding(true)
    }
  }, [ready, settings.hasOnboarded])

  useEffect(() => {
    const open = (): void => setShowOnboarding(true)
    window.addEventListener('atlas:open-onboarding', open)
    return () => window.removeEventListener('atlas:open-onboarding', open)
  }, [])

  if (bootError) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-background px-6 text-center text-foreground">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-danger/12 text-danger">
          <AlertTriangle className="size-6" />
        </span>
        <p className="font-display text-lg font-semibold">Atlas failed to start</p>
        <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">{bootError}</p>
        <Button variant="secondary" size="sm" icon={<RefreshCw className="size-3.5" />} onClick={() => window.location.reload()}>
          Reload window
        </Button>
      </div>
    )
  }

  if (!ready) return <Splash />

  return (
    <>
      <Layout />
      <Onboarding open={showOnboarding} onClose={() => setShowOnboarding(false)} />
    </>
  )
}

export default function App(): ReactNode {
  if (isOverlayWindow()) {
    return (
      <AtlasProvider>
        <OverlayApp />
      </AtlasProvider>
    )
  }
  return (
    <ToastProvider>
      <AtlasProvider>
        <MainShell />
      </AtlasProvider>
    </ToastProvider>
  )
}
