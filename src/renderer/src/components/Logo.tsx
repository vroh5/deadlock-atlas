import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function LogoMark({ className }: { className?: string }): ReactNode {
  return (
    <span
      className={cn(
        'relative inline-grid shrink-0 place-items-center overflow-hidden rounded-xl bg-primary text-primary-foreground',
        className ?? 'size-9'
      )}
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="relative size-[62%]"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="8.6" opacity="0.4" />
        <path d="m15.6 8.4-2.3 5-4.9 2.2 2.3-5 4.9-2.2Z" fill="currentColor" stroke="none" />
      </svg>
    </span>
  )
}

export function LogoWordmark({ compact = false }: { compact?: boolean }): ReactNode {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <LogoMark className="size-8" />
      {!compact && (
        <div className="min-w-0 leading-tight">
          <p className="truncate font-display text-[13.5px] font-bold tracking-tight text-foreground">Deadlock Atlas</p>
          <p className="text-[11px] text-muted-foreground">Companion tracker</p>
        </div>
      )}
    </div>
  )
}
