import type { ReactNode } from 'react'
import { RefreshCw, Swords, Users } from 'lucide-react'
import type { PlayerSocialEntry, PlayerSocialView } from '@shared/types'
import { MODE_LABELS, type ModeKey } from '@shared/types'
import { initials } from '@shared/format'
import { getPlayerSocial } from '@/lib/data'
import { useAsync } from '@/lib/hooks'
import { navigate } from '@/lib/router'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/Feedback'
import { FieldError } from '@/components/field'

function SocialRow({ entry, kind }: { entry: PlayerSocialEntry; kind: 'mate' | 'enemy' }): ReactNode {
  const strong = entry.winRate >= 50
  return (
    <li>
      <button
        type="button"
        onClick={() => navigate(`/players/${entry.accountId}`)}
        title={`Open ${entry.name}'s profile`}
        className="group flex w-full items-center gap-3 rounded-lg px-1.5 py-2.5 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--f-ink)_5%,transparent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--f-amber)]"
      >
        {entry.avatar ? (
          <img
            src={entry.avatar}
            alt=""
            loading="lazy"
            className="size-10 shrink-0 rounded-full border border-[var(--f-line)] object-cover"
            draggable={false}
          />
        ) : (
          <span className="f-num grid size-10 shrink-0 place-items-center rounded-full border border-[var(--f-line)] bg-[var(--f-ground)] text-[11px] font-bold text-[var(--f-dim)]">
            {initials(entry.name)}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="f-display truncate text-[13px] font-semibold text-[var(--f-ink)] group-hover:text-[var(--f-amber)]">
              {entry.name}
            </span>
            {entry.party && (
              <span className="f-num rounded border border-[var(--f-amber)]/40 bg-[var(--f-amber)]/10 px-1.5 text-[10px] font-semibold text-[var(--f-amber)]">
                Same party
              </span>
            )}
          </span>
          <span className="f-num mt-0.5 block text-[11px] text-[var(--f-mute)]">
            {entry.matches} {entry.matches === 1 ? 'match' : 'matches'} together · {entry.wins} {entry.wins === 1 ? 'win' : 'wins'} ·{' '}
            {entry.matches - entry.wins} {entry.matches - entry.wins === 1 ? 'loss' : 'losses'}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className={cn('f-num block text-[18px] leading-none font-bold', strong ? 'text-[var(--f-win)]' : 'text-[var(--f-loss)]')}>
            {entry.winRate.toFixed(1)}%
          </span>
          <span className="mt-0.5 block text-[10.5px] text-[var(--f-mute)]">
            {kind === 'enemy' ? 'win rate vs them' : 'win rate with them'}
          </span>
        </span>
      </button>
    </li>
  )
}

function SocialPanel({
  title,
  hint,
  entries,
  total,
  kind,
  loading
}: {
  title: string
  hint: string
  entries: PlayerSocialEntry[]
  total: number
  kind: 'mate' | 'enemy'
  loading: boolean
}): ReactNode {
  const Icon = kind === 'mate' ? Users : Swords
  return (
    <section className="f-panel p-4 sm:p-5" aria-label={title}>
      <div className="mb-2 flex items-start gap-2.5 border-b border-[var(--f-line)] pb-3">
        <Icon className={cn('mt-0.5 size-4 shrink-0', kind === 'mate' ? 'text-[var(--f-win)]' : 'text-[var(--f-loss)]')} aria-hidden />
        <div className="min-w-0">
          <h2 className="f-display text-[17px] leading-tight font-bold tracking-tight text-[var(--f-ink)]">{title}</h2>
          <p className="mt-0.5 text-[11.5px] text-[var(--f-mute)]">{hint}</p>
        </div>
        {total > 0 && (
          <span className="f-num ml-auto shrink-0 text-[11.5px] text-[var(--f-mute)]">
            {entries.length < total ? `Top ${entries.length} of ${total}` : `${total} total`}
          </span>
        )}
      </div>
      {loading && entries.length === 0 ? (
        <div className="space-y-2 py-1" aria-busy="true">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[var(--f-line)] px-4 py-6 text-center text-[11.5px] text-[var(--f-mute)]">
          {kind === 'mate'
            ? 'No teammates on record in this mode and window.'
            : 'No repeated opponents on record in this mode and window.'}
        </p>
      ) : (
        <ul className="divide-y divide-[var(--f-line)]">
          {entries.map((e) => (
            <SocialRow key={e.accountId} entry={e} kind={kind} />
          ))}
        </ul>
      )}
    </section>
  )
}

export function PlayerTeammatesTab({ accountId, mode }: { accountId: number; mode: ModeKey }): ReactNode {
  const social = useAsync(() => getPlayerSocial(accountId, mode), [accountId, mode], { keepPrevious: true })
  const data: PlayerSocialView | null = social.data

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <h2 className="f-display text-[20px] font-bold tracking-tight text-[var(--f-ink)]">Teammates and opponents.</h2>
          <p className="mt-1 max-w-[80ch] text-[12px] leading-relaxed text-[var(--f-dim)]">
            Players who shared a team with this account, and players faced on the enemy team, in {MODE_LABELS[mode]} matches from
            the last {data?.windowDays ?? 30} days. Win rate is how often this player won those shared matches.
          </p>
        </div>
        {social.loading && <span className="f-num text-[11.5px] text-[var(--f-mute)]">Loading teammate stats…</span>}
      </div>

      {social.error && !data ? (
        <FieldError message={social.error} onRetry={social.reload} />
      ) : (
        <>
          {social.error && data && (
            <div className="f-panel mb-4 flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[12px] text-[var(--f-dim)]" role="alert">
              <span>Refresh failed: {social.error}</span>
              <button type="button" onClick={social.reload} className="f-btn !h-8 !px-2.5 text-[12px]">
                <RefreshCw className="size-3.5" aria-hidden /> Try again
              </button>
            </div>
          )}
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <SocialPanel
              title="Played with"
              hint="Teammates in the last 30 days, most shared matches first"
              entries={data?.mates ?? []}
              total={data?.mateCount ?? 0}
              kind="mate"
              loading={social.loading}
            />
            <SocialPanel
              title="Played against"
              hint="Enemies in the last 30 days, most shared matches first"
              entries={data?.enemies ?? []}
              total={data?.enemyCount ?? 0}
              kind="enemy"
              loading={social.loading}
            />
          </div>
        </>
      )}
    </div>
  )
}
