import type { ReactNode } from 'react'
import { Download, Flame, Loader2, Shield, Trophy } from 'lucide-react'
import { CountUp } from '@/components/CountUp'
import type { SteamProfile } from '@/lib/deadlockApi'
import {
  formatDuration,
  formatMatchDate,
  type WrappedStats2026
} from '@/lib/wrappedStats'

export interface SlideDefinition {
  id: string
  bg: string
  accent: string
  transition: 'fade' | 'rise' | 'slideLeft' | 'zoom'
  render: () => ReactNode
}

export function buildWrappedSlides(params: {
  profile: SteamProfile
  stats: WrappedStats2026
  onDownloadPng: () => void
  downloadingPng: boolean
  pngError: string | null
  pngPreviewUrl: string | null
}): SlideDefinition[] {
  const { profile, stats, onDownloadPng, downloadingPng, pngError, pngPreviewUrl } = params
  const slides: SlideDefinition[] = []

  // 1. Intro
  slides.push({
    id: 'intro',
    bg: '#070a10',
    accent: '#5ee6b0',
    transition: 'fade',
    render: () => (
      <div className="flex flex-col items-center text-center">
        {profile.avatar && (
          <img
            src={profile.avatar}
            alt={profile.name}
            className="mb-6 h-24 w-24 rounded-2xl border-2 border-[#5ee6b0]/50 object-cover shadow-2xl"
          />
        )}
        <div className="mb-3 rounded-full border border-[#5ee6b0]/30 bg-[#5ee6b0]/10 px-4 py-1 font-mono text-xs font-semibold text-[#5ee6b0] uppercase tracking-widest">
          2026 Wrapped
        </div>
        <h2 className="font-display text-4xl font-extrabold tracking-tight text-[#e9eef5] sm:text-6xl">
          {profile.name}
        </h2>
        <p className="mt-4 max-w-md text-sm leading-relaxed text-[#8f9cae] sm:text-base">
          Your year on the streets of New York, compiled directly from your 2026 match history.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {stats.includedModes.map((mode) => (
            <span
              key={mode}
              className="rounded-lg border border-white/10 bg-[#0e141e] px-3 py-1 font-mono text-[11px] font-medium text-[#e9eef5]"
            >
              {mode}
            </span>
          ))}
        </div>
      </div>
    )
  })

  // 2. Matches & hours
  slides.push({
    id: 'volume',
    bg: '#081512',
    accent: '#5ee6b0',
    transition: 'rise',
    render: () => (
      <div className="flex flex-col items-center text-center">
        <div className="mb-4 font-mono text-xs font-semibold tracking-widest text-[#5ee6b0] uppercase">
          Time on the lanes
        </div>
        <div className="font-display text-7xl font-extrabold tracking-tight text-[#5ee6b0] sm:text-9xl">
          <CountUp value={stats.totalMatches} />
        </div>
        <p className="mt-1 font-display text-xl font-bold text-[#e9eef5] sm:text-2xl">
          scored matches in 2026
        </p>
        <div className="mt-8 rounded-2xl border border-[#5ee6b0]/25 bg-[#0e141e]/90 px-8 py-5">
          <div className="font-display text-4xl font-extrabold text-[#ffd166] sm:text-5xl">
            <CountUp value={stats.hoursPlayed} decimals={1} suffix=" hrs" />
          </div>
          <div className="mt-1 font-mono text-xs text-[#8f9cae]">
            total match duration ({stats.includedModes.join(' · ')})
          </div>
        </div>
      </div>
    )
  })

  // 3. Main hero (skip if missing)
  if (stats.mainHero) {
    const hero = stats.mainHero
    slides.push({
      id: 'main-hero',
      bg: '#141108',
      accent: '#ffd166',
      transition: 'zoom',
      render: () => (
        <div className="flex flex-col items-center text-center">
          <div className="mb-4 font-mono text-xs font-semibold tracking-widest text-[#ffd166] uppercase">
            Your go-to hero
          </div>
          {(hero.card || hero.image) && (
            <img
              src={hero.card || hero.image}
              alt={hero.name}
              className="mb-6 h-36 w-28 rounded-2xl border-2 border-[#ffd166]/45 object-cover shadow-2xl sm:h-44 sm:w-32"
            />
          )}
          <h2 className="font-display text-4xl font-extrabold tracking-tight text-[#e9eef5] sm:text-6xl">
            {hero.name}
          </h2>
          {hero.role && (
            <div className="mt-1 font-mono text-xs text-[#ffd166] uppercase tracking-wider">
              {hero.role}
            </div>
          )}
          <div className="mt-7 grid grid-cols-3 gap-3 sm:gap-5">
            <div className="rounded-xl border border-white/10 bg-[#0e141e]/90 px-4 py-3">
              <div className="font-display text-2xl font-extrabold text-[#e9eef5] sm:text-3xl">
                <CountUp value={hero.matches} />
              </div>
              <div className="font-mono text-[10px] text-[#8f9cae] uppercase">Matches</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#0e141e]/90 px-4 py-3">
              <div className="font-display text-2xl font-extrabold text-[#5ee6b0] sm:text-3xl">
                <CountUp value={hero.winRate} decimals={1} suffix="%" />
              </div>
              <div className="font-mono text-[10px] text-[#8f9cae] uppercase">Win Rate</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#0e141e]/90 px-4 py-3">
              <div className="font-display text-2xl font-extrabold text-[#ffd166] sm:text-3xl">
                <CountUp value={hero.kda} decimals={2} />
              </div>
              <div className="font-mono text-[10px] text-[#8f9cae] uppercase">KDA</div>
            </div>
          </div>
        </div>
      )
    })
  }

  // 4. Top 5 heroes
  if (stats.topHeroes.length > 0) {
    const maxM = stats.topHeroes[0].matches || 1
    slides.push({
      id: 'top-heroes',
      bg: '#09111b',
      accent: '#7cc4f5',
      transition: 'slideLeft',
      render: () => (
        <div className="w-full max-w-lg">
          <div className="mb-2 text-center font-mono text-xs font-semibold tracking-widest text-[#7cc4f5] uppercase">
            Most played roster
          </div>
          <h2 className="mb-7 text-center font-display text-3xl font-extrabold text-[#e9eef5] sm:text-4xl">
            Top {stats.topHeroes.length} Heroes
          </h2>
          <div className="space-y-3">
            {stats.topHeroes.map((h, i) => (
              <div
                key={h.heroId}
                className="relative overflow-hidden rounded-xl border border-white/10 bg-[#0e141e] p-3"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 opacity-20"
                  style={{
                    width: `${Math.max(12, (h.matches / maxM) * 100)}%`,
                    backgroundColor: i === 0 ? '#5ee6b0' : '#7cc4f5'
                  }}
                />
                <div className="relative flex items-center gap-3">
                  <span className="w-6 font-mono text-xs font-bold text-[#7cc4f5]">
                    0{i + 1}
                  </span>
                  {h.image ? (
                    <img
                      src={h.image}
                      alt=""
                      className="h-9 w-9 rounded-lg border border-white/10 object-cover"
                    />
                  ) : (
                    <div className="h-9 w-9 rounded-lg bg-[#131b28]" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-display text-sm font-bold text-[#e9eef5]">
                      {h.name}
                    </div>
                    <div className="font-mono text-[11px] text-[#8f9cae]">
                      {h.kda.toFixed(2)} KDA · {h.winRate.toFixed(0)}% WR
                    </div>
                  </div>
                  <div className="text-right font-mono text-sm font-bold text-[#e9eef5]">
                    {h.matches}
                    <span className="ml-0.5 text-[10px] font-normal text-[#8f9cae]">G</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )
    })
  }

  // 5. Wins and losses
  slides.push({
    id: 'record',
    bg: '#100c10',
    accent: '#5ee6b0',
    transition: 'rise',
    render: () => (
      <div className="w-full max-w-md text-center">
        <div className="mb-3 font-mono text-xs font-semibold tracking-widest text-[#5ee6b0] uppercase">
          2026 Record
        </div>
        <div className="font-display text-6xl font-extrabold text-[#e9eef5] sm:text-8xl">
          <CountUp value={stats.winRate} decimals={1} suffix="%" />
        </div>
        <div className="mt-1 font-mono text-xs text-[#8f9cae] uppercase tracking-wider">
          Overall win rate
        </div>

        <div className="mt-8 flex h-4 w-full overflow-hidden rounded-full bg-[#131b28]">
          <div
            className="h-full bg-[#5ee6b0] transition-all duration-700"
            style={{ width: `${stats.winRate}%` }}
          />
          <div
            className="h-full bg-[#ff6b7a]"
            style={{ width: `${Math.max(0, 100 - stats.winRate)}%` }}
          />
        </div>

        <div className="mt-5 grid grid-cols-2 gap-4">
          <div className="rounded-xl border border-[#5ee6b0]/30 bg-[#0e141e] py-4">
            <div className="font-display text-3xl font-extrabold text-[#5ee6b0]">
              <CountUp value={stats.wins} />
            </div>
            <div className="font-mono text-[11px] text-[#8f9cae] uppercase">Wins</div>
          </div>
          <div className="rounded-xl border border-[#ff6b7a]/30 bg-[#0e141e] py-4">
            <div className="font-display text-3xl font-extrabold text-[#ff6b7a]">
              <CountUp value={stats.losses} />
            </div>
            <div className="font-mono text-[11px] text-[#8f9cae] uppercase">Losses</div>
          </div>
        </div>
      </div>
    )
  })

  // 6. Best match
  if (stats.bestMatch) {
    const bm = stats.bestMatch
    slides.push({
      id: 'best-match',
      bg: '#130e09',
      accent: '#ffd166',
      transition: 'zoom',
      render: () => (
        <div className="w-full max-w-md text-center">
          <div className="mb-3 inline-flex items-center gap-1.5 font-mono text-xs font-semibold tracking-widest text-[#ffd166] uppercase">
            <Trophy className="h-3.5 w-3.5" />
            Best match of 2026
          </div>
          <h2 className="font-display text-3xl font-extrabold text-[#e9eef5] sm:text-4xl">
            {bm.heroName}
          </h2>
          <p className="mt-1 font-mono text-xs text-[#8f9cae]">
            {bm.modeLabel} · {formatMatchDate(bm.startTime)} · {formatDuration(bm.durationS)}
          </p>

          <div className="mt-7 rounded-2xl border border-[#ffd166]/35 bg-[#0e141e] p-6">
            <div className="font-display text-5xl font-extrabold text-[#ffd166] sm:text-6xl">
              {bm.kills} / {bm.deaths} / {bm.assists}
            </div>
            <div className="mt-2 font-mono text-xs text-[#8f9cae]">
              {bm.kda.toFixed(2)} KDA ·{' '}
              <span className={bm.result === 'win' ? 'text-[#5ee6b0]' : 'text-[#ff6b7a]'}>
                {bm.result.toUpperCase()}
              </span>
            </div>
            {bm.netWorth > 0 && (
              <div className="mt-4 border-t border-white/10 pt-3 font-mono text-xs text-[#8f9cae]">
                Net Worth: <span className="text-[#e9eef5]">{bm.netWorth.toLocaleString()}</span>
              </div>
            )}
          </div>
        </div>
      )
    })
  }

  // 7. Longest win streak
  if (stats.longestWinStreak > 0) {
    slides.push({
      id: 'streak',
      bg: '#0a1410',
      accent: '#5ee6b0',
      transition: 'rise',
      render: () => (
        <div className="flex flex-col items-center text-center">
          <div className="mb-4 inline-flex items-center gap-1.5 font-mono text-xs font-semibold tracking-widest text-[#5ee6b0] uppercase">
            <Flame className="h-4 w-4" />
            Unstoppable run
          </div>
          <div className="font-display text-8xl font-extrabold text-[#5ee6b0] sm:text-9xl">
            <CountUp value={stats.longestWinStreak} />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[#e9eef5]">
            {stats.longestWinStreak === 1 ? 'win in a row' : 'consecutive wins'}
          </p>
          <p className="mt-3 max-w-sm text-sm text-[#8f9cae]">
            Your longest winning streak across valid scored 2026 matches.
          </p>
        </div>
      )
    })
  }

  // 8. Busiest month
  if (stats.busiestMonth) {
    const bm = stats.busiestMonth
    const maxMonth = Math.max(1, ...stats.monthBreakdown.map((m) => m.matches))
    slides.push({
      id: 'busiest-month',
      bg: '#08111a',
      accent: '#7cc4f5',
      transition: 'slideLeft',
      render: () => (
        <div className="w-full max-w-lg text-center">
          <div className="mb-2 font-mono text-xs font-semibold tracking-widest text-[#7cc4f5] uppercase">
            Peak activity
          </div>
          <h2 className="font-display text-4xl font-extrabold text-[#e9eef5] sm:text-6xl">
            {bm.monthName}
          </h2>
          <p className="mt-2 font-mono text-xs text-[#8f9cae]">
            {bm.matches} matches · {bm.wins}W–{bm.losses}L · {bm.hours.toFixed(1)} hrs
          </p>

          <div className="mt-8 flex h-32 items-end justify-between gap-1.5 rounded-2xl border border-white/10 bg-[#0e141e] p-4">
            {stats.monthBreakdown.map((m, idx) => {
              const isPeak = idx === bm.monthIndex
              const pct = m.matches > 0 ? Math.max(10, (m.matches / maxMonth) * 100) : 4
              return (
                <div key={m.label} className="flex flex-1 flex-col items-center gap-1.5">
                  <div className="flex h-20 w-full items-end">
                    <div
                      className="w-full rounded-t-sm transition-all duration-500"
                      style={{
                        height: `${pct}%`,
                        backgroundColor: isPeak ? '#ffd166' : m.matches > 0 ? '#7cc4f5' : 'rgba(255,255,255,0.08)'
                      }}
                    />
                  </div>
                  <span className="font-mono text-[9px] text-[#8f9cae]">{m.label.slice(0, 1)}</span>
                </div>
              )
            })}
          </div>
        </div>
      )
    })
  }

  // 9. Rank (skip if missing / unranked)
  if (stats.rank) {
    const rank = stats.rank
    slides.push({
      id: 'rank',
      bg: '#0c1018',
      accent: rank.color,
      transition: 'zoom',
      render: () => (
        <div className="flex flex-col items-center text-center">
          <div className="mb-4 font-mono text-xs font-semibold tracking-widest uppercase" style={{ color: rank.color }}>
            Current Rank
          </div>
          <div
            className="mb-6 flex h-24 w-24 items-center justify-center rounded-3xl border-2"
            style={{ borderColor: rank.color, backgroundColor: `${rank.color}1a` }}
          >
            <Shield className="h-12 w-12" style={{ color: rank.color }} />
          </div>
          <h2 className="font-display text-4xl font-extrabold text-[#e9eef5] sm:text-6xl">
            {rank.label}
          </h2>
          <p className="mt-2 font-mono text-xs text-[#8f9cae]">
            Badge code {rank.badge} from deadlock-api.com
          </p>
        </div>
      )
    })
  }

  // 10. Player title
  slides.push({
    id: 'title',
    bg: '#120f07',
    accent: '#ffd166',
    transition: 'rise',
    render: () => (
      <div className="flex flex-col items-center text-center">
        <div className="mb-4 font-mono text-xs font-semibold tracking-widest text-[#ffd166] uppercase">
          Your 2026 Title
        </div>
        <h2 className="max-w-lg font-display text-4xl font-extrabold tracking-tight text-[#ffd166] sm:text-6xl">
          {stats.playerTitle.title}
        </h2>
        <p className="mt-4 max-w-md text-base leading-relaxed text-[#e9eef5]">
          {stats.playerTitle.tagline}
        </p>
        <div className="mt-6 rounded-full border border-white/10 bg-[#0e141e] px-4 py-1.5 font-mono text-xs text-[#8f9cae]">
          Basis: {stats.playerTitle.basis}
        </div>
      </div>
    )
  })

  // 11. Summary share card PNG download
  slides.push({
    id: 'summary',
    bg: '#070a10',
    accent: '#5ee6b0',
    transition: 'fade',
    render: () => (
      <div className="flex w-full max-w-md flex-col items-center text-center">
        <div className="mb-2 font-mono text-xs font-semibold tracking-widest text-[#5ee6b0] uppercase">
          Share your 2026
        </div>
        <h2 className="font-display text-3xl font-extrabold text-[#e9eef5]">
          Summary Card
        </h2>

        {pngPreviewUrl ? (
          <img
            src={pngPreviewUrl}
            alt="Deadlock Atlas 2026 Wrapped summary card"
            className="mt-5 max-h-[340px] w-auto rounded-2xl border border-white/15 shadow-2xl"
          />
        ) : (
          <div className="mt-5 w-full rounded-2xl border border-[#5ee6b0]/25 bg-[#0e141e] p-5 text-left">
            <div className="font-mono text-[10px] font-bold text-[#5ee6b0]">
              DEADLOCK ATLAS // 2026 WRAPPED
            </div>
            <div className="mt-1 font-display text-2xl font-extrabold text-[#e9eef5]">
              {profile.name}
            </div>
            <div className="mt-1 text-xs font-semibold text-[#ffd166]">
              ★ {stats.playerTitle.title}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 font-mono text-xs">
              <div>
                <div className="text-[#8f9cae]">Matches</div>
                <div className="text-lg font-bold text-[#5ee6b0]">{stats.totalMatches}</div>
              </div>
              <div>
                <div className="text-[#8f9cae]">Hours</div>
                <div className="text-lg font-bold text-[#ffd166]">
                  {stats.hoursPlayed.toFixed(1)}
                </div>
              </div>
              <div>
                <div className="text-[#8f9cae]">Win Rate</div>
                <div className="text-lg font-bold text-[#e9eef5]">
                  {stats.winRate.toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-[#8f9cae]">Best Streak</div>
                <div className="text-lg font-bold text-[#7cc4f5]">
                  {stats.longestWinStreak}W
                </div>
              </div>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onDownloadPng}
          disabled={downloadingPng}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#5ee6b0] px-6 py-3 font-display text-sm font-bold text-[#04140e] transition-transform hover:bg-[#3dd6a0] active:scale-[0.98] disabled:opacity-60"
        >
          {downloadingPng ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Rendering PNG...
            </>
          ) : (
            <>
              <Download className="h-4 w-4" />
              Download PNG Card
            </>
          )}
        </button>
        {pngError && <p className="mt-2 text-xs text-[#ff6b7a]">{pngError}</p>}
      </div>
    )
  })

  return slides
}
