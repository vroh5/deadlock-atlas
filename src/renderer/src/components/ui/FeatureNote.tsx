import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function FeatureNote({
  icon,
  title,
  text,
  tone = 'primary'
}: {
  icon: ReactNode
  title: string
  text: string
  tone?: 'primary' | 'accent' | 'danger' | 'muted'
}): ReactNode {
  const toneClass =
    tone === 'accent'
      ? 'bg-accent/12 text-accent'
      : tone === 'danger'
        ? 'bg-danger/12 text-danger'
        : tone === 'muted'
          ? 'bg-foreground/[0.05] text-muted-foreground'
          : 'bg-primary/10 text-primary'
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-foreground/[0.07] bg-foreground/[0.02] p-3.5">
      <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-xl', toneClass)}>{icon}</span>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-foreground">{title}</p>
        <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">{text}</p>
      </div>
    </div>
  )
}
