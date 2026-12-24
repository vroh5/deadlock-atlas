import type { ReactNode } from 'react'
import { Flame, Swords, Trophy } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useId } from 'react'
import { MODE_LABELS, type ModeKey } from '@shared/types'
import { cn } from '@/lib/utils'

const MODE_ICONS: Record<ModeKey, ReactNode> = {
  ranked: <Trophy className="size-3.5" aria-hidden />,
  unranked: <Swords className="size-3.5" aria-hidden />,
  brawl: <Flame className="size-3.5" aria-hidden />
}

export const MODES: ModeKey[] = ['ranked', 'unranked', 'brawl']

export function ModeSwitch({
  value,
  onChange,
  className,
  size = 'md'
}: {
  value: ModeKey
  onChange: (mode: ModeKey) => void
  className?: string
  size?: 'sm' | 'md'
}): ReactNode {
  const id = useId()
  const reduced = useReducedMotion()
  return (
    <div
      className={cn(
        'inline-flex shrink-0 items-center gap-0.5 rounded-xl border border-foreground/10 bg-foreground/[0.035] p-1',
        className
      )}
      role="tablist"
      aria-label="Game mode"
    >
      {MODES.map((mode) => {
        const active = mode === value
        return (
          <button
            key={mode}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(mode)}
            className={cn(
              'press relative flex items-center gap-1.5 rounded-lg font-medium outline-none focus-visible:ring-2 focus-visible:ring-primary/60',
              size === 'sm' ? 'h-7 px-2.5 text-[11.5px]' : 'h-8 px-3 text-xs',
              active ? 'text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {active && (
              <motion.span
                layoutId={`mode-pill-${id}`}
                className="absolute inset-0 rounded-lg bg-primary"
                transition={reduced ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
              />
            )}
            <span className="relative z-10 flex items-center gap-1.5">
              {MODE_ICONS[mode]}
              {MODE_LABELS[mode]}
            </span>
          </button>
        )
      })}
    </div>
  )
}
