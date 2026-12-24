import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  Activity,
  ArrowRight,
  CalendarDays,
  ExternalLink,
  Info,
  Newspaper,
  RefreshCw,
  TrendingDown,
  TrendingUp
} from 'lucide-react'
import type { PatchImpactView, PatchMover, PatchNote } from '@shared/types'
import { compactNumber, formatDate, timeAgo } from '@shared/format'
import { openExternal } from '@/lib/bridge'
import { getPatchImpact, getPatches } from '@/lib/data'
import { useAsync } from '@/lib/hooks'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/Feedback'
import { HeroAvatar, ItemImage } from '@/components/ui/HeroImage'
import { useToast } from '@/components/ui/Toast'
import { FieldEmpty, FieldError, FieldHeader, FieldPage } from '@/components/field'

export function PatchesPage(): ReactNode {
  const patches = useAsync(() => getPatches(), [])
  const [selectedId, setSelectedId] = useState<string | null>(null)

  useEffect(() => {
    if (patches.data && patches.data.length > 0) {
      setSelectedId((cur) => (cur && patches.data!.some((p) => p.id === cur) ? cur : patches.data![0].id))
    }
  }, [patches.data])

  const selected = useMemo(
    () => patches.data?.find((p) => p.id === selectedId) ?? patches.data?.[0] ?? null,
    [patches.data, selectedId]
  )

  return (
    <FieldPage>
      <FieldHeader
        title="What changed, and who it moved."
        description="Deadlock patch notes straight from Steam, paired with a before and after look at ranked win rates so you can see which heroes and items actually shifted."
      />

      {patches.error && !patches.data ? (
        <FieldError message={patches.error} onRetry={patches.reload} />
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
          {/* -------------------------------------------------------- list */}
          <aside className="f-panel p-2 lg:sticky lg:top-0">
            <div className="flex items-center justify-between px-2 pt-1.5 pb-2.5">
              <p className="f-kicker inline-flex items-center gap-2 text-[var(--f-ink)]">
                <Newspaper className="size-3.5 text-[var(--f-amber)]" aria-hidden /> Patch notes
              </p>
              <button
                type="button"
                onClick={patches.reload}
                className="f-icon-btn !size-7 !border-0"
                title="Refresh patch notes"
                aria-label="Refresh patch notes"
              >
                <RefreshCw className={cn('size-3.5', patches.loading && 'animate-spin')} aria-hidden />
              </button>
            </div>

            {patches.loading && !patches.data ? (
              <div className="space-y-2 px-1 pb-1">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-[62px] rounded-lg" />
                ))}
              </div>
            ) : (
              <div className="f-scroll max-h-[min(640px,calc(100vh-250px))] space-y-0.5 overflow-y-auto pr-0.5">
                {(patches.data ?? []).map((p) => (
                  <PatchListItem key={p.id} patch={p} active={p.id === selected?.id} onSelect={() => setSelectedId(p.id)} />
                ))}
              </div>
            )}
          </aside>

          {/* ------------------------------------------------------ detail */}
          <div className="min-w-0 space-y-4">
            {!selected ? (
              <FieldEmpty
                icon={<Newspaper className="size-4" aria-hidden />}
                title="No patch notes found"
                hint="Steam returned no news items for Deadlock right now. Try refreshing in a moment."
              />
            ) : (
              <>
                <PatchArticle key={selected.id} patch={selected} />
                <ImpactPanel patch={selected} />
              </>
            )}
          </div>
        </div>
      )}
    </FieldPage>
  )
}

function PatchListItem({
  patch,
  active,
  onSelect
}: {
  patch: PatchNote
  active: boolean
  onSelect: () => void
}): ReactNode {
  const parts = formatDate(patch.date).split(' ')
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active ? 'true' : undefined}
      className={cn(
        'relative flex w-full items-start gap-3 rounded-lg border border-transparent px-2.5 py-2.5 text-left transition-colors duration-150',
        active
          ? 'border-[var(--f-line-2)] bg-[var(--f-panel-2)]'
          : 'hover:bg-[color-mix(in_srgb,var(--f-ink)_4%,transparent)]'
      )}
    >
      <span
        className={cn(
          'f-num flex size-9 shrink-0 flex-col items-center justify-center rounded-lg border text-center',
          active
            ? 'border-[var(--f-amber)]/50 bg-[var(--f-amber)]/10 text-[var(--f-amber)]'
            : 'border-[var(--f-line)] text-[var(--f-mute)]'
        )}
      >
        <span className="text-[10px] leading-none">{parts[0]}</span>
        <span className="text-[13px] leading-tight font-bold">{parts[1]}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn('line-clamp-2 block text-[12.5px] leading-snug font-medium', active ? 'text-[var(--f-ink)]' : 'text-[var(--f-dim)]')}>
          {patch.title}
        </span>
        <span className="mt-1 block text-[11px] text-[var(--f-mute)]">
          {timeAgo(patch.date)}
          {patch.feed ? `, ${patch.feed}` : ''}
        </span>
      </span>
    </button>
  )
}

