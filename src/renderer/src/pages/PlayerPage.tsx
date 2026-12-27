import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'motion/react'
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Clock3,
  ExternalLink,
  Flame,
  History,
  Lock,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  Swords,
  Target,
  Trophy,
  Users,
  X
} from 'lucide-react'
import type { MatchDetailView, PlayerHeroStat, PlayerMatchRow, PlayerProfileView } from '@shared/types'
import { compactNumber, formatDateTime, formatDuration, timeAgo } from '@shared/format'
import { decodeRank } from '@shared/ranks'
import { invoke } from '@/lib/bridge'
import { getMatchDetail, getPlayerProfile } from '@/lib/data'
import { useAsync } from '@/lib/hooks'
import { navigate } from '@/lib/router'
import { useAtlas } from '@/state/AtlasContext'
import { cn, EASE_OUT } from '@/lib/utils'
import { RankCrest } from '@/components/RankCrest'
import { Badge } from '@/components/ui/Badge'
import { ItemImage, HeroAvatar } from '@/components/ui/HeroImage'
import { Skeleton } from '@/components/ui/Feedback'
import { useToast } from '@/components/ui/Toast'

function hueOf(heroId: number): number {
  return (heroId * 47 + 13) % 360
}

const STALE_AFTER_MS = 10 * 60 * 1000
const PRIVATE_PATTERN = /private|not public|hidden|forbidden|403/i
const BODY = 'text-[13px] leading-relaxed text-[var(--f-dim)]'

