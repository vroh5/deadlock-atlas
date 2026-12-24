import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, CheckCircle2, Info, RefreshCw, XCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from './Button'
import { cn, EASE_OUT } from '@/lib/utils'

export function Skeleton({ className }: { className?: string }): ReactNode {
  return <div className={cn('skeleton', className)} />
}

export function ErrorState({
  message,
  onRetry,
  className,
  compact = false
}: {
  message: string
  onRetry?: () => void
  className?: string
  compact?: boolean
}): ReactNode {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-2xl border border-danger/20 bg-danger/[0.05] text-center',
        compact ? 'px-4 py-5' : 'px-6 py-12',
        className
      )}
    >
      <div className="flex size-10 items-center justify-center rounded-full bg-danger/12 text-danger">
        <AlertTriangle className="size-5" aria-hidden />
      </div>
      <div className="max-w-md space-y-1">
        <p className="text-sm font-medium text-foreground">Something went wrong</p>
        <p className="text-xs leading-relaxed text-muted-foreground">{message}</p>
      </div>
      {onRetry && (
        <Button size="sm" variant="secondary" icon={<RefreshCw className="size-3.5" />} onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  )
}

export function EmptyState({
  icon,
  title,
  hint,
  action,
  className
}: {
  icon?: ReactNode
  title: string
  hint?: string
  action?: ReactNode
  className?: string
}): ReactNode {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-foreground/12 bg-foreground/[0.02] px-6 py-10 text-center',
        className
      )}
    >
      {icon && (
        <div className="flex size-10 items-center justify-center rounded-full bg-foreground/[0.05] text-muted-foreground">
          {icon}
        </div>
      )}
      <p className="text-sm font-medium text-foreground">{title}</p>
      {hint && <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">{hint}</p>}
      {action}
    </div>
  )
}

export function PageHeader({
  title,
  description,
  icon,
  actions,
  children
}: {
  title: string
  description?: string
  icon?: ReactNode
  actions?: ReactNode
  children?: ReactNode
}): ReactNode {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-5">
      <div className="flex min-w-0 items-start gap-3.5">
        {icon && <span className="mt-1 shrink-0 text-primary">{icon}</span>}
        <div className="min-w-0 space-y-1.5">
          <h1 className="font-display text-[28px] leading-[1.1] font-bold tracking-tight text-foreground text-balance sm:text-[34px]">
            {title}
          </h1>
          {description && <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{description}</p>}
          {children}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function SectionTitle({
  title,
  hint,
  icon,
  action,
  className
}: {
  title: string
  hint?: string
  icon?: ReactNode
  action?: ReactNode
  className?: string
}): ReactNode {
  return (
    <div className={cn('mb-3.5 flex items-end justify-between gap-3', className)}>
      <div className="flex items-start gap-2.5">
        {icon && <span className="mt-0.5 shrink-0 text-primary">{icon}</span>}
        <div>
          <h2 className="font-display text-base font-semibold tracking-tight text-foreground">{title}</h2>
          {hint && <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{hint}</p>}
        </div>
      </div>
      {action}
    </div>
  )
}

export interface ToastItem {
  id: number
  title: string
  description?: string
  tone: 'info' | 'success' | 'error'
}

const toastIcon = {
  info: <Info className="size-4 text-primary" aria-hidden />,
  success: <CheckCircle2 className="size-4 text-primary" aria-hidden />,
  error: <XCircle className="size-4 text-danger" aria-hidden />
}

export function ToastViewport({
  toasts,
  onDismiss
}: {
  toasts: ToastItem[]
  onDismiss: (id: number) => void
}): ReactNode {
  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-[120] flex w-[340px] flex-col gap-2">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, x: 16 }}
            transition={{ duration: 0.22, ease: EASE_OUT }}
            className="pointer-events-auto flex items-start gap-2.5 rounded-xl border border-border bg-card px-3.5 py-3"
          >
            <div className="mt-0.5 shrink-0">{toastIcon[t.tone]}</div>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium text-foreground">{t.title}</p>
              {t.description && (
                <p className="mt-0.5 text-xs leading-relaxed break-words text-muted-foreground">{t.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none"
              aria-label="Dismiss notification"
            >
              <XCircle className="size-3.5" aria-hidden />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