function PatchArticle({ patch }: { patch: PatchNote }): ReactNode {
  const toast = useToast()
  return (
    <article className="f-panel overflow-hidden">
      <div className="p-5 sm:p-6">
        <p className="f-kicker flex flex-wrap items-center gap-x-3 gap-y-1">
          {patch.feed && <span className="text-[var(--f-amber)]">{patch.feed}</span>}
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="size-3" aria-hidden /> {formatDate(patch.date)}
          </span>
          <span>{timeAgo(patch.date)}</span>
        </p>
        <h2 className="f-display mt-3 text-[22px] leading-snug font-bold tracking-tight text-[var(--f-ink)] sm:text-[26px]">
          {patch.title}
        </h2>
        <div className="f-rule my-4" />
        <div className="f-scroll selectable max-h-[380px] overflow-y-auto pr-3">
          <p className="text-[13.5px] leading-[1.75] whitespace-pre-wrap text-[var(--f-dim)]">
            {patch.content || patch.excerpt || 'No details were included with this update.'}
          </p>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-[360px] text-[11.5px] leading-relaxed text-[var(--f-mute)]">
            Patch notes are republished from the official Steam news feed for Deadlock.
          </p>
          <button
            type="button"
            className="f-btn"
            onClick={() => {
              openExternal(patch.url)
              toast.info('Opened patch notes in your browser')
            }}
          >
            <ExternalLink className="size-3.5" aria-hidden /> Read on Steam
          </button>
        </div>
      </div>
    </article>
  )
}

