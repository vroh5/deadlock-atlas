import type { ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { MODE_LABELS, type ModeKey, type Tier } from '@shared/types'
import { TIER_STYLES } from '@shared/tiers'
import { cn } from '@/lib/utils'

/** Shared building blocks for the field-atlas screens. Colours come from the field tokens only. */

export function FieldPage({ children }: { children: ReactNode }): ReactNode {
  return <div className="field">{children}</div>
}

export function FieldHeader({
  title,
  description,
  actions
}: {
  title: string
  description: string
  actions?: ReactNode
}): ReactNode {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 border-b border-[var(--f-line)] pb-6">
      <div className="min-w-0 max-w-[64ch]">
        <h1 className="f-display text-[30px] leading-[1.08] font-bold tracking-tight text-[var(--f-ink)] sm:text-[38px]">{title}</h1>
        <p className="mt-2.5 text-[13.5px] leading-relaxed text-[var(--f-dim)]">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

export function FieldModeTabs({ value, onChange }: { value: ModeKey; onChange: (mode: ModeKey) => void }): ReactNode {
  const keys: ModeKey[] = ['ranked', 'unranked', 'brawl']
  return (
    <div role="group" aria-label="Game mode" className="inline-flex h-10 items-center rounded-lg border border-[var(--f-line)] bg-[var(--f-panel)] p-0.5">
      {keys.map((k) => (
        <button
          key={k}
          type="button"
          aria-pressed={value === k}
          onClick={() => onChange(k)}
          className="f-tab h-9 rounded-md px-3 text-[12px] font-medium whitespace-nowrap"
        >
          {MODE_LABELS[k]}
        </button>
      ))}
    </div>
  )
}

export function FieldRefresh({ loading, onClick, label }: { loading: boolean; onClick: () => void; label: string }): ReactNode {
  return (
    <button type="button" onClick={onClick} className="f-icon-btn" title={label} aria-label={label}>
      <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} aria-hidden />
    </button>
  )
}

const TAG_TONES = {
  neutral: 'border-[var(--f-line)] text-[var(--f-dim)]',
  amber: 'border-[var(--f-amber)]/40 bg-[var(--f-amber)]/10 text-[var(--f-amber)]',
  win: 'border-[var(--f-win)]/35 bg-[var(--f-win)]/10 text-[var(--f-win)]',
  loss: 'border-[var(--f-loss)]/35 bg-[var(--f-loss)]/10 text-[var(--f-loss)]'
} as const

export function FieldTag({
  children,
  tone = 'neutral',
  className
}: {
  children: ReactNode
  tone?: keyof typeof TAG_TONES
  className?: string
}): ReactNode {
  return (
    <span
      className={cn(
        'f-num inline-flex h-5 items-center gap-1 rounded border px-1.5 text-[11px] font-medium whitespace-nowrap',
        TAG_TONES[tone],
        className
      )}
    >
      {children}
    </span>
  )
}

export function FieldTier({ tier, label = false }: { tier: Tier; label?: boolean }): ReactNode {
  const s = TIER_STYLES[tier]
  return (
    <span
      className="f-num inline-grid h-6 min-w-6 place-items-center rounded border px-1.5 text-[11.5px] font-bold whitespace-nowrap"
      style={{ color: s.text, background: s.bg, borderColor: s.border }}
      title={`Tier ${tier}`}
    >
      {label ? `Tier ${tier}` : tier}
    </span>
  )
}

export function FieldBar({
  value,
  tone = 'amber',
  className
}: {
  value: number
  tone?: 'amber' | 'win' | 'loss'
  className?: string
}): ReactNode {
  const color = tone === 'win' ? 'var(--f-win)' : tone === 'loss' ? 'var(--f-loss)' : 'var(--f-amber)'
  return (
    <span className={cn('w-bar-track', className)} aria-hidden>
      <span className="w-bar-fill" style={{ width: `${Math.min(100, Math.max(0, value))}%`, background: color }} />
    </span>
  )
}

export function FieldKbd({ children }: { children: ReactNode }): ReactNode {
  return (
    <kbd className="f-num inline-grid h-5 min-w-5 place-items-center rounded border border-[var(--f-line-2)] bg-[var(--f-panel-2)] px-1 text-[10.5px] text-[var(--f-dim)]">
      {children}
    </kbd>
  )
}

export function FieldEmpty({
  icon,
  title,
  hint,
  action
}: {
  icon: ReactNode
  title: string
  hint: string
  action?: ReactNode
}): ReactNode {
  return (
    <div className="f-panel px-5 py-10 text-center">
      <span className="mx-auto flex size-10 items-center justify-center rounded-lg border border-[var(--f-line)] text-[var(--f-dim)]">
        {icon}
      </span>
      <p className="f-display mt-3 text-[16px] font-semibold text-[var(--f-ink)]">{title}</p>
      <p className="mx-auto mt-1 max-w-[48ch] text-[12px] leading-relaxed text-[var(--f-dim)]">{hint}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  )
}

export function FieldError({ message, onRetry }: { message: string; onRetry: () => void }): ReactNode {
  return (
    <div className="f-panel px-5 py-7 text-center" role="alert">
      <p className="f-display text-[15px] font-semibold text-[var(--f-ink)]">Data did not load.</p>
      <p className="mx-auto mt-1.5 max-w-[54ch] text-[12.5px] leading-relaxed text-[var(--f-dim)]">{message}</p>
      <button type="button" onClick={onRetry} className="f-btn mt-4">
        <RefreshCw className="size-3.5" aria-hidden /> Try again
      </button>
    </div>
  )
}
