import type { ReactNode } from 'react'
import { Check, Clock3, ExternalLink, Radio, RefreshCw, Star, TrendingDown, TrendingUp, X } from 'lucide-react'
import type { PlayerMatchRow, PlayerProfileView } from '@shared/types'
import { compactNumber, formatNumber, signed, timeAgo } from '@shared/format'
import { decodeRank } from '@shared/ranks'
import { invoke } from '@/lib/bridge'
import { cn } from '@/lib/utils'
import { RankCrest } from '@/components/RankCrest'
import { HeroImage } from '@/components/ui/HeroImage'

function hueOf(heroId: number): number {
  return (heroId * 47 + 13) % 360
}

export interface StreakInfo {
  kind: 'win' | 'loss'
  count: number
}

/** Current streak: consecutive results from the most recent match. */
export function currentStreak(matches: PlayerMatchRow[]): StreakInfo | null {
  const first = matches[0]
  if (!first || first.result === 'unknown') return null
  const kind = first.result
  let count = 0
  for (const m of matches) {
    if (m.result !== kind) break
    count++
  }
  return count > 0 ? { kind, count } : null
}

function Stat({ label, children }: { label: string; children: ReactNode }): ReactNode {
  return (
    <div className="rounded-lg border border-[var(--f-line)] bg-[color-mix(in_srgb,var(--f-panel)_76%,transparent)] px-3.5 py-3">
      <p className="f-kicker">{label}</p>
      <div className="mt-1.5">{children}</div>
    </div>
  )
}

