import { useEffect, useRef } from 'react'
import { usePrefersReducedMotion } from '@/lib/usePrefersReducedMotion'

/**
 * Subtle pointer-following ambient blur spotlight (inspired by surya-aditya.com).
 * Animates only transform via requestAnimationFrame and disables itself under reduced motion.
 */
export function PointerBlur({ color = 'rgba(94, 230, 176, 0.14)' }: { color?: string }) {
  const spotRef = useRef<HTMLDivElement>(null)
  const reduced = usePrefersReducedMotion()

  useEffect(() => {
    if (reduced) return
    const el = spotRef.current
    if (!el) return

    let targetX = window.innerWidth * 0.5
    let targetY = window.innerHeight * 0.35
    let curX = targetX
    let curY = targetY
    let rafId = 0

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      targetX = e.clientX
      targetY = e.clientY
    }

    const tick = () => {
      curX += (targetX - curX) * 0.08
      curY += (targetY - curY) * 0.08
      el.style.transform = `translate3d(${curX - 240}px, ${curY - 240}px, 0)`
      rafId = window.requestAnimationFrame(tick)
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    rafId = window.requestAnimationFrame(tick)

    return () => {
      window.removeEventListener('pointermove', onMove)
      window.cancelAnimationFrame(rafId)
    }
  }, [reduced])

  if (reduced) return null

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 hidden overflow-hidden md:block"
    >
      <div
        ref={spotRef}
        className="h-[480px] w-[480px] rounded-full opacity-90 will-change-transform"
        style={{
          background: `radial-gradient(circle, ${color} 0%, transparent 68%)`,
          filter: 'blur(42px)'
        }}
      />
    </div>
  )
}
