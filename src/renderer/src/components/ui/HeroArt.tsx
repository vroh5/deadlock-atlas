import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { initials } from '@shared/format'
import { cn } from '@/lib/utils'

let windowVisible = typeof document === 'undefined' ? true : document.visibilityState !== 'hidden'
const visibilityListeners = new Set<() => void>()

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    const next = document.visibilityState !== 'hidden'
    if (next === windowVisible) return
    windowVisible = next
    for (const listener of visibilityListeners) listener()
  })
}

function subscribeVisibility(listener: () => void): () => void {
  visibilityListeners.add(listener)
  return () => {
    visibilityListeners.delete(listener)
  }
}

function visibilitySnapshot(): boolean {
  return windowVisible
}

function useWindowVisible(): boolean {
  return useSyncExternalStore(subscribeVisibility, visibilitySnapshot, () => true)
}

/**
 * Framed hero art used by the home spotlight and the hero cards.
 *
 * The image is never blurred, masked, tinted or stretched: it keeps its
 * intrinsic aspect ratio inside a dark radial-vignette frame, while a masked
 * conic-gradient ring rotates behind the static frame. The animation pauses
 * when the window is hidden and is disabled for reduced motion.
 */
export function HeroArt({
  src,
  fallbackSrc,
  lastResortSrc,
  name,
  hue = 210,
  view = 'card',
  className,
  loading = 'lazy',
  decorative = false
}: {
  src?: string | null
  fallbackSrc?: string | null
  lastResortSrc?: string | null
  name: string
  hue?: number
  view?: 'spotlight' | 'card'
  className?: string
  loading?: 'lazy' | 'eager'
  decorative?: boolean
}): ReactNode {
  const candidates = useMemo(
    () => [...new Set([src, fallbackSrc, lastResortSrc].filter((v): v is string => Boolean(v)))],
    [src, fallbackSrc, lastResortSrc]
  )
  const [failed, setFailed] = useState(0)

  useEffect(() => {
    setFailed(0)
  }, [candidates])

  const active = candidates[failed]
  const visible = useWindowVisible()

  return (
    <span
      className={cn('hero-rgb-frame', view === 'spotlight' ? 'home-spotlight-frame' : 'intel-card-frame', className)}
      data-rgb-paused={visible ? undefined : 'true'}
    >
      <span className="hero-rgb-ring" aria-hidden>
        <span className="hero-rgb-gradient" />
      </span>
      <span className="hero-rgb-content">
        {active ? (
          <img
            key={active}
            src={active}
            alt={decorative ? '' : name}
            draggable={false}
            loading={loading}
            decoding="async"
            className="hero-art-img"
            onError={() => setFailed((count) => Math.min(count + 1, candidates.length))}
          />
        ) : (
          <span
            className="hero-art-fallback"
            aria-label={decorative ? undefined : name}
            style={{ background: `radial-gradient(circle at 50% 36%, hsl(${hue} 45% 28%), #03050a 72%)` }}
          >
            {initials(name)}
          </span>
        )}
      </span>
    </span>
  )
}