export function PlayerBanner({
  data,
  isTracked,
  trackingBusy,
  onToggleTrack,
  onRefresh,
  refreshing,
  now,
  isFavorite = false,
  onToggleFavorite
}: {
  data: PlayerProfileView
  isTracked: boolean
  trackingBusy: boolean
  onToggleTrack: () => void
  onRefresh: () => void
  refreshing: boolean
  now: number
  isFavorite?: boolean
  onToggleFavorite?: () => void
}): ReactNode {
  const rank = decodeRank(data.rankBadge)
  const mostPlayed = data.heroStats[0] ?? null
  const strong = data.totals.winRate >= 50
  const streak = currentStreak(data.matches)
  const rankInfo = data.rank
  const lastRanked = rankInfo?.lastMatch ?? null

  return (
    <header className="f-panel relative overflow-hidden" aria-label="Player profile">
      {mostPlayed && (
        <div aria-hidden className="player-banner-art">
          <HeroImage
            src={mostPlayed.image}
            name={mostPlayed.name}
            hue={hueOf(mostPlayed.heroId)}
            loading="lazy"
            className="size-full object-cover object-top"
          />
        </div>
      )}

      <div className="relative z-10 p-5 sm:p-7">
        <div className="flex flex-col gap-6 xl:flex-row xl:items-start xl:justify-between xl:gap-8">
          {/* identity */}
          <div className="flex min-w-0 flex-1 flex-wrap items-start gap-4 sm:gap-5">
            {data.avatar ? (
              <img
                src={data.avatar}
                alt={`${data.name} avatar`}
                loading="lazy"
                className="size-[84px] shrink-0 rounded-2xl border border-[var(--f-line-2)] object-cover sm:size-[96px]"
                draggable={false}
              />
            ) : (
              <span className="f-display grid size-[84px] shrink-0 place-items-center rounded-2xl border border-[var(--f-line-2)] bg-[var(--f-panel)] text-[32px] font-bold text-[var(--f-amber)] sm:size-[96px]">
                {data.name.slice(0, 1).toUpperCase()}
              </span>
            )}

            <div className="min-w-0 flex-1 basis-[240px]">
              <div className="flex flex-wrap items-center gap-2">
                {isTracked && (
                  <span
                    role="status"
                    className="inline-flex h-6 items-center gap-1.5 rounded-md border border-[var(--f-amber)]/40 bg-[var(--f-amber)]/10 px-2 text-[11px] font-semibold text-[var(--f-amber)]"
                  >
                    <Radio className="size-3" aria-hidden /> Live tracking on
                  </span>
                )}
                <span className="f-num text-[11.5px] text-[var(--f-mute)]">Account {data.accountId}</span>
                {data.countryCode && <span className="f-num text-[11.5px] text-[var(--f-mute)]">{data.countryCode.toUpperCase()}</span>}
              </div>

              <h1 className="f-display mt-1.5 text-[32px] leading-[1.05] font-bold tracking-tight text-[var(--f-ink)] sm:text-[42px]">
                {data.name}
              </h1>

              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                <RankCrest badge={data.rankBadge} size="md" />
                {lastRanked && lastRanked.delta !== null && (
                  <span
                    className={cn(
                      'f-num inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11.5px] font-semibold',
                      lastRanked.delta >= 0
                        ? 'border-[var(--f-win)]/40 bg-[var(--f-win)]/10 text-[var(--f-win)]'
                        : 'border-[var(--f-loss)]/40 bg-[var(--f-loss)]/10 text-[var(--f-loss)]'
                    )}
                    title="Rank progress change from the latest ranked match"
                  >
                    {lastRanked.delta >= 0 ? <TrendingUp className="size-3.5" aria-hidden /> : <TrendingDown className="size-3.5" aria-hidden />}
                    {signed(lastRanked.delta, 0)} rank progress
                  </span>
                )}
              </div>

              {rankInfo && lastRanked ? (
                <div className="mt-2 max-w-[52ch] text-[11.5px] leading-relaxed text-[var(--f-mute)]">
                  <p className="f-num">
                    Last ranked match: progress{' '}
                    {lastRanked.initialProgress !== null && lastRanked.finalProgress !== null ? (
                      <>
                        {formatNumber(lastRanked.initialProgress)} →{' '}
                        <span className="font-semibold text-[var(--f-dim)]">{formatNumber(lastRanked.finalProgress)}</span>
                      </>
                    ) : lastRanked.finalProgress !== null ? (
                      formatNumber(lastRanked.finalProgress)
                    ) : (
                      'not reported'
                    )}
                    {' · '}
                    {timeAgo(lastRanked.startTime, now)}
                  </p>
                  {(lastRanked.calibrationGames !== null && lastRanked.calibrationGames > 0) ||
                  (lastRanked.demotionProtectionGames !== null && lastRanked.demotionProtectionGames > 0) ? (
                    <p className="f-num mt-0.5">
                      {lastRanked.calibrationGames !== null && lastRanked.calibrationGames > 0
                        ? `${lastRanked.calibrationGames} placement games left`
                        : ''}
                      {lastRanked.calibrationGames !== null &&
                      lastRanked.calibrationGames > 0 &&
                      lastRanked.demotionProtectionGames !== null &&
                      lastRanked.demotionProtectionGames > 0
                        ? ' · '
                        : ''}
                      {lastRanked.demotionProtectionGames !== null && lastRanked.demotionProtectionGames > 0
                        ? `${lastRanked.demotionProtectionGames} demotion protection games left`
                        : ''}
                    </p>
                  ) : null}
                </div>
              ) : rankInfo ? (
                <p className="mt-2 text-[11.5px] text-[var(--f-mute)]">
                  {rankInfo.label} · the rank endpoint reports no ranked match progress yet.
                </p>
              ) : (
                <p className="mt-2 text-[11.5px] text-[var(--f-mute)]">
                  Unranked, or the rank endpoint has no recent ranked match for this account.
                </p>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button type="button" onClick={onToggleTrack} disabled={trackingBusy} className="f-btn f-btn--primary">
                  {isTracked ? <Check className="size-3.5" aria-hidden /> : <Radio className="size-3.5" aria-hidden />}
                  {trackingBusy ? 'Working…' : isTracked ? 'Tracking, click to stop' : 'Track this player'}
                </button>
                {onToggleFavorite && (
                  <button
                    type="button"
                    onClick={onToggleFavorite}
                    aria-pressed={isFavorite}
                    className={cn('f-btn', isFavorite && 'border-[var(--f-amber)]/50 text-[var(--f-amber)]')}
                    title={isFavorite ? 'Remove from favorites' : 'Save to favorites'}
                  >
                    <Star className={cn('size-3.5', isFavorite && 'fill-current')} aria-hidden />
                    {isFavorite ? 'Saved' : 'Favorite'}
                  </button>
                )}
                <button type="button" onClick={() => invoke('shell:openSteamProfile', data.accountId)} className="f-btn">
                  <ExternalLink className="size-3.5" aria-hidden /> Steam profile
                </button>
                <button type="button" onClick={onRefresh} className="f-btn f-btn--quiet" aria-label="Refresh player profile">
                  <RefreshCw className={cn('size-3.5', refreshing && 'animate-spin')} aria-hidden /> Refresh
                </button>
              </div>
            </div>
          </div>

          {/* numbers */}
          <div className="grid w-full shrink-0 grid-cols-2 gap-2.5 sm:grid-cols-4 xl:w-[380px] xl:grid-cols-2">
            <Stat label="Win rate">
              <p className={cn('f-num text-[32px] leading-none font-bold', strong ? 'text-[var(--f-win)]' : 'text-[var(--f-loss)]')}>
                {data.totals.winRate.toFixed(1)}
                <span className="text-[17px] text-[var(--f-dim)]">%</span>
              </p>
              <p className="f-num mt-1.5 flex flex-wrap items-center gap-x-2 text-[11.5px] text-[var(--f-mute)]">
                <span className="inline-flex items-center gap-1 text-[var(--f-win)]">
                  <Check className="size-3" aria-hidden /> {data.totals.wins} wins
                </span>
                <span className="inline-flex items-center gap-1 text-[var(--f-loss)]">
                  <X className="size-3" aria-hidden /> {data.totals.losses} losses
                </span>
              </p>
            </Stat>

            <Stat label="Average KDA">
              <p className="f-num text-[32px] leading-none font-bold text-[var(--f-ink)]">{data.totals.kda.toFixed(2)}</p>
              <p className="mt-1.5 text-[11.5px] text-[var(--f-mute)]">Kills plus assists, divided by deaths</p>
            </Stat>

            <Stat label="Matches">
              <p className="f-num text-[32px] leading-none font-bold text-[var(--f-ink)]">{compactNumber(data.totals.matches)}</p>
              <p className="mt-1.5 text-[11.5px] text-[var(--f-mute)]">
                Public matches on record{data.matches.length < data.totals.matches ? `, ${data.matches.length} loaded` : ''}
              </p>
            </Stat>

            <Stat label="Current streak">
              {streak ? (
                <p
                  className={cn(
                    'f-num flex items-baseline gap-2 leading-none',
                    streak.kind === 'win' ? 'text-[var(--f-win)]' : 'text-[var(--f-loss)]'
                  )}
                >
                  <span className="text-[32px] font-bold">{streak.count}</span>
                  <span className="text-[13px] font-semibold">
                    {streak.kind === 'win'
                      ? streak.count === 1
                        ? 'Win in a row'
                        : 'Wins in a row'
                      : streak.count === 1
                        ? 'Loss in a row'
                        : 'Losses in a row'}
                  </span>
                </p>
              ) : (
                <p className="f-num text-[32px] leading-none font-bold text-[var(--f-mute)]">—</p>
              )}
              <p className="mt-1.5 text-[11.5px] text-[var(--f-mute)]">
                {streak ? `Latest result: ${streak.kind === 'win' ? 'Win' : 'Loss'}` : 'No decided match on record yet'}
              </p>
            </Stat>
          </div>
        </div>
      </div>

      <div className="relative z-10 flex flex-wrap items-center justify-between gap-x-5 gap-y-1.5 border-t border-[var(--f-line)] bg-[color-mix(in_srgb,var(--f-panel)_70%,transparent)] px-5 py-3 text-[11.5px] text-[var(--f-mute)] sm:px-7">
        <span>
          {mostPlayed ? (
            <>
              Most played hero: <span className="font-medium text-[var(--f-ink)]">{mostPlayed.name}</span> · {mostPlayed.matches}{' '}
              matches · {mostPlayed.winRate.toFixed(1)}% win rate
            </>
          ) : (
            'No hero data yet'
          )}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Clock3 className="size-3.5" aria-hidden /> Updated {timeAgo(data.fetchedAt, now)} · {rank.label}
        </span>
      </div>
    </header>
  )
}
