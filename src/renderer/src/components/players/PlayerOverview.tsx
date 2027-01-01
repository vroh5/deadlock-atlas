import { useMemo, type ReactNode } from 'react'
import { Activity, ChevronRight, Swords, TrendingDown, TrendingUp, Users } from 'lucide-react'
import type { PlayerMatchRow, PlayerProfileView } from '@shared/types'
import { MODE_LABELS, type ModeKey } from '@shared/types'
import { compactNumber, formatNumber, signed } from '@shared/format'
import { decodeRank } from '@shared/ranks'
import { navigate } from '@/lib/router'
import { cn } from '@/lib/utils'
import { HeroImage } from '@/components/ui/HeroImage'
import { FieldEmpty } from '@/components/field'
import { LineChart } from './charts'
import { MatchList } from './MatchList'

function hueOf(heroId: number): number {
  return (heroId * 47 + 13) % 360
}

interface WindowStats {
  matches: number
  wins: number
  losses: number
  winRate: number
  kda: number
  soulsPerMin: number | null
}

function windowStats(rows: PlayerMatchRow[]): WindowStats {
  let wins = 0
  let losses = 0
  let k = 0
  let d = 0
  let a = 0
  let netWorth = 0
  let duration = 0
  for (const m of rows) {
    if (m.result === 'win') wins++
    else if (m.result === 'loss') losses++
    k += m.kills
    d += m.deaths
    a += m.assists
    netWorth += m.netWorth
    duration += m.durationS
  }
  return {
    matches: rows.length,
    wins,
    losses,
    winRate: wins + losses > 0 ? (wins / (wins + losses)) * 100 : 0,
    kda: (k + a) / Math.max(1, d),
    soulsPerMin: duration > 0 ? (netWorth / duration) * 60 : null
  }
}

function RankChart({ rows }: { rows: PlayerMatchRow[] }): ReactNode {
  const ranked = useMemo(
    () =>
      rows
        .filter((m) => m.mode === 'ranked' && m.rankedBadge !== null && m.rankedBadge > 0)
        .slice()
        .reverse(),
    [rows]
  )
  if (ranked.length < 2) {
    return (
      <p className="mt-3 flex items-start gap-2 text-[12px] leading-relaxed text-[var(--f-mute)]">
        <Swords className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        Play at least 2 ranked matches in the last 30 days to see a rank chart.
      </p>
    )
  }
  const badges = ranked.map((m) => m.rankedBadge as number)
  const minBadge = Math.min(...badges)
  const maxBadge = Math.max(...badges)
  const low = Math.max(1, minBadge - 1)
  const high = maxBadge + 1
  const ticks = [...new Set([low, Math.round((low + high) / 2), high])].sort((a, b) => a - b)
  const first = decodeRank(badges[0]).label
  const last = decodeRank(badges[badges.length - 1]).label
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="f-display text-[16px] font-bold text-[var(--f-ink)]">{last}</p>
        <p className="f-num text-[11.5px] text-[var(--f-mute)]">
          {first} → {last} over {ranked.length} ranked matches
        </p>
      </div>
      <LineChart
        className="mt-2"
        series={[{ key: 'rank', color: 'var(--f-amber)', points: badges.map((b, i) => ({ x: i, y: b })), area: true }]}
        xMin={0}
        xMax={badges.length - 1}
        yMin={low}
        yMax={high}
        yTicks={ticks}
        formatY={(v) => decodeRank(Math.round(v)).label}
        height={150}
        ariaLabel={`Rank badge over ${ranked.length} ranked matches, from ${first} to ${last}.`}
      />
    </div>
  )
}

