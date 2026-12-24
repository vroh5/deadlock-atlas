import { motion, useReducedMotion } from 'motion/react'
import type { HTMLAttributes, ReactNode } from 'react'
import { clamp } from '@shared/format'
import { cn, EASE_OUT } from '@/lib/utils'
import { useAnimatedNumber } from '@/lib/hooks'

export function NumberTicker({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  duration = 900,
  className
}: {
  value: number
  decimals?: number
  prefix?: string
  suffix?: string
  duration?: number
  className?: string
}): ReactNode {
  const animated = useAnimatedNumber(Number.isFinite(value) ? value : 0, duration)
  return (
    <span className={cn('tabular', className)}>
      {prefix}
      {animated.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
      {suffix}
    </span>
  )
}

export function SpotlightCard({
  className,
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { children?: ReactNode }): ReactNode {
  return (
    <div className={cn('glow-card rounded-2xl border border-border bg-card', className)} {...rest}>
      {children}
    </div>
  )
}

export function WinBar({
  value,
  className,
  tone = 'auto',
  delay = 0
}: {
  value: number
  className?: string
  tone?: 'auto' | 'primary' | 'danger' | 'accent' | 'neutral'
  delay?: number
}): ReactNode {
  const pct = clamp(Number.isFinite(value) ? value : 0, 0, 100)
  const resolved = tone !== 'auto' ? tone : pct >= 50.5 ? 'primary' : pct >= 49.5 ? 'accent' : 'danger'
  const background =
    resolved === 'primary'
      ? 'linear-gradient(90deg, color-mix(in srgb, var(--primary) 72%, var(--card)), var(--primary))'
      : resolved === 'danger'
        ? 'linear-gradient(90deg, color-mix(in srgb, var(--danger) 72%, var(--card)), var(--danger))'
        : resolved === 'accent'
          ? 'linear-gradient(90deg, color-mix(in srgb, var(--accent) 72%, var(--card)), var(--accent))'
          : 'color-mix(in srgb, var(--fg) 45%, transparent)'
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-foreground/[0.08]', className)}>
      <motion.div
        initial={{ scaleX: 0 }}
        animate={{ scaleX: pct / 100 }}
        transition={{ duration: 0.7, ease: EASE_OUT, delay }}
        className="h-full origin-left rounded-full"
        style={{ background }}
      />
    </div>
  )
}

export function FadeIn({
  children,
  delay = 0,
  y = 14,
  className
}: {
  children: ReactNode
  delay?: number
  y?: number
  className?: string
}): ReactNode {
  const reduced = useReducedMotion()
  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: EASE_OUT, delay }}
      className={className}
    >
      {children}
    </motion.div>
  )
}

/** Fades a section in the first time it scrolls into view. */
export function Reveal({
  children,
  delay = 0,
  y = 14,
  className
}: {
  children: ReactNode
  delay?: number
  y?: number
  className?: string
}): ReactNode {
  const reduced = useReducedMotion()
  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -70px 0px' }}
      transition={{ duration: 0.45, ease: EASE_OUT, delay }}
      className={className}
    >
      {children}
    </motion.div>
  )
}
