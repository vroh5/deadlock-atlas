import type { ReactNode } from 'react'
import type { Tier } from '@shared/types'
import { TIER_STYLES } from '@shared/tiers'
import { cn } from '@/lib/utils'

type Tone = 'neutral' | 'primary' | 'gold' | 'danger' | 'info' | 'purple' | 'outline'

const toneClass: Record<Tone, string> = {
  neutral: 'border-foreground/10 bg-foreground/[0.06] text-muted-foreground',
  primary: 'border-primary/25 bg-primary/12 text-primary',
  gold: 'border-accent/30 bg-accent/12 text-accent',
  danger: 'border-danger/30 bg-danger/12 text-danger',
  info: 'border-info/25 bg-info/12 text-info',
  purple: 'border-accent/30 bg-accent/12 text-accent',
  outline: 'border-foreground/15 text-foreground/80'
}

export function Badge({
  tone = 'neutral',
  dot = false,
  pulse = false,
  className,
  title,
  children
}: {
  tone?: Tone
  dot?: boolean
  pulse?: boolean
  className?: string
  title?: string
  children: ReactNode
}): ReactNode {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] leading-none font-medium whitespace-nowrap',
        toneClass[tone],
        className
      )}
    >
      {dot && (pulse ? <span className="pulse-dot" /> : <span className="size-1.5 rounded-full bg-current" />)}
      {children}
    </span>
  )
}

export function TierBadge({
  tier,
  size = 'md',
  label = false,
  className
}: {
  tier: Tier
  size?: 'sm' | 'md' | 'lg'
  label?: boolean
  className?: string
}): ReactNode {
  const s = TIER_STYLES[tier]
  const dims =
    size === 'sm'
      ? 'h-5 min-w-5 px-1 text-[10px] rounded-md'
      : size === 'lg'
        ? 'h-10 min-w-10 px-2.5 text-base rounded-xl'
        : 'h-6 min-w-6 px-1.5 text-[11px] rounded-lg'
  return (
    <span
      className={cn('inline-flex shrink-0 items-center justify-center gap-1 font-display font-bold', dims, className)}
      style={{ color: s.text, background: s.bg, border: `1px solid ${s.border}` }}
      title={`Tier ${tier}`}
    >
      {tier}
      {label && <span className="text-[11px] font-semibold opacity-80">tier</span>}
    </span>
  )
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }): ReactNode {
  return (
    <kbd
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-foreground/15 bg-foreground/[0.06] px-1.5 font-mono text-[10px] font-medium text-muted-foreground',
        className
      )}
    >
      {children}
    </kbd>
  )
}