function WinRateChart({ rows }: { rows: PlayerMatchRow[] }): ReactNode {
  const decided = useMemo(
    () =>
      rows
        .filter((m) => m.result !== 'unknown')
        .slice()
        .reverse(),
    [rows]
  )
  const series = useMemo(() => {
    let wins = 0
    const out: number[] = []
    for (let i = 0; i < decided.length; i++) {
      if (decided[i].result === 'win') wins++
      if (i >= 2) out.push((wins / (i + 1)) * 100)
    }
    return out
  }, [decided])

  if (series.length < 2) {
    return (
      <p className="mt-3 flex items-start gap-2 text-[12px] leading-relaxed text-[var(--f-mute)]">
        <Swords className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        Play at least 4 decided matches in the last 30 days to see a win rate chart.
      </p>
    )
  }
  const latest = series[series.length - 1]
  const delta = latest - series[0]
  const direction: 'up' | 'down' | 'flat' = delta > 1 ? 'up' : delta < -1 ? 'down' : 'flat'
  const TrendIcon = direction === 'down' ? TrendingDown : TrendingUp
  const directionText = direction === 'flat' ? 'Flat' : `${direction === 'up' ? 'Up' : 'Down'} ${signed(delta)} pts`
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
        <p className="f-num text-[28px] leading-none font-bold text-[var(--f-ink)]">
          {latest.toFixed(1)}
          <span className="text-[15px] text-[var(--f-dim)]">%</span>
        </p>
        <p
          className={cn(
            'f-num inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11.5px] font-semibold',
            direction === 'up'
              ? 'border-[var(--f-win)]/40 bg-[var(--f-win)]/10 text-[var(--f-win)]'
              : direction === 'down'
                ? 'border-[var(--f-loss)]/40 bg-[var(--f-loss)]/10 text-[var(--f-loss)]'
                : 'border-[var(--f-line)] text-[var(--f-dim)]'
          )}
        >
          <TrendIcon className="size-3.5" aria-hidden /> {directionText}
        </p>
      </div>
      <p className="mt-1.5 text-[11.5px] text-[var(--f-mute)]">
        Running win rate over the last {decided.length} decided matches, oldest to newest.
      </p>
      <LineChart
        className="mt-2"
        series={[{ key: 'wr', color: 'var(--f-win)', points: series.map((v, i) => ({ x: i, y: v })), area: true }]}
        xMin={0}
        xMax={series.length - 1}
        yMin={0}
        yMax={100}
        yTicks={[0, 50, 100]}
        formatY={(v) => `${v}%`}
        height={150}
        ariaLabel={`Running win rate over ${decided.length} decided matches: start ${series[0].toFixed(1)} percent, now ${latest.toFixed(1)} percent.`}
      />
    </div>
  )
}