export function PlayerPage({ accountId }: { accountId: number }): ReactNode {
  const { settings, setAccount, clearAccount } = useAtlas()
  const toast = useToast()
  const profile = useAsync(() => getPlayerProfile(accountId), [accountId])
  const [trackingBusy, setTrackingBusy] = useState(false)
  const [selectedMatch, setSelectedMatch] = useState<PlayerMatchRow | null>(null)
  const [matchLimit, setMatchLimit] = useState(15)
  const [heroLimit, setHeroLimit] = useState(10)
  const [now, setNow] = useState(() => Date.now())

  const isTracked = settings.accountId === accountId
  const data = profile.data

  useEffect(() => {
    setMatchLimit(15)
    setHeroLimit(10)
    setSelectedMatch(null)
  }, [accountId])

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])

  const track = async (): Promise<void> => {
    setTrackingBusy(true)
    const res = await setAccount(accountId)
    setTrackingBusy(false)
    if (res.ok) {
      toast.success(`Now tracking ${data?.name ?? 'player'}`, 'The live overlay will appear automatically when a match goes live.')
    } else {
      toast.error('Could not track player', res.error)
    }
  }

  const stopTracking = async (): Promise<void> => {
    setTrackingBusy(true)
    await clearAccount()
    setTrackingBusy(false)
    toast.info('Stopped tracking', 'Atlas will no longer poll the live feed for this account.')
  }

  const backRow = (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
      <button
        onClick={() => navigate('/find')}
        className="f-link -ml-1 inline-flex h-8 items-center gap-1.5 px-2 text-[12px] font-medium"
      >
        <ArrowLeft className="size-3.5" aria-hidden /> Player lookup
      </button>
      <button onClick={profile.reload} className="f-icon-btn" title="Refresh player profile" aria-label="Refresh player profile">
        <RefreshCw className={cn('size-3.5', profile.loading && 'animate-spin')} aria-hidden />
      </button>
    </div>
  )

  if (profile.error && !data) {
    const isPrivate = PRIVATE_PATTERN.test(profile.error)
    return (
      <div className="field">
        {backRow}
        <section className="f-panel px-5 py-8 text-center sm:px-8" aria-live="polite">
          <span className="mx-auto flex size-10 items-center justify-center rounded-lg border border-[var(--f-line)] text-[var(--f-dim)]">
            {isPrivate ? <Lock className="size-4" aria-hidden /> : <Swords className="size-4" aria-hidden />}
          </span>
          <h1 className="f-display mt-4 text-[22px] font-semibold tracking-tight text-[var(--f-ink)]">
            {isPrivate ? 'This profile is private.' : 'Could not load this profile.'}
          </h1>
          <p className={cn(BODY, 'mx-auto mt-2 max-w-[46ch]')}>
            {isPrivate
              ? 'Steam or the Deadlock API does not share this account’s match history. Set the Steam profile and game details to public, then try again.'
              : profile.error}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <button onClick={profile.reload} className="f-btn f-btn--primary">
              <RefreshCw className="size-3.5" aria-hidden /> Try again
            </button>
            <button onClick={() => navigate('/find')} className="f-btn">
              <Search className="size-3.5" aria-hidden /> Look up another player
            </button>
          </div>
          <p className="mt-5 text-[11.5px] text-[var(--f-mute)]">Source: deadlock-api.com player history and Steam public profile.</p>
        </section>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="field" aria-busy="true" aria-label="Loading player profile">
        {backRow}
        <div className="flex items-start gap-5">
          <Skeleton className="size-[84px] rounded-xl" />
          <div className="flex-1 space-y-3">
            <Skeleton className="h-3.5 w-32 rounded-md" />
            <Skeleton className="h-10 w-64 rounded-lg" />
            <Skeleton className="h-4 w-44 rounded-md" />
          </div>
        </div>
        <div className="mt-7 grid gap-4 border-t border-[var(--f-line)] pt-6 lg:grid-cols-2">
          <Skeleton className="h-[132px] rounded-[10px]" />
          <Skeleton className="h-[132px] rounded-[10px]" />
        </div>
        <Skeleton className="mt-6 h-[300px] rounded-[10px]" />
        <Skeleton className="mt-4 h-[220px] rounded-[10px]" />
      </div>
    )
  }

  const rank = decodeRank(data.rankBadge)
  const shownMatches = data.matches.slice(0, matchLimit)
  const shownHeroes = data.heroStats.slice(0, heroLimit)
  const decided = data.totals.wins + data.totals.losses
  const winShare = decided > 0 ? (data.totals.wins / decided) * 100 : 0
  const lossShare = decided > 0 ? (data.totals.losses / decided) * 100 : 0
  const ageMs = Math.max(0, now - data.fetchedAt)
  const stale = ageMs >= STALE_AFTER_MS

  // KDA per match over the most recent matches, oldest first, for the trend line.
  const trend = [...data.matches.slice(0, 14)].reverse().map((m) => (m.kills + m.assists) / Math.max(1, m.deaths))

  return (
    <div className="field">
      {backRow}

      {/* ---------------------------------------------------------- profile head */}
      <header className="border-b border-[var(--f-line)] pb-8 lg:pb-10 relative overflow-hidden">
        {/* Hero banner accent */}
        <div className="absolute inset-0 -z-10 bg-[color-mix(in_srgb,var(--f-amber)_6%,transparent)] rounded-[2xl] translate-x-[-10%] translate-y-[-10%] opacity-0 animate-[bounce_3s_ease-in-out_infinite]" />

        <div className="z-10 flex flex-wrap items-start gap-x-8 gap-y-8">
          {data.avatar ? (
            <img
              src={data.avatar}
              alt={`${data.name} avatar`}
              className="size-[100px] shrink-0 rounded-xl border border-[var(--f-line-2)] object-cover shadow-[0_0_0_4px_color-mix(in_srgb,var(--f-amber)_20%)]"
              draggable={false}
            />
          ) : (
            <span className="f-display grid size-[100px] shrink-0 place-items-center rounded-xl border border-[var(--f-line-2)] bg-[var(--f-panel)] text-[36px] font-bold text-[var(--f-amber)] shadow-[0_0_0_4px_color-mix(in_srgb,var(--f-amber)_20%)]">
              {data.name.slice(0, 1).toUpperCase()}
            </span>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {isTracked && (
                <span
                  role="status"
                  className="inline-flex h-6 items-center gap-1.5 rounded-md border border-[var(--f-amber)]/40 bg-[var(--f-amber)]/10 px-2 text-[11px] font-semibold text-[var(--f-amber)]"
                >
                  <Radio className="size-3" aria-hidden /> Live tracking on
                </span>
              )}
              <span className="f-num">Account {data.accountId}</span>
              {data.countryCode && <span>{data.countryCode.toUpperCase()}</span>}
            </div>
            <h1 className="f-display mt-2 text-[36px] leading-[1.1] font-bold tracking-tight text-[var(--f-ink)] sm:text-[48px]">
              {data.name}
            </h1>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
              {isTracked ? (
                <button onClick={() => void stopTracking()} disabled={trackingBusy} className="f-btn f-btn--primary">
                  <Check className="size-3.5" aria-hidden /> {trackingBusy ? 'Stopping…' : 'Tracking, click to stop'}
                </button>
              ) : (
                <button onClick={() => void track()} disabled={trackingBusy} className="f-btn f-btn--primary">
                  <Radio className="size-3.5" aria-hidden /> {trackingBusy ? 'Starting…' : 'Track this player'}
                </button>
              )}
              <button onClick={() => invoke('shell:openSteamProfile', data.accountId)} className="f-btn">
                <ExternalLink className="size-3.5" aria-hidden /> Steam profile
              </button>
              <button onClick={() => navigate('/find')} className="f-btn f-btn--quiet">
                <Search className="size-3.5" aria-hidden /> Look up another
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* ------------------------------------------------------------- summary */}
      <section className="mt-8 lg:mt-12 grid gap-0 lg:grid-cols-2" aria-label="Player summary">
        <div className="min-w-0 lg:pr-10">
          <p className="f-kicker">Win rate</p>
          <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-2">
            <p className="f-display f-num text-[64px] leading-none font-bold text-[var(--f-ink)] sm:text-[80px]">
              {data.totals.winRate.toFixed(1)}
              <span className="ml-1 text-[30px] font-semibold text-[var(--f-dim)]">%</span>
            </p>
            <div className="pb-2">
              <p className="f-num flex items-center gap-1.5 text-[14px] font-semibold">
                <span className="inline-flex items-center gap-1 text-[var(--f-win)]">
                  <Check className="size-3.5" aria-hidden /> {data.totals.wins} wins
                </span>
                <span className="text-[var(--f-mute)]" aria-hidden>
                  /
                </span>
                <span className="inline-flex items-center gap-1 text-[var(--f-loss)]">
                  <X className="size-3.5" aria-hidden /> {data.totals.losses} losses
                </span>
              </p>
              <p className="mt-1.5 text-[12px] text-[var(--f-mute)]">{data.totals.matches} matches on record</p>
            </div>
          </div>
          <div
            className="mt-6 flex h-2 w-full max-w-[400px] overflow-hidden rounded-full bg-[var(--f-line)]"
            role="img"
            aria-label={`${data.totals.wins} wins and ${data.totals.losses} losses`}
          >
            <span className="block h-full bg-[var(--f-win)]" style={{ width: `${winShare}%` }} />
            <span className="block h-full bg-[var(--f-loss)]" style={{ width: `${lossShare}%` }} />
          </div>
        </div>

        <div className="mt-8 border-t border-[var(--f-line)] pt-6 lg:mt-0 lg:border-t-0 lg:border-l lg:pl-8">
          <div className="flex items-baseline justify-between gap-3">
            <p className="f-kicker">KDA trend</p>
            <p className="f-num text-[12px] text-[var(--f-mute)]">
              {trend.length >= 2 ? `last ${trend.length} matches` : 'not enough matches yet'}
            </p>
          </div>
          <KdaSparkline values={trend} />
          <p className="mt-3 text-[12px] text-[var(--f-dim)]">
            Overall KDA <span className="f-num font-semibold text-[var(--f-ink)]">{data.totals.kda.toFixed(2)}</span>
            {trend.length >= 2 && (
              <>
                {' '}
                <span className="text-[var(--f-mute)]">
                  (kills plus assists, divided by deaths, per match)
                </span>
              </>
            )}
          </p>
        </div>
      </section>

      {/* -------------------------------------------------------- recent matches */}
      <section className="mt-10 lg:mt-14" aria-labelledby="field-matches-head">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <h2 id="field-matches-head" className="f-display text-[22px] font-semibold tracking-tight text-[var(--f-ink)]">
              Recent matches
            </h2>
            <p className="mt-1 text-[12px] text-[var(--f-dim)]">Most recent first. Select a row for the full scoreboard.</p>
          </div>
          <p className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--f-mute)]">
            <History className="size-3.5" aria-hidden /> {data.matches.length} loaded
          </p>
        </div>

        {data.matches.length === 0 ? (
          <div className="f-panel mt-8 px-8 py-12 text-center">
            <span className="mx-auto flex size-10 items-center justify-center rounded-lg border border-[var(--f-line)] text-[var(--f-dim)]">
              <Swords className="size-4" aria-hidden />
            </span>
            <p className="f-display mt-3 text-[18px] font-semibold text-[var(--f-ink)]">No public matches on record</p>
            <p className="mx-auto mt-1 max-w-[52ch] text-[12px] leading-relaxed text-[var(--f-dim)]">
              This account has no public match history yet. New matches appear here after the game ends.
            </p>
          </div>
        ) : (
          <>
            <div className="f-panel mt-6 overflow-hidden">
              <table className="field-table">
                <caption className="sr-only">Recent matches, most recent first</caption>
                <thead>
                  <tr className="border-b border-[var(--f-line)]">
                    <th scope="col" className="w-[100px] py-3 pr-4 pl-6">
                      Result
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Hero
                    </th>
                    <th scope="col" className="w-[120px] px-4 py-3 text-right">
                      K / D / A
                    </th>
                    <th scope="col" className="hidden w-[120px] px-4 py-3 text-right md:table-cell">
                      Souls
                    </th>
                    <th scope="col" className="hidden w-[120px] px-4 py-3 text-right md:table-cell">
                      Duration
                    </th>
                    <th scope="col" className="hidden w-[140px] py-3 pr-6 text-right lg:table-cell">
                      Played
                    </th>
                    <th scope="col" className="hidden w-10 pr-4 md:table-cell">
                      <span className="sr-only">Open details</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shownMatches.map((row) => (
                    <MatchTableRow key={row.matchId} row={row} onOpen={() => setSelectedMatch(row)} />
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12px] text-[var(--f-mute)]">
                Showing {shownMatches.length} of {data.matches.length} matches.
              </p>
              {shownMatches.length < data.matches.length && (
                <button onClick={() => setMatchLimit((n) => n + 20)} className="f-btn">
                  Show 20 more
                </button>
              )}
            </div>
          </>
        )}
      </section>

      {/* --------------------------------------------------------------- hero pool */}
      <section className="mt-12 lg:mt-16" aria-labelledby="field-heroes-head">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <h2 id="field-heroes-head" className="f-display text-[22px] font-semibold tracking-tight text-[var(--f-ink)]">
              Hero pool
            </h2>
            <p className="mt-1 text-[12px] text-[var(--f-dim)]">Most played heroes and their results. Select a hero to open its page.</p>
          </div>
        </div>

        {data.heroStats.length === 0 ? (
          <div className="f-panel mt-8 px-8 py-12 text-center">
            <span className="mx-auto flex size-10 items-center justify-center rounded-lg border border-[var(--f-line)] text-[var(--f-dim)]">
              <Users className="size-4" aria-hidden />
            </span>
            <p className="f-display mt-3 text-[18px] font-semibold text-[var(--f-ink)]">No hero stats yet</p>
            <p className="mx-auto mt-1 max-w-[52ch] text-[12px] leading-relaxed text-[var(--f-dim)]">
              Hero statistics appear once enough public matches are recorded for this account.
            </p>
          </div>
        ) : (
          <>
            <div className="f-panel mt-6 overflow-hidden">
              <table className="field-table">
                <caption className="sr-only">Most played heroes</caption>
                <thead>
                  <tr className="border-b border-[var(--f-line)]">
                    <th scope="col" className="px-6 py-3">
                      Hero
                    </th>
                    <th scope="col" className="w-[100px] px-4 py-3 text-right">
                      Games
                    </th>
                    <th scope="col" className="w-[180px] px-4 py-3 text-right">
                      Win rate
                    </th>
                    <th scope="col" className="hidden w-[100px] px-4 py-3 text-right sm:table-cell">
                      KDA
                    </th>
                    <th scope="col" className="w-10 pr-4">
                      <span className="sr-only">Open hero page</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shownHeroes.map((h) => (
                    <HeroPoolRow key={h.heroId} hero={h} />
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12px] text-[var(--f-mute)]">
                Aggregated across all modes from {data.totals.matches} public matches. Last updated {timeAgo(data.fetchedAt)}.
              </p>
              {data.heroStats.length > 10 && (
                <button
                  onClick={() => setHeroLimit((n) => (n >= data.heroStats.length ? 10 : n + 20))}
                  className="f-btn"
                >
                  {heroLimit >= data.heroStats.length ? 'Show fewer' : `Show all ${data.heroStats.length} heroes`}
                </button>
              )}
            </div>
          </>
        )}
      </section>

      {selectedMatch && (
        <MatchDetailModal row={selectedMatch} accountId={accountId} onClose={() => setSelectedMatch(null)} />
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ pieces */

function KdaSparkline({ values }: { values: number[] }): ReactNode {
  if (values.length < 2) {
    return (
      <p className="mt-4 text-[12px] text-[var(--f-mute)]">Play at least two public matches to see a KDA trend.</p>
    )
  }
  const width = 260
  const height = 52
  const top = 8
  const bottom = height - 4
  const max = Math.max(3, ...values)
  const step = (width - 8) / (values.length - 1)
  const points = values.map((v, i) => {
    const x = 4 + i * step
    const y = bottom - (Math.min(v, max) / max) * (bottom - top)
    return { x, y }
  })
  const last = points[points.length - 1]
  const first = values[0]
  const newest = values[values.length - 1]
  return (
    <svg
      className="mt-4 block h-auto w-full max-w-[360px]"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`KDA trend over the last ${values.length} matches: from ${first.toFixed(2)} to ${newest.toFixed(2)}, peak ${max.toFixed(2)}.`}
    >
      <line x1="4" y1={bottom} x2={width - 4} y2={bottom} stroke="var(--f-line)" strokeWidth="1" />
      <path d={points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')} fill="none" stroke="var(--f-amber)" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last.x} cy={last.y} r="3" fill="var(--f-amber)" />
    </svg>
  )
}

function MatchTableRow({ row, onOpen }: { row: PlayerMatchRow; onOpen: () => void }): ReactNode {
  const outcome =
    row.result === 'win' ? (
      <span className="f-num inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--f-win)]">
        <Check className="size-3.5" aria-hidden /> Win
      </span>
    ) : row.result === 'loss' ? (
      <span className="f-num inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--f-loss)]">
        <X className="size-3.5" aria-hidden /> Loss
      </span>
    ) : (
      <span className="f-num text-[12px] font-semibold text-[var(--f-dim)]">No result</span>
    )
  const resultWord = row.result === 'win' ? 'win' : row.result === 'loss' ? 'loss' : 'result unknown'

  return (
    <tr className="field-row">
      <td className="py-3 pr-4 pl-6 whitespace-nowrap">{outcome}</td>
      <td className="px-4 py-3">
        <div className="flex min-w-0 items-center gap-3.5">
          <HeroAvatar src={row.heroImage} name={row.heroName} hue={hueOf(row.heroId)} size="sm" />
          <div className="min-w-0">
            <p className="f-display truncate text-[14px] font-semibold text-[var(--f-ink)]">{row.heroName}</p>
            <p className="f-num text-[12px] text-[var(--f-mute)] md:normal-case">
              {row.modeLabel}, {compactNumber(row.netWorth)} souls, {formatDuration(row.durationS)}
            </p>
            <p className="hidden text-[12px] text-[var(--f-mute)] md:block">
              {row.modeLabel}
              {row.mode === 'ranked' && row.rankedDelta !== null && (
                <span className={cn('f-num ml-1.5 font-semibold', row.rankedDelta >= 0 ? 'text-[var(--f-win)]' : 'text-[var(--f-loss)]')}>
                  {row.rankedDelta >= 0 ? '+' : ''}
                  {row.rankedDelta}
                </span>
              )}
              <span className="lg:hidden">, {timeAgo(row.startTime)}</span>
            </p>
          </div>
        </div>
        <button
          type="button"
          className="field-row-hit"
          onClick={onOpen}
          aria-label={`Open match details: ${row.heroName}, ${resultWord}, ${row.modeLabel}, ${row.kills} kills, ${row.deaths} deaths, ${row.assists} assists, ${compactNumber(row.netWorth)} souls, ${formatDuration(row.durationS)}, ${timeAgo(row.startTime)}`}
        />
      </td>
      <td className="f-num px-4 py-3 text-right text-[13px] whitespace-nowrap text-[var(--f-ink)]">
        {row.kills}/{row.deaths}/{row.assists}
      </td>
      <td className="hidden px-4 py-3 text-right text-[12px] whitespace-nowrap text-[var(--f-dim)] md:table-cell">
        {compactNumber(row.netWorth)}
      </td>
      <td className="hidden px-4 py-3 text-right text-[12px] whitespace-nowrap text-[var(--f-dim)] md:table-cell">
        {formatDuration(row.durationS)}
      </td>
      <td className="hidden py-3 pr-6 text-right text-[11.5px] whitespace-nowrap text-[var(--f-mute)] lg:table-cell">
        {timeAgo(row.startTime)}
      </td>
      <td className="hidden pr-4 text-right md:table-cell">
        <ChevronRight className="ml-auto size-3.5 text-[var(--f-mute)]" aria-hidden />
      </td>
    </tr>
  )
}

function HeroPoolRow({ hero }: { hero: PlayerHeroStat }): ReactNode {
  const strong = hero.winRate >= 50
  return (
    <tr className="field-row">
      <td className="py-3 pr-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <HeroAvatar src={hero.image} name={hero.name} hue={hueOf(hero.heroId)} size="sm" />
          <span className="f-display truncate text-[14px] font-semibold text-[var(--f-ink)]">{hero.name}</span>
        </div>
        <button
          type="button"
          className="field-row-hit"
          onClick={() => navigate(`/heroes/${hero.heroId}`)}
          aria-label={`Open ${hero.name} hero page. ${hero.matches} games, ${hero.winRate.toFixed(1)} percent win rate, ${hero.kda.toFixed(2)} KDA.`}
        />
      </td>
      <td className="f-num px-4 py-3 text-right text-[13px] whitespace-nowrap text-[var(--f-ink)]">{hero.matches}</td>
      <td className="py-3 pr-2">
        <div className="flex items-center justify-end gap-3.5">
          <span className="hidden h-1 w-[80px] overflow-hidden rounded-full bg-[var(--f-line)] sm:block" aria-hidden>
            <span
              className={cn('block h-full rounded-full', strong ? 'bg-[var(--f-win)]' : 'bg-[var(--f-loss)]')}
              style={{ width: `${Math.min(100, Math.max(0, hero.winRate))}%` }}
            />
          </span>
          <span
            className={cn(
              'f-num w-[64px] text-right text-[13px] font-semibold whitespace-nowrap',
              strong ? 'text-[var(--f-win)]' : 'text-[var(--f-loss)]'
            )}
          >
            {hero.winRate.toFixed(1)}%
          </span>
        </div>
      </td>
      <td className="hidden px-4 py-3 text-right text-[12px] whitespace-nowrap text-[var(--f-dim)] sm:table-cell">
        {hero.kda.toFixed(2)}
      </td>
      <td className="pr-4 text-right">
        <ChevronRight className="ml-auto size-3.5 text-[var(--f-mute)]" aria-hidden />
      </td>
    </tr>
  )
}

/* ------------------------------------------------------------- match dialog */

function MatchDetailModal({
  row,
  accountId,
  onClose
}: {
  row: PlayerMatchRow
  accountId: number
  onClose: () => void
}): ReactNode {
  const detail = useAsync(() => getMatchDetail(row.matchId), [row.matchId])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const data = detail.data

  return createPortal(
    <motion.div
      className="field fixed inset-0 z-[105] flex items-start justify-center overflow-y-auto p-6 pt-[8vh]"
      style={{ background: 'color-mix(in srgb, var(--f-ground) 88%, transparent)' }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.18 }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: EASE_OUT }}
        className="relative mb-10 w-full max-w-[1000px] overflow-hidden rounded-2xl border border-[var(--f-line-2)] bg-[var(--f-panel)]"
        role="dialog"
        aria-modal="true"
        aria-label={`Match ${row.matchId} scoreboard`}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-[var(--f-line)] bg-[var(--f-panel)] px-8 py-5 sm:px-10">
          <div className="min-w-0">
            <h2 className="f-display flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[24px] font-bold tracking-tight text-[var(--f-ink)]">
              Match <span className="f-num">#{row.matchId}</span>
            </h2>
            <p className="mt-2 text-[13px] text-[var(--f-dim)]">
              {row.heroName}, {row.modeLabel}, {formatDateTime(row.startTime)}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {data && (
              <Badge tone="neutral" className="f-num hidden sm:inline-flex">
                <Clock3 className="size-3" aria-hidden /> {formatDuration(data.durationS)}
              </Badge>
            )}
            <button onClick={onClose} className="f-icon-btn" aria-label="Close scoreboard">
              <X className="size-4" aria-hidden />
            </button>
          </div>
        </div>

        <div className="p-8 sm:p-10">
          {detail.loading && !data ? (
            <div className="grid gap-6 lg:grid-cols-2">
              {[0, 1].map((col) => (
                <div key={col} className="space-y-3">
                  <Skeleton className="h-12 w-full rounded-2xl" />
                  {Array.from({ length: 6 }).map((_, i) => (
                    <Skeleton key={i} className="h-[80px] rounded-2xl" />
                  ))}
                </div>
              ))}
            </div>
          ) : detail.error && !data ? (
            <div className="flex flex-col items-center gap-3 py-8 text-center" role="alert">
              <p className="f-display text-[18px] font-semibold text-[var(--f-ink)]">Scoreboard unavailable</p>
              <p className="max-w-lg text-[14px] leading-relaxed text-[var(--f-dim)]">{detail.error}</p>
              <button onClick={detail.reload} className="f-btn mt-2">
                <RefreshCw className="size-3.5" aria-hidden /> Try again
              </button>
            </div>
          ) : data ? (
            <Scoreboard detail={data} accountId={accountId} />
          ) : null}
        </div>
      </motion.div>
    </motion.div>,
    document.body
  )
}

function Scoreboard({ detail, accountId }: { detail: MatchDetailView; accountId: number }): ReactNode {
  return (
    <div>
      <div className="grid gap-6 lg:grid-cols-2">
        {[0, 1].map((team) => {
          const players = detail.players.filter((p) => p.team === team)
          const won = detail.winningTeam === team
          return (
            <div key={team} className="overflow-hidden rounded-2xl border border-[var(--f-line)] bg-[var(--f-ground)]">
              <div className="flex items-center justify-between gap-3 border-b border-[var(--f-line)] px-5 py-3 sm:px-8">
                <div className="min-w-0">
                  <p className="f-display text-[14px] font-semibold text-[var(--f-ink)]">
                    Team {team + 1}
                    {detail.winningTeam === null ? '' : won ? ', victory' : ', defeat'}
                  </p>
                  <p className="f-num mt-0.5 text-[12px] text-[var(--f-mute)]">
                    {compactNumber(detail.teamNetWorth[team as 0 | 1])} souls, {detail.teamKills[team as 0 | 1]} kills
                  </p>
                </div>
                {won && (
                  <span className="f-num inline-flex items-center gap-1 rounded-md border border-[var(--f-amber)]/40 bg-[var(--f-amber)]/10 px-2 py-0.5 text-[12px] font-semibold text-[var(--f-amber)]">
                    <Trophy className="size-3" aria-hidden /> Win
                  </span>
                )}
              </div>
              <div className="divide-y divide-[var(--f-line)]">
                {players.length === 0 ? (
                  <p className="px-5 py-6 text-center text-[13px] text-[var(--f-dim)]">No player data for this team.</p>
                ) : (
                  players.map((p) => {
                    const isMe = p.accountId === accountId
                    return (
                      <div key={`${p.accountId}-${p.heroId}`} className={cn('px-5 py-3', isMe && 'bg-[var(--f-amber)]/[0.06]')}>
                        <div className="flex items-center gap-3.5">
                          <HeroAvatar src={p.heroImage} name={p.heroName} hue={hueOf(p.heroId)} size="sm" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <p className="f-display truncate text-[14px] font-semibold text-[var(--f-ink)]">{p.heroName}</p>
                              {isMe && (
                                <span className="rounded border border-[var(--f-amber)]/40 px-2 text-[11px] font-semibold text-[var(--f-amber)]">
                                  You
                                </span>
                              )}
                            </div>
                            <p className="truncate text-[12px] text-[var(--f-mute)]">{p.name}</p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="f-num text-[13px] font-semibold text-[var(--f-ink)]">
                              {p.kills}/{p.deaths}/{p.assists}
                            </p>
                            <p className="f-num text-[12px] text-[var(--f-mute)]">
                              {compactNumber(p.netWorth)} souls, level {p.level}
                            </p>
                          </div>
                        </div>
                        {p.items.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-2 pl-[56px]">
                            {p.items.slice(0, 12).map((it, idx) => (
                              <ItemImage
                                key={`${it.id}-${idx}`}
                                src={it.image}
                                name={`${it.name}${it.sold ? ' (sold)' : ''}`}
                                className={cn('size-7 border border-[var(--f-line)] bg-[var(--f-ground)] p-0.5', it.sold && 'opacity-40 grayscale')}
                              />
                            ))}
                            {p.items.length > 12 && (
                              <span className="f-num grid size-7 place-items-center rounded-md border border-[var(--f-line)] text-[11px] text-[var(--f-mute)]">
                                +{p.items.length - 12}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          )
        })}
      </div>
      <p className="f-num mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[12px] text-[var(--f-mute)]">
        <span className="inline-flex items-center gap-1.5">
          <Clock3 className="size-3" aria-hidden /> {formatDateTime(detail.startTime)}
        </span>
        <span>{formatDuration(detail.durationS)}</span>
        <span>{detail.modeLabel}</span>
      </p>
    </div>
  )
}