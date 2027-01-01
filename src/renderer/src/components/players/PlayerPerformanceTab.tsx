import { useMemo, type ReactNode } from 'react'
import { Activity, RefreshCw, TrendingUp } from 'lucide-react'
import type { MetricMap, MetricSummary, PlayerMatchRow, PlayerProfileView } from '@shared/types'
import { MODE_LABELS, type ModeKey } from '@shared/types'
import { compactNumber, formatNumber } from '@shared/format'
import { getPlayerLaning, getPlayerPerformance } from '@/lib/data'
import { useAsync } from '@/lib/hooks'
import { navigate } from '@/lib/router'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/Feedback'
import { HeroImage } from '@/components/ui/HeroImage'
import { FieldError } from '@/components/field'
import { LineChart } from './charts'

function hueOf(heroId: number): number {
  return (heroId * 47 + 13) % 360
}

interface MetricDef {
  key: string
  label: string
  hint: string
  format: (v: number) => string
}

const num = (v: number): string => formatNumber(v)
const dec1 = (v: number): string => (Math.abs(v) >= 100 ? formatNumber(v) : v.toFixed(1))
const percent01 = (v: number): string => `${(v * 100).toFixed(1)}%`

const METRIC_DEFS: MetricDef[] = [
  { key: 'net_worth_per_min', label: 'Souls per minute', hint: 'Net worth gained per minute', format: dec1 },
  { key: 'player_damage_per_min', label: 'Hero damage per minute', hint: 'Damage to heroes per minute', format: dec1 },
  { key: 'player_damage_taken_per_min', label: 'Damage taken per minute', hint: 'Hero damage taken per minute', format: dec1 },
  { key: 'healing_per_min', label: 'Healing per minute', hint: 'All healing done per minute', format: dec1 },
  { key: 'player_healing_per_min', label: 'Hero healing per minute', hint: 'Healing to heroes per minute', format: dec1 },
  { key: 'self_healing_per_min', label: 'Self healing per minute', hint: 'Healing to yourself per minute', format: dec1 },
  { key: 'neutral_damage_per_min', label: 'Neutral damage per minute', hint: 'Damage to neutrals per minute', format: dec1 },
  { key: 'boss_damage_per_min', label: 'Boss damage per minute', hint: 'Damage to bosses per minute', format: dec1 },
  { key: 'net_worth', label: 'Net worth per match', hint: 'Average final net worth', format: num },
  { key: 'kills', label: 'Kills per match', hint: 'Average kills', format: dec1 },
  { key: 'deaths', label: 'Deaths per match', hint: 'Average deaths', format: dec1 },
  { key: 'assists', label: 'Assists per match', hint: 'Average assists', format: dec1 },
  { key: 'kda', label: 'KDA per match', hint: 'Kills plus assists per death', format: (v) => v.toFixed(2) },
  { key: 'last_hits', label: 'Last hits per match', hint: 'Average last hits', format: dec1 },
  { key: 'denies', label: 'Denies per match', hint: 'Average denies', format: dec1 },
  { key: 'player_healing', label: 'Healing to heroes per match', hint: 'Average healing to heroes', format: num },
  { key: 'self_healing', label: 'Self healing per match', hint: 'Average self healing', format: num },
  { key: 'heal_prevented', label: 'Heal prevented per match', hint: 'Average enemy healing prevented', format: num },
  { key: 'teammate_healing', label: 'Teammate healing per match', hint: 'Healing given to teammates', format: num },
  { key: 'teammate_barriering', label: 'Barrier given per match', hint: 'Barrier given to teammates', format: num },
  { key: 'accuracy', label: 'Accuracy', hint: 'Share of shots that hit', format: percent01 },
  { key: 'crit_shot_rate', label: 'Crit shot rate', hint: 'Share of shots that crit', format: percent01 }
]