export function PlayerOverview({
  profile,
  accountId,
  now,
  onOpenMatches
}: {
  profile: PlayerProfileView
  accountId: number
  now: number
  onOpenMatches: () => void
}): ReactNode {
  const cutoff = useMemo(() => Math.floor(Date.now() / 1000) - profile.windowDays * 86400, [profile.windowDays, profile.fetchedAt])
  const recent = useMemo(() => profile.matches.filter((m) => m.startTime >= cutoff), [profile.matches, cutoff])
  const stats = useMemo(() => windowStats(recent), [recent])
  const strong = stats.winRate >= 50

  const bestHeroes = useMemo(() => {
    const map = new Map<
      number,
      { heroId: number; name: string; image: string; matches: number; wins: number; k: number; d: number; a: number }
    >()
    for (const m of recent) {
      const cur = map.get(m.heroId) ?? { heroId: m.heroId, name: m.heroName, image: m.heroImage, matches: 0, wins: 0, k: 0, d: 0, a: 0 }
      cur.matches++
      if (m.result === 'win') cur.wins++
      cur.k += m.kills
      cur.d += m.deaths
      cur.a += m.assists
      map.set(m.heroId, cur)
    }
    return [...map.values()]
      .map((h) => ({
        ...h,
        winRate: h.wins > 0 || h.matches > 0 ? (h.wins / h.matches) * 100 : 0,
        kda: (h.k + h.a) / Math.max(1, h.d)
      }))
      .sort((a, b) => b.matches - a.matches || b.winRate - a.winRate)
      .slice(0, 6)
  }, [recent])

  // Matches with a decided result for the per-mode split.
  const byMode = useMemo(() => {
    const keys: ModeKey[] = ['ranked', 'unranked', 'brawl']
    return keys
      .map((mode) => ({ mode, rows: recent.filter((m) => m.mode === mode) }))
      .filter((x) => x.rows.length > 0)
      .map((x) => ({ mode: x.mode, ...windowStats(x.rows) }))
  }, [recent])

  return (
    <div className="space-y-5">
      {/* 30-day summary */}
      <section aria-labelledby="player-30d-head">
        <div className="mb-3.5 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div>
            <h2 id="player-30d-head" className="f-display text-[20px] font-bold tracking-tight text-[var(--f-ink)]">
              Last {profile.windowDays} days.
            </h2>
            <p className="mt-1 text-[12px] text-[var(--f-dim)]">
              {stats.matches > 0
                ? `${stats.matches} public matches loaded for this window across all modes.`
                : 'No matches in the last 30 days in the loaded history.'}
            </p>
          </div>
        </div>
        <div className="f-panel grid grid-cols-2 gap-px overflow-hidden bg-[var(--f-line)] sm:grid-cols-3 lg:grid-cols-5">
          <div className="bg-[var(--f-panel)] px-4 py-3.5">
            <p className="f-kicker">Win rate</p>
            <p className={cn('f-num mt-2 text-[26px] leading-none font-bold', strong ? 'text-[var(--f-win)]' : 'text-[var(--f-loss)]')}>
              {stats.wins + stats.losses > 0 ? `${stats.winRate.toFixed(1)}%` : '—'}
            </p>
            <p className="f-num mt-2 text-[11px] text-[var(--f-mute)]">
              {stats.wins} wins · {stats.losses} losses
            </p>
          </div>
          <div className="bg-[var(--f-panel)] px-4 py-3.5">
            <p className="f-kicker">KDA</p>
            <p className="f-num mt-2 text-[26px] leading-none font-bold text-[var(--f-ink)]">
              {stats.matches > 0 ? stats.kda.toFixed(2) : '—'}
            </p>
            <p className="mt-2 text-[11px] text-[var(--f-mute)]">Kills plus assists per death</p>
          </div>
          <div className="bg-[var(--f-panel)] px-4 py-3.5">
            <p className="f-kicker">Matches</p>
            <p className="f-num mt-2 text-[26px] leading-none font-bold text-[var(--f-ink)]">{stats.matches}</p>
            <p className="mt-2 text-[11px] text-[var(--f-mute)]">In the last {profile.windowDays} days</p>
          </div>
          <div className="bg-[var(--f-panel)] px-4 py-3.5">
            <p className="f-kicker">Souls per minute</p>
            <p className="f-num mt-2 text-[26px] leading-none font-bold text-[var(--f-ink)]">
              {stats.soulsPerMin !== null ? formatNumber(stats.soulsPerMin) : '—'}
            </p>
            <p className="mt-2 text-[11px] text-[var(--f-mute)]">Net worth divided by match time</p>
          </div>
          <div className="bg-[var(--f-panel)] px-4 py-3.5">
            <p className="f-kicker">Modes played</p>
            <div className="mt-2 space-y-1">
              {byMode.length === 0 ? (
                <p className="text-[12px] text-[var(--f-mute)]">No matches yet</p>
              ) : (
                byMode.map((b) => (
                  <p key={b.mode} className="f-num flex items-baseline justify-between gap-2 text-[11.5px] text-[var(--f-dim)]">
                    <span>{MODE_LABELS[b.mode]}</span>
                    <span>
                      {b.matches} · {b.wins + b.losses > 0 ? `${b.winRate.toFixed(1)}%` : '—'}
                    </span>
                  </p>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      {/* charts */}
      <section className="grid items-start gap-4 lg:grid-cols-2" aria-label="Charts">
        <div className="f-panel p-4 sm:p-5" aria-labelledby="player-rank-chart-head">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="player-rank-chart-head" className="f-display text-[18px] leading-tight font-bold tracking-tight text-[var(--f-ink)]">
              Rank chart.
            </h2>
            <span className="f-kicker">Ranked badges, last {profile.windowDays} days</span>
          </div>
          <RankChart rows={recent} />
        </div>
        <div className="f-panel p-4 sm:p-5" aria-labelledby="player-wr-chart-head">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="player-wr-chart-head" className="f-display text-[18px] leading-tight font-bold tracking-tight text-[var(--f-ink)]">
              Win rate chart.
            </h2>
            <span className="f-kicker inline-flex items-center gap-1.5">
              <Activity className="size-3.5 text-[var(--f-amber)]" aria-hidden /> Last {profile.windowDays} days
            </span>
          </div>
          <WinRateChart rows={recent} />
        </div>
      </section>

      {/* best heroes */}
      <section className="f-panel p-4 sm:p-5" aria-labelledby="player-best-heroes-head">
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <h2 id="player-best-heroes-head" className="f-display text-[18px] leading-tight font-bold tracking-tight text-[var(--f-ink)]">
            Best heroes.
          </h2>
          <span className="f-kicker">By matches played, last {profile.windowDays} days</span>
        </div>
        {bestHeroes.length === 0 ? (
          <div className="mt-3 rounded-lg border border-dashed border-[var(--f-line)] px-4 py-6 text-center">
            <Users className="mx-auto size-4 text-[var(--f-dim)]" aria-hidden />
            <p className="f-display mt-2 text-[13.5px] font-semibold text-[var(--f-ink)]">No heroes in this window</p>
            <p className="mt-1 text-[11.5px] text-[var(--f-dim)]">Hero statistics appear once public matches are recorded for this account.</p>
          </div>
        ) : (
          <ul className="mt-2 divide-y divide-[var(--f-line)]">
            {bestHeroes.map((h, i) => {
              const s = h.winRate >= 50
              return (
                <li key={h.heroId}>
                  <button
                    type="button"
                    onClick={() => navigate(`/heroes/${h.heroId}`)}
                    className="group flex w-full items-center gap-3 rounded-lg px-1.5 py-2.5 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--f-ink)_5%,transparent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--f-amber)]"
                    aria-label={`Open ${h.name} hero page. ${h.matches} matches, ${h.winRate.toFixed(1)} percent win rate.`}
                  >
                    <span className="f-num w-4 shrink-0 text-[11.5px] text-[var(--f-mute)]">{i + 1}</span>
                    <HeroImage
                      src={h.image}
                      name={h.name}
                      hue={hueOf(h.heroId)}
                      loading="lazy"
                      className="size-11 shrink-0 rounded-lg border border-[var(--f-line)] object-top"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="f-display block truncate text-[13.5px] font-semibold text-[var(--f-ink)]">{h.name}</span>
                      <span className="f-num mt-0.5 block text-[11px] text-[var(--f-mute)]">
                        {h.matches} {h.matches === 1 ? 'match' : 'matches'} · {h.kda.toFixed(2)} KDA
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className={cn('f-num block text-[19px] leading-none font-bold', s ? 'text-[var(--f-win)]' : 'text-[var(--f-loss)]')}>
                        {h.winRate.toFixed(1)}%
                      </span>
                      <span className="mt-0.5 block text-[10.5px] text-[var(--f-mute)]">win rate</span>
                    </span>
                    <ChevronRight className="size-3.5 shrink-0 text-[var(--f-mute)]" aria-hidden />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {/* last 10 matches */}
      <section aria-labelledby="player-last-matches-head">
        <div className="mb-3.5 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div>
            <h2 id="player-last-matches-head" className="f-display text-[20px] leading-tight font-bold tracking-tight text-[var(--f-ink)]">
              Last 10 matches.
            </h2>
            <p className="mt-1 text-[12px] text-[var(--f-dim)]">Most recent first. Select a match to open the full scoreboard.</p>
          </div>
          <button type="button" onClick={onOpenMatches} className="f-btn">
            All matches <ChevronRight className="size-3.5" aria-hidden />
          </button>
        </div>
        <MatchList matches={profile.matches} accountId={accountId} now={now} initialLimit={10} onSeeAll={onOpenMatches} />
      </section>
    </div>
  )
}

export function OverviewEmpty(): ReactNode {
  return (
    <FieldEmpty
      icon={<Swords className="size-4" aria-hidden />}
      title="No matches yet"
      hint="This account has no public match history. Overview charts appear once matches are recorded."
    />
  )
}