function ImpactPanel({ patch }: { patch: PatchNote }): ReactNode {
  const impact = useAsync(async () => {
    try {
      return { ok: true as const, data: await getPatchImpact(patch) }
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : 'Could not measure this patch yet' }
    }
  }, [patch.id])

  const loading = impact.loading && !impact.data
  const result = impact.data
  const failed = result && !result.ok ? result.error : null
  const data: PatchImpactView | null = result && result.ok ? result.data : null

  return (
    <section className="f-panel p-5 sm:p-6" aria-label="Patch impact">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-[var(--f-line)] text-[var(--f-amber)]">
            <Activity className="size-4" aria-hidden />
          </span>
          <div>
            <h3 className="f-display text-[16px] font-semibold tracking-tight text-[var(--f-ink)]">Patch impact</h3>
            <p className="mt-1 max-w-xl text-[12px] leading-relaxed text-[var(--f-dim)]">
              Ranked win-rate shift: 14 days before the patch compared with up to 7 days after. Minimum 30 games per hero and
              40 per item on each side.
            </p>
          </div>
        </div>
        <button type="button" className="f-btn f-btn--quiet !h-8 !px-2" onClick={impact.reload}>
          <RefreshCw className={cn('size-3.5', impact.loading && 'animate-spin')} aria-hidden /> Recalculate
        </button>
      </div>

      {loading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading patch impact">
          <div className="grid gap-5 lg:grid-cols-2">
            {[0, 1].map((col) => (
              <div key={col} className="space-y-2">
                <Skeleton className="h-4 w-28 rounded-md" />
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-[52px] rounded-lg" />
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : failed || impact.error ? (
        <div className="flex items-start gap-3 rounded-lg border border-[var(--f-amber)]/30 bg-[var(--f-amber)]/[0.06] px-4 py-3.5" role="status">
          <Info className="mt-0.5 size-4 shrink-0 text-[var(--f-amber)]" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-medium text-[var(--f-ink)]">Impact is not measurable yet</p>
            <p className="mt-1 text-[12px] leading-relaxed text-[var(--f-dim)]">
              {failed || impact.error}. Impact needs at least 30 minutes of ranked matches after the patch release, so check
              back a little later.
            </p>
            <button type="button" onClick={impact.reload} className="f-link mt-2 text-[12px] font-medium text-[var(--f-amber)]">
              Try again
            </button>
          </div>
        </div>
      ) : data ? (
        <div>
          <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] text-[var(--f-mute)]">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="size-3" aria-hidden /> Patch date {formatDate(patch.date)}
            </span>
            <span className="f-num text-[var(--f-amber)]">{compactNumber(data.sampleAfter)} ranked games after</span>
            <span>Computed {timeAgo(data.computedAt)}</span>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h4 className="f-display text-[15px] font-semibold text-[var(--f-ink)]">Heroes</h4>
              <p className="mt-0.5 text-[11.5px] text-[var(--f-mute)]">Biggest win-rate swings</p>
              <div className="mt-3 space-y-4">
                <MoverGroup label="Risers" tone="up" movers={data.heroRisers} kind="hero" />
                <MoverGroup label="Fallers" tone="down" movers={data.heroFallers} kind="hero" />
              </div>
            </div>
            <div>
              <h4 className="f-display text-[15px] font-semibold text-[var(--f-ink)]">Items</h4>
              <p className="mt-0.5 text-[11.5px] text-[var(--f-mute)]">Biggest win-rate swings</p>
              <div className="mt-3 space-y-4">
                <MoverGroup label="Risers" tone="up" movers={data.itemRisers} kind="item" />
                <MoverGroup label="Fallers" tone="down" movers={data.itemFallers} kind="item" />
              </div>
            </div>
          </div>

          <p className="mt-5 rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)] px-3.5 py-2.5 text-[11.5px] leading-relaxed text-[var(--f-dim)]">
            <span className="font-medium text-[var(--f-ink)]">Read with care:</span> this is a statistical snapshot of
            public ranked matches, not proof of causation. Item rows compare overall ranked win rate before and after the
            patch, and player experimentation right after a patch can skew early numbers.
          </p>
        </div>
      ) : null}
    </section>
  )
}

function MoverGroup({
  label,
  tone,
  movers,
  kind
}: {
  label: string
  tone: 'up' | 'down'
  movers: PatchMover[]
  kind: 'hero' | 'item'
}): ReactNode {
  return (
    <div>
      <p
        className={cn(
          'mb-2 flex items-center gap-1.5 text-[11.5px] font-medium',
          tone === 'up' ? 'text-[var(--f-win)]' : 'text-[var(--f-loss)]'
        )}
      >
        {tone === 'up' ? <TrendingUp className="size-3.5" aria-hidden /> : <TrendingDown className="size-3.5" aria-hidden />}
        {label}
      </p>
      {movers.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[var(--f-line)] px-3 py-3 text-[11.5px] text-[var(--f-mute)]">
          No {kind === 'hero' ? 'heroes' : 'items'} had enough games on both sides of this patch to compare.
        </p>
      ) : (
        <div className="divide-y divide-[var(--f-line)] border-y border-[var(--f-line)]">
          {movers.map((m) => (
            <MoverRow key={m.id} mover={m} kind={kind} />
          ))}
        </div>
      )}
    </div>
  )
}

function MoverRow({ mover, kind }: { mover: PatchMover; kind: 'hero' | 'item' }): ReactNode {
  const up = mover.delta >= 0
  return (
    <div className="flex items-center gap-3 py-2">
      {kind === 'hero' ? (
        <HeroAvatar src={mover.image} name={mover.name} hue={(mover.id * 47 + 13) % 360} size="sm" />
      ) : (
        <ItemImage src={mover.image} name={mover.name} className="size-8" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="f-display truncate text-[13px] font-semibold text-[var(--f-ink)]">{mover.name}</p>
          <span className={cn('f-num shrink-0 text-[12px] font-semibold', up ? 'text-[var(--f-win)]' : 'text-[var(--f-loss)]')}>
            {up ? '+' : '−'}
            {Math.abs(mover.delta).toFixed(1)} pp
          </span>
        </div>
        <div className="mt-0.5 flex items-center justify-between gap-2 text-[11.5px] text-[var(--f-mute)]">
          <span className="f-num inline-flex items-center gap-1">
            {mover.before.toFixed(1)}%
            <ArrowRight className="size-3 opacity-70" aria-hidden />
            <span className="text-[var(--f-ink)]">{mover.after.toFixed(1)}%</span>
          </span>
          <span className="f-num">{compactNumber(mover.matches)} games after</span>
        </div>
      </div>
    </div>
  )
}
