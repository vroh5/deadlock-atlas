import { motion, useReducedMotion } from 'motion/react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function Switch({
  checked,
  onChange,
  disabled = false,
  className,
  label
}: {
  checked: boolean
  onChange: (next: boolean) => void
  disabled?: boolean
  className?: string
  label?: string
}): ReactNode {
  const reduced = useReducedMotion()
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:cursor-not-allowed disabled:opacity-55',
        checked ? 'border-primary bg-primary' : 'border-foreground/15 bg-foreground/[0.08]',
        className
      )}
    >
      <motion.span
        className={cn(
          'pointer-events-none absolute top-1/2 size-[18px] -translate-y-1/2 rounded-full',
          checked ? 'bg-primary-foreground' : 'bg-foreground/70'
        )}
        style={{ left: 2 }}
        animate={{ x: checked ? 20 : 0 }}
        transition={reduced ? { duration: 0 } : { duration: 0.16, ease: 'easeOut' }}
      />
    </button>
  )
}
