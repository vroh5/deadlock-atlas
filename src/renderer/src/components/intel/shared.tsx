import { useEffect, useState, type ReactNode } from 'react'
import { ExternalLink, FileClock } from 'lucide-react'
import type { PatchChangeView } from '@shared/types'
import { openExternal } from '@/lib/bridge'
import { cn } from '@/lib/utils'

/** Session-scoped filter persistence for the Game Intel grids. */
export function readFilters<T extends object>(key: string, fallback: T): T {
  try {
    const raw = sessionStorage.getItem(key)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<T>
      if (parsed && typeof parsed === 'object') return { ...fallback, ...parsed }
    }
  } catch {
    /* storage is optional */
  }
  return fallback
}

export function usePersistentFilters<T extends object>(key: string, fallback: T): [T, (patch: Partial<T>) => void] {
  const [value, setValue] = useState<T>(() => readFilters(key, fallback))
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(value))
    } catch {
      /* storage is optional */
    }
  }, [key, value])
  const update = (patch: Partial<T>): void => setValue((prev) => ({ ...prev, ...patch }))
  return [value, update]
}

export function SectionHeading({
  id,
  title,
  hint,
  right,
  className
}: {
  id?: string
  title: string
  hint?: string
  right?: ReactNode
  className?: string
}): ReactNode {
  return (
    <div className={cn('mb-3.5 flex flex-wrap items-end justify-between gap-x-4 gap-y-2', className)}>
      <div className="min-w-0">
        <h2 id={id} className="f-display text-[20px] font-bold tracking-tight text-[var(--f-ink)]">
          {title}
        </h2>
        {hint && <p className="mt-1 max-w-[76ch] text-[12px] leading-relaxed text-[var(--f-dim)]">{hint}</p>}
      </div>
      {right && <div className="flex shrink-0 items-center gap-2">{right}</div>}
    </div>
  )
}

export function formatPatchDate(date: number): string {
  if (!date) return ''
  try {
    return new Date(date * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
  } catch {
    return ''
  }
}

/** Latest patch-note lines that mention a hero or item. Hidden by the caller when empty. */
export function PatchChanges({ changes }: { changes: PatchChangeView[] }): ReactNode {
  if (changes.length === 0) return null
  return (
    <section className="f-panel p-4 sm:p-5" aria-label="Patch changes">
      <div className="mb-3.5 flex items-start gap-2.5 border-b border-[var(--f-line)] pb-3">
        <FileClock className="mt-0.5 size-4 shrink-0 text-[var(--f-amber)]" aria-hidden />
        <div>
          <h3 className="f-display text-[15px] font-semibold tracking-tight text-[var(--f-ink)]">Latest patch changes</h3>
          <p className="mt-0.5 text-[11.5px] text-[var(--f-mute)]">
            Lines from the newest official patch notes on deadlock-api.com that name this entry.
          </p>
        </div>
      </div>
      <div className="space-y-3">
        {changes.map((patch, i) => (
          <div key={`${patch.patchTitle}-${i}`} className="rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="f-display min-w-0 text-[13px] font-semibold text-[var(--f-ink)]">{patch.patchTitle}</p>
              <div className="flex items-center gap-2">
                {patch.date > 0 && <span className="f-num text-[11px] text-[var(--f-mute)]">{formatPatchDate(patch.date)}</span>}
                {patch.url && (
                  <button
                    type="button"
                    onClick={() => openExternal(patch.url)}
                    className="f-num inline-flex items-center gap-1 text-[11px] text-[var(--f-amber)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--f-amber)]"
                  >
                    Patch notes <ExternalLink className="size-3" aria-hidden />
                  </button>
                )}
              </div>
            </div>
            <ul className="mt-2 space-y-1.5">
              {patch.lines.map((line, j) => (
                <li key={j} className="flex gap-2 text-[12.5px] leading-relaxed text-[var(--f-dim)]">
                  <span className="mt-[7px] size-1 shrink-0 rounded-full bg-[var(--f-amber)]/70" aria-hidden />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}