function MetricCard({ def, summary }: { def: MetricDef; summary: MetricSummary }): ReactNode {
  return (
    <div className="bg-[var(--f-panel)] px-4 py-3.5">
      <p className="f-kicker">{def.label}</p>
      <p className="f-num mt-2 text-[24px] leading-none font-bold text-[var(--f-ink)]">{def.format(summary.avg)}</p>
      <p className="f-num mt-2 text-[11px] leading-relaxed text-[var(--f-mute)]">
        Median {def.format(summary.median)} · P25–P75 {def.format(summary.p25)}–{def.format(summary.p75)}
      </p>
      <p className="mt-1 text-[10.5px] text-[var(--f-mute)]">{def.hint}</p>
    </div>
  )
}

function MatchTrends({ matches, mode }: { matches: PlayerMatchRow[]; mode: ModeKey }): ReactNode {
  const rows = useMemo(
    () =>
      matches
        .filter((m) => m.mode === mode && m.durationS > 0)
        .slice(0, 20)
        .reverse(),
    [matches, mode]
  )
  if (rows.length < 2) {
    return (
      <p className="text-[12px] text-[var(--f-mute)]">
        Play at least 2 {MODE_LABELS[mode]} matches to see per-match trends.
      </p>
    )
  }
  const spm = rows.map((m) => (m.netWorth / m.durationS) * 60)
  const kda = rows.map((m) => (m.kills + m.assists) / Math.max(1, m.deaths))
  const spmMax = Math.max(...spm, 1)
  const kdaMax = Math.max(...kda, 1)
  const ticks = (max: number): number[] => [0, max / 2, max]
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div>
        <p className="text-[12px] font-semibold text-[var(--f-ink)]">Souls per minute · last {rows.length} matches</p>
        <LineChart
          className="mt-2"
          series={[{ key: 'spm', color: 'var(--f-amber)', points: spm.map((v, i) => ({ x: i, y: v })), area: true }]}
          xMin={0}
          xMax={rows.length - 1}
          yMin={0}
          yMax={spmMax}
          yTicks={ticks(spmMax)}
          formatY={(v) => compactNumber(v)}
          height={140}
          ariaLabel={`Souls per minute over the last ${rows.length} ${MODE_LABELS[mode]} matches, oldest to newest. Average ${formatNumber(spm.reduce((a, b) => a + b, 0) / spm.length)}.`}
        />
        <p className="f-num mt-1 text-[11px] text-[var(--f-mute)]">
          Average <span className="font-semibold text-[var(--f-dim)]">{formatNumber(spm.reduce((a, b) => a + b, 0) / spm.length)}</span>{' '}
          · best {formatNumber(Math.max(...spm))}
        </p>
      </div>
      <div>
        <p className="text-[12px] font-semibold text-[var(--f-ink)]">KDA · last {rows.length} matches</p>
        <LineChart
          className="mt-2"
          series={[{ key: 'kda', color: 'var(--f-win)', points: kda.map((v, i) => ({ x: i, y: v })), area: true }]}
          xMin={0}
          xMax={rows.length - 1}
          yMin={0}
          yMax={kdaMax}
          yTicks={ticks(kdaMax)}
          formatY={(v) => v.toFixed(1)}
          height={140}
          ariaLabel={`KDA over the last ${rows.length} ${MODE_LABELS[mode]} matches, oldest to newest. Average ${(kda.reduce((a, b) => a + b, 0) / kda.length).toFixed(2)}.`}
        />
        <p className="f-num mt-1 text-[11px] text-[var(--f-mute)]">
          Average <span className="font-semibold text-[var(--f-dim)]">{(kda.reduce((a, b) => a + b, 0) / kda.length).toFixed(2)}</span>{' '}
          · best {Math.max(...kda).toFixed(2)}
        </p>
      </div>
    </div>
  )
}

