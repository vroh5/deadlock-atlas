import { useEffect, useState } from 'react'
import { usePrefersReducedMotion } from '@/lib/usePrefersReducedMotion'

interface CountUpProps {
  value: number
  decimals?: number
  durationMs?: number
  suffix?: string
  prefix?: string
  className?: string
}

export function CountUp({
  value,
  decimals = 0,
  durationMs = 950,
  suffix = '',
  prefix = '',
  className
}: CountUpProps) {
  const reduced = usePrefersReducedMotion()
  const [display, setDisplay] = useState(() => (reduced ? value : 0))

  useEffect(() => {
    if (reduced) {
      setDisplay(value)
      return
    }
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs)
      // Smooth cubic ease-out
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplay(value * eased)
      if (progress < 1) {
        raf = requestAnimationFrame(tick)
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, durationMs, reduced])

  const formatted =
    decimals > 0
      ? display.toFixed(decimals)
      : Math.round(display).toLocaleString('en-US')

  return (
    <span className={className}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  )
}