export function PlayerPerformanceTab({
  profile,
  accountId,
  mode
}: {
  profile: PlayerProfileView
  accountId: number
  mode: ModeKey
}): ReactNode {
  const perf = useAsync(() => getPlayerPerformance(accountId, mode), [accountId, mode], { keepPrevious: true })
  const laning = useAsync(() => getPlayerLaning(accountId, mode), [accountId, mode], { keepPrevious: true })
  const overall = perf.data?.overall
  const available = METRIC_DEFS.filter((d) => overall?.[d.key])

  const heroRows = useMemo(() => {
    const byHero = perf.data?.byHero ?? {}
    const recent = profile.matches.filter(
      (m) => m.mode === mode && m.startTime >= Math.floor(Date.now() / 1000) - (perf.data?.windowDays ?? 30) * 86400
    )
    const counts = new Map<number, number>()
    for (const m of recent) counts.set(m.heroId, (counts.get(m.heroId) ?? 0) + 1)
    return Object.entries(byHero)
      .map(([id, metrics]) => {
        const heroId = Number(id)
        const info = profile.heroStats.find((h) => h.heroId === heroId)
        return { heroId, name: info?.name ?? `Hero ${heroId}`, image: info?.image ?? '', matches: counts.get(heroId) ?? 0, metrics }
      })
      .filter((r) => r.metrics.net_worth_per_min || r.metrics.player_damage_per_min || r.metrics.healing_per_min)
      .sort((a, b) => b.matches - a.matches || (b.metrics.net_worth_per_min?.avg ?? 0) - (a.metrics.net_worth_per_min?.avg ?? 0))
      .slice(0, 12)
  }, [perf.data, profile.matches, profile.heroStats, mode])

  const avg = (map: MetricMap | undefined, key: string): string => {
    const v = map?.[key]?.avg
    return v !== undefined && v !== null ? formatNumber(v) : '—'
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="f-display text-[20px] font-bold tracking-tight text-[var(--f-ink)]">Performance.</h2>
        <p className="mt-1 max-w-[80ch] text-[12px] leading-relaxed text-[var(--f-dim)]">
          Per-match averages for {MODE_LABELS[mode]} matches in the last {perf.data?.windowDays ?? 30} days, from the player
          metrics endpoint. Percentiles show how spread out the matches are. Missing metrics are hidden.
        </p>
      </div>

      {perf.error && !perf.data ? (
        <FieldError message={perf.error} onRetry={perf.reload} />
      ) : perf.loading && !perf.data ? (
        <div className="f-panel grid grid-cols-2 gap-px overflow-hidden bg-[var(--f-line)] sm:grid-cols-3 lg:grid-cols-4" aria-busy="true" aria-label="Loading performance metrics">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="bg-[var(--f-panel)] px-4 py-3.5">
              <Skeleton className="h-3 w-24 rounded-md" />
              <Skeleton className="mt-3 h-6 w-16 rounded-md" />
              <Skeleton className="mt-2 h-3 w-32 rounded-md" />
            </div>
          ))}
        </div>
      ) : available.length === 0 ? (
        <div className="f-panel flex flex-wrap items-center justify-between gap-2 px-4 py-5 text-[12px] text-[var(--f-mute)]">
          <span>No performance metrics for {MODE_LABELS[mode]} matches in the last 30 days.</span>
          <button type="button" onClick={perf.reload} className="f-btn !h-8 !px-2.5 text-[12px]">
            <RefreshCw className="size-3.5" aria-hidden /> Refresh
          </button>
        </div>
      ) : (
        <>
          <section className="f-panel grid grid-cols-2 gap-px overflow-hidden bg-[var(--f-line)] sm:grid-cols-3 lg:grid-cols-4" aria-label="Overall metrics">
            {available.map((def) => (
              <MetricCard key={def.key} def={def} summary={overall![def.key]!} />
            ))}
          </section>
          <p className="text-[11.5px] text-[var(--f-mute)]">
            Metrics available for this player: {available.length} of {METRIC_DEFS.length} tracked here. Source:
            deadlock-api.com player-stats metrics.
          </p>
        </>
      )}

      {/* laning */}
      <section className="f-panel p-4 sm:p-5" aria-labelledby="player-laning-head">
        <div className="mb-3.5 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div>
            <h2 id="player-laning-head" className="f-display text-[18px] leading-tight font-bold tracking-tight text-[var(--f-ink)]">
              Laning.
            </h2>
            <p className="mt-1 max-w-[78ch] text-[11.5px] leading-relaxed text-[var(--f-dim)]">
              From the game snapshot nearest 10 minutes in the latest {MODE_LABELS[mode]} match details.
              {laning.data ? ` Sample: ${laning.data.sampleMatches} ${laning.data.sampleMatches === 1 ? 'match' : 'matches'}.` : ''}
            </p>
          </div>
          {laning.loading && <span className="f-num text-[11.5px] text-[var(--f-mute)]">Loading snapshots…</span>}
        </div>
        {laning.error && !laning.data ? (
          <FieldError message={laning.error} onRetry={laning.reload} />
        ) : laning.loading && !laning.data ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7" aria-busy="true">
            {Array.from({ length: 7 }).map((_, i) => (
              <Skeleton key={i} className="h-16 rounded-lg" />
            ))}
          </div>
        ) : !laning.data || laning.data.sampleMatches === 0 || !laning.data.atTen ? (
          <p className="rounded-lg border border-dashed border-[var(--f-line)] px-4 py-5 text-center text-[11.5px] text-[var(--f-mute)]">
            No game snapshots are available for recent {MODE_LABELS[mode]} matches, so laning stats are hidden.
          </p>
        ) : (
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-[var(--f-line)] bg-[var(--f-line)] sm:grid-cols-4 lg:grid-cols-7">
              {[
                ['Snapshot time', `${Math.round(laning.data.atTen.timeS / 60)} min`, 'avg clock of the snapshot'],
                ['Net worth', laning.data.atTen.netWorth !== null ? formatNumber(laning.data.atTen.netWorth) : '—', 'souls at ~10 min'],
                ['Last hits', laning.data.atTen.creepKills !== null ? formatNumber(laning.data.atTen.creepKills) : '—', 'creep kills at ~10 min'],
                ['Denies', laning.data.atTen.denies !== null ? formatNumber(laning.data.atTen.denies) : '—', 'denies at ~10 min'],
                ['Hero damage', laning.data.atTen.playerDamage !== null ? formatNumber(laning.data.atTen.playerDamage) : '—', 'to heroes by ~10 min'],
                ['Level', laning.data.atTen.level !== null ? laning.data.atTen.level.toFixed(1) : '—', 'hero level at ~10 min'],
                ['Deaths', laning.data.atTen.deaths !== null ? laning.data.atTen.deaths.toFixed(1) : '—', 'deaths by ~10 min']
              ].map(([label, value, hint]) => (
                <div key={label} className="bg-[var(--f-panel)] px-3.5 py-3">
                  <dt className="f-kicker">{label}</dt>
                  <dd className="f-num mt-1.5 text-[20px] leading-none font-bold text-[var(--f-ink)]">{value}</dd>
                  <p className="mt-1.5 text-[10.5px] text-[var(--f-mute)]">{hint}</p>
                </div>
              ))}
            </dl>
            {laning.data.perMin && (
              <div>
                <p className="f-kicker">Whole-match averages from the same sample</p>
                <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
                  {[
                    ['Souls / min', laning.data.perMin.netWorth],
                    ['Hero damage / min', laning.data.perMin.playerDamage],
                    ['Healing / min', laning.data.perMin.healing],
                    ['Last hits / min', laning.data.perMin.creepKills],
                    ['Denies / min', laning.data.perMin.denies]
                  ].map(([label, value]) => (
                    <div key={label as string} className="flex items-baseline gap-2">
                      <dt className="text-[11.5px] text-[var(--f-mute)]">{label}</dt>
                      <dd className="f-num text-[13px] font-semibold text-[var(--f-ink)]">
                        {typeof value === 'number' ? (value < 10 ? value.toFixed(2) : formatNumber(value)) : '—'}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </div>
        )}
      </section>

      {/* trends */}
      <section className="f-panel p-4 sm:p-5" aria-labelledby="player-trends-head">
        <div className="mb-3 flex items-start gap-2.5">
          <TrendingUp className="mt-0.5 size-4 shrink-0 text-[var(--f-amber)]" aria-hidden />
          <div>
            <h2 id="player-trends-head" className="f-display text-[18px] leading-tight font-bold tracking-tight text-[var(--f-ink)]">
              Trends.
            </h2>
            <p className="mt-0.5 text-[11.5px] text-[var(--f-mute)]">Per-match values from the loaded match history, oldest to newest.</p>
          </div>
        </div>
        <MatchTrends matches={profile.matches} mode={mode} />
      </section>

      {/* per-hero */}
      {heroRows.length > 0 && (
        <section className="f-panel overflow-hidden" aria-labelledby="player-hero-perf-head">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--f-line)] px-4 py-3">
            <h2 id="player-hero-perf-head" className="f-display text-[18px] leading-tight font-bold tracking-tight text-[var(--f-ink)]">
              Per-hero performance.
            </h2>
            <span className="f-kicker inline-flex items-center gap-1.5">
              <Activity className="size-3.5 text-[var(--f-amber)]" aria-hidden /> {MODE_LABELS[mode]}, last {perf.data?.windowDays ?? 30} days
            </span>
          </div>
          <div className="f-scroll overflow-x-auto">
            <table className="field-table">
              <caption className="sr-only">Per-hero averages for this player</caption>
              <thead>
                <tr className="border-b border-[var(--f-line)]">
                  <th scope="col" className="px-4 py-2 text-left">Hero</th>
                  <th scope="col" className="px-2 py-2 text-right">Matches</th>
                  <th scope="col" className="px-2 py-2 text-right">Souls / min</th>
                  <th scope="col" className="px-2 py-2 text-right">Hero dmg / min</th>
                  <th scope="col" className="px-2 py-2 text-right">Damage taken / min</th>
                  <th scope="col" className="px-4 py-2 text-right">Healing / min</th>
                </tr>
              </thead>
              <tbody>
                {heroRows.map((h) => (
                  <tr key={h.heroId} className="border-b border-[var(--f-line)] last:border-0">
                    <td className="px-4 py-2">
                      <button
                        type="button"
                        onClick={() => navigate(`/heroes/${h.heroId}`)}
                        className="flex items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-[var(--f-amber)]"
                      >
                        <HeroImage
                          src={h.image}
                          name={h.name}
                          hue={hueOf(h.heroId)}
                          loading="lazy"
                          className="size-8 shrink-0 rounded-md border border-[var(--f-line)] object-top"
                        />
                        <span className="f-display text-[12.5px] font-semibold text-[var(--f-ink)]">{h.name}</span>
                      </button>
                    </td>
                    <td className="f-num px-2 py-2 text-right text-[12px] text-[var(--f-dim)]">{h.matches || '—'}</td>
                    <td className="f-num px-2 py-2 text-right text-[12px] text-[var(--f-dim)]">{avg(h.metrics, 'net_worth_per_min')}</td>
                    <td className="f-num px-2 py-2 text-right text-[12px] text-[var(--f-dim)]">{avg(h.metrics, 'player_damage_per_min')}</td>
                    <td className="f-num px-2 py-2 text-right text-[12px] text-[var(--f-dim)]">{avg(h.metrics, 'player_damage_taken_per_min')}</td>
                    <td className="f-num px-4 py-2 text-right text-[12px] text-[var(--f-dim)]">{avg(h.metrics, 'healing_per_min')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={cn('px-4 py-3 text-[11.5px] text-[var(--f-mute)]')}>
            Matches counted from the loaded history for the last {perf.data?.windowDays ?? 30} days.
          </p>
        </section>
      )}
    </div>
  )
}
