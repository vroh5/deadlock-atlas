import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { Check, Loader2, Search, X } from 'lucide-react'
import type { ModeKey } from '@shared/types'
import { compactNumber, formatDuration, timeAgo } from '@shared/format'
import { parseSteamInput } from '@shared/steam'
import { getHeroStats, getPlayerProfile, resolvePlayer } from '@/lib/data'
import { useAsync } from '@/lib/hooks'
import { navigate } from '@/lib/router'
import { useAtlas } from '@/state/AtlasContext'
import { cn, errorMessage } from '@/lib/utils'
import { HeroAvatar } from '@/components/ui/HeroImage'
import { Skeleton } from '@/components/ui/Feedback'

gsap.registerPlugin(ScrollTrigger)

const LANDING_MODE: ModeKey = 'ranked'

const CHAPTERS = [
  { id: 'search', label: 'Search' },
  { id: 'route', label: 'Match log' },
  { id: 'heroes', label: 'Hero stats' },
  { id: 'again', label: 'Search again' }
] as const

type ChapterId = (typeof CHAPTERS)[number]['id']

function hueOf(heroId: number): number {
  return (heroId * 47 + 13) % 360
}

/** The line that draws itself on scroll. A route diagram, not a picture. */
function RouteLine(): ReactNode {
  const d =
    'M 24 330 C 110 330 132 252 204 252 S 304 296 366 256 S 462 150 544 166 S 652 214 712 158 S 822 78 876 70'
  const marks: Array<[number, number]> = [
    [24, 330],
    [204, 252],
    [366, 256],
    [544, 166],
    [712, 158],
    [876, 70]
  ]
  return (
    <svg
      className="mt-6 block h-auto w-full max-w-[900px]"
      viewBox="0 0 900 400"
      aria-hidden="true"
      focusable="false"
    >
      <g stroke="var(--f-line)" strokeWidth="1">
        {[80, 160, 240, 320].map((y) => (
          <line key={y} x1="0" y1={y} x2="900" y2={y} />
        ))}
        {[150, 300, 450, 600, 750].map((x) => (
          <line key={x} x1={x} y1="0" x2={x} y2="400" />
        ))}
      </g>
      <path d={d} fill="none" stroke="var(--f-line-2)" strokeWidth="1.5" strokeDasharray="2 7" strokeLinecap="round" />
      <path data-w-line d={d} fill="none" stroke="var(--f-amber)" strokeWidth="2.25" strokeLinecap="round" />
      {marks.map(([x, y], i) => (
        <g key={`${x}-${y}`} data-w-mark>
          <circle cx={x} cy={y} r="9" fill="var(--f-ground)" stroke="var(--f-line-2)" strokeWidth="1" />
          <circle cx={x} cy={y} r="3" fill={i === marks.length - 1 ? 'var(--f-amber)' : 'var(--f-ink)'} />
        </g>
      ))}
    </svg>
  )
}

/** Player search used on the first screen and again at the end of the page. */
function LandingSearch({ label }: { label: string }): ReactNode {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputId = `w-search-${label.replace(/\s+/g, '-').toLowerCase()}`

  const submit = async (e: FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault()
    const q = value.trim()
    if (!q || busy) return
    const parsed = parseSteamInput(q)
    if (parsed.kind === 'accountId' || parsed.kind === 'steam64' || parsed.kind === 'profileUrl') {
      navigate(`/players/${parsed.accountId}`)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const player = await resolvePlayer(q)
      navigate(`/players/${player.accountId}`)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="field-search" role="search" onSubmit={(e) => void submit(e)}>
      <label htmlFor={inputId} className="sr-only">
        Search a Deadlock player
      </label>
      <div className="field-search-box">
        <Search className="size-4 shrink-0 text-[var(--f-amber)]" aria-hidden />
        <input
          id={inputId}
          className="field-search-input"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Steam name, profile link, SteamID64 or account ID"
          autoComplete="off"
          spellCheck={false}
          aria-describedby={`${inputId}-error`}
        />
        {busy && <Loader2 className="size-4 shrink-0 animate-spin text-[var(--f-amber)]" aria-hidden />}
      </div>
      <button type="submit" className="f-btn f-btn--primary" disabled={busy || value.trim().length === 0}>
        {busy ? 'Looking up…' : 'Open profile'}
      </button>
      <p id={`${inputId}-error`} role={error ? 'alert' : undefined} className={cn('w-full text-[12px] text-[var(--f-loss)]', !error && 'sr-only')}>
        {error ?? ''}
      </p>
    </form>
  )
}

export function WelcomePage(): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null)
  const { settings } = useAtlas()
  const [chapter, setChapter] = useState<ChapterId>('search')

  const heroes = useAsync(() => getHeroStats(LANDING_MODE), [], { keepPrevious: true })
  const trackedId = settings.accountId
  const tracked = useAsync(
    () => (trackedId ? getPlayerProfile(trackedId).catch(() => null) : Promise.resolve(null)),
    [trackedId]
  )

  const topHeroes = (heroes.data?.list ?? []).slice(0, 6)
  const trackedProfile = tracked.data ?? null

  const goChapter = (id: ChapterId): void => {
    const scroller = document.getElementById('atlas-scroll')
    const target = rootRef.current?.querySelector<HTMLElement>(`#w-${id}`)
    if (!target) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const behavior: ScrollBehavior = reduce ? 'auto' : 'smooth'
    if (scroller) {
      const top = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 12
      scroller.scrollTo({ top, behavior })
    } else {
      target.scrollIntoView({ behavior, block: 'start' })
    }
  }

  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const scroller = document.getElementById('atlas-scroll') ?? undefined
    let raf = 0
    let settle = 0

    const ctx = gsap.context(() => {
      // Chapter highlight follows the section in view. No animation here.
      CHAPTERS.forEach((c) => {
        const el = root.querySelector<HTMLElement>(`#w-${c.id}`)
        if (!el) return
        ScrollTrigger.create({
          scroller,
          trigger: el,
          start: 'top 50%',
          end: 'bottom 50%',
          onEnter: () => setChapter(c.id),
          onEnterBack: () => setChapter(c.id)
        })
      })

      const mm = gsap.matchMedia()
      mm.add(
        {
          reduce: '(prefers-reduced-motion: reduce)',
          desktop: '(min-width: 900px)',
          mobile: '(max-width: 899px)'
        },
        (mctx) => {
          const cond = mctx.conditions as { reduce: boolean; desktop: boolean; mobile: boolean }
          if (cond.reduce) return

          const rows = gsap.utils.toArray<HTMLElement>('[data-w-hero-row]', root)
          const bars = gsap.utils.toArray<HTMLElement>('[data-w-bar]', root)

          if (cond.desktop) {
            // Large type drifts as you scroll past the opening screen.
            gsap.to('[data-w-open-type]', {
              yPercent: -12,
              opacity: 0.55,
              ease: 'none',
              scrollTrigger: { scroller, trigger: '#w-search', start: 'top top', end: 'bottom top', scrub: true }
            })
            // The route line draws itself as the section moves through the viewport.
            const line = root.querySelector<SVGPathElement>('[data-w-line]')
            if (line) {
              const len = line.getTotalLength()
              gsap.set(line, { strokeDasharray: len, strokeDashoffset: len })
              gsap.to(line, {
                strokeDashoffset: 0,
                ease: 'none',
                scrollTrigger: { scroller, trigger: '#w-route', start: 'top 72%', end: 'bottom 72%', scrub: 0.4 }
              })
            }
            gsap.from('[data-w-mark]', {
              scale: 0.4,
              opacity: 0,
              transformOrigin: 'center center',
              duration: 0.3,
              stagger: 0.1,
              ease: 'power2.out',
              scrollTrigger: { scroller, trigger: '#w-route', start: 'top 62%', once: true }
            })
          }

          // Hero stats arrive as the section enters view. Lighter move on phones.
          if (rows.length) {
            gsap.from(rows, {
              y: cond.desktop ? 18 : 10,
              opacity: 0,
              duration: cond.desktop ? 0.5 : 0.35,
              stagger: cond.desktop ? 0.07 : 0.04,
              ease: 'power2.out',
              scrollTrigger: { scroller, trigger: '#w-heroes', start: 'top 78%', once: true }
            })
          }
          if (bars.length) {
            gsap.from(bars, {
              scaleX: 0,
              transformOrigin: 'left center',
              duration: cond.desktop ? 0.7 : 0.4,
              stagger: cond.desktop ? 0.07 : 0.04,
              ease: 'power2.out',
              scrollTrigger: { scroller, trigger: '#w-heroes', start: 'top 78%', once: true }
            })
          }
        }
      )
    }, root)

    raf = window.requestAnimationFrame(() => ScrollTrigger.refresh())
    // Images and fonts can change the page height after the first paint.
    settle = window.setTimeout(() => ScrollTrigger.refresh(), 600)
    return () => {
      window.cancelAnimationFrame(raf)
      window.clearTimeout(settle)
      ctx.revert()
      ScrollTrigger.refresh()
    }
  }, [heroes.data, tracked.data])

  return (
    <div ref={rootRef} className="field">
      <div className="lg:grid lg:grid-cols-[168px_minmax(0,1fr)] lg:gap-10">
        {/* ------------------------------------------------------ chapter nav */}
        <nav className="w-chapters hidden lg:flex" aria-label="Page chapters">
          {CHAPTERS.map((c) => (
            <button
              key={c.id}
              type="button"
              className="w-chapter"
              aria-current={chapter === c.id ? 'true' : undefined}
              onClick={() => goChapter(c.id)}
            >
              <span className="w-chapter-tick" aria-hidden />
              {c.label}
            </button>
          ))}
        </nav>

        <div className="min-w-0">
          {/* ------------------------------------------------------- 1. search */}
          <section id="w-search" className="w-section flex min-h-[560px] flex-col justify-center pb-14 lg:min-h-[calc(100svh-200px)]">
            <div data-w-open-type>
              <h1 className="f-display text-[46px] leading-[1.02] font-bold tracking-tight text-[var(--f-ink)] sm:text-[68px] lg:text-[80px]">
                Your matches, mapped.
              </h1>
              <p className="mt-5 max-w-[46ch] text-[15px] leading-relaxed text-[var(--f-dim)] sm:text-[17px]">
                Search a player and read the whole match at a glance.
              </p>
            </div>
            <div className="mt-8">
              <LandingSearch label="First screen" />
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-[var(--f-mute)]">
              <span>Public match data from deadlock-api.com and Steam. No login needed.</span>
              {trackedProfile && (
                <button type="button" className="f-link font-medium text-[var(--f-amber)]" onClick={() => navigate(`/players/${trackedProfile.accountId}`)}>
                  Open {trackedProfile.name}’s profile
                </button>
              )}
            </div>
          </section>

          <div className="f-rule" />

          {/* -------------------------------------------------- 2. match history */}
          <section id="w-route" className="w-section py-14 lg:py-20">
            <h2 className="f-display text-[30px] leading-tight font-semibold tracking-tight text-[var(--f-ink)] sm:text-[40px]">
              From a name to the match log.
            </h2>
            <p className="mt-3 max-w-[52ch] text-[14px] leading-relaxed text-[var(--f-dim)]">
              The line runs from the search box to real recent matches. Every row opens the full scoreboard: both teams, items and net worth.
            </p>

            <RouteLine />

            <div className="f-panel mt-8 overflow-hidden" aria-live="polite">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-[var(--f-line)] px-4 py-3">
                <p className="f-display text-[14px] font-semibold text-[var(--f-ink)]">
                  {trackedId ? (trackedProfile ? `${trackedProfile.name}, recent matches` : 'Recent matches') : 'Recent matches'}
                </p>
                {trackedProfile && (
                  <p className="f-num text-[11.5px] text-[var(--f-mute)]">
                    {trackedProfile.totals.wins} wins, {trackedProfile.totals.losses} losses, {trackedProfile.totals.kda.toFixed(2)} KDA
                  </p>
                )}
              </div>

              {!trackedId ? (
                <p className="px-4 py-6 text-[13px] leading-relaxed text-[var(--f-dim)]">
                  No player is connected yet. Search for a player above to open a profile, then track that player to see their matches here.
                </p>
              ) : tracked.loading && !trackedProfile ? (
                <div className="space-y-2 p-4" aria-label="Loading recent matches">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <Skeleton key={i} className="h-9 w-full rounded-md" />
                  ))}
                </div>
              ) : !trackedProfile ? (
                <p className="px-4 py-6 text-[13px] leading-relaxed text-[var(--f-dim)]">
                  Could not load the tracked player’s matches right now. Open the profile to try again.
                </p>
              ) : trackedProfile.matches.length === 0 ? (
                <p className="px-4 py-6 text-[13px] leading-relaxed text-[var(--f-dim)]">
                  This account has no public match history yet.
                </p>
              ) : (
                <>
                  <table className="field-table">
                    <caption className="sr-only">Recent public matches</caption>
                    <thead>
                      <tr className="border-b border-[var(--f-line)]">
                        <th scope="col" className="w-[80px] py-2 pr-2 pl-4">
                          Result
                        </th>
                        <th scope="col" className="px-2 py-2">
                          Hero
                        </th>
                        <th scope="col" className="w-[86px] px-2 py-2 text-right">
                          K / D / A
                        </th>
                        <th scope="col" className="hidden w-[92px] px-2 py-2 text-right sm:table-cell">
                          Duration
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {trackedProfile.matches.slice(0, 5).map((m) => (
                        <tr key={m.matchId} className="field-row">
                          <td className="py-2 pr-2 pl-4 whitespace-nowrap">
                            <span
                              className={cn(
                                'f-num inline-flex items-center gap-1.5 text-[12px] font-semibold',
                                m.result === 'win' ? 'text-[var(--f-win)]' : m.result === 'loss' ? 'text-[var(--f-loss)]' : 'text-[var(--f-dim)]'
                              )}
                            >
                              {m.result === 'win' ? <Check className="size-3.5" aria-hidden /> : m.result === 'loss' ? <X className="size-3.5" aria-hidden /> : null}
                              {m.result === 'win' ? 'Win' : m.result === 'loss' ? 'Loss' : 'No result'}
                            </span>
                          </td>
                          <td className="px-2 py-2">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <HeroAvatar src={m.heroImage} name={m.heroName} hue={hueOf(m.heroId)} size="sm" />
                              <div className="min-w-0">
                                <p className="f-display truncate text-[13px] font-semibold text-[var(--f-ink)]">{m.heroName}</p>
                                <p className="f-num text-[11.5px] text-[var(--f-mute)] sm:hidden">
                                  {formatDuration(m.durationS)}, {timeAgo(m.startTime)}
                                </p>
                                <p className="text-[11.5px] text-[var(--f-mute)] max-sm:hidden">
                                  {m.modeLabel}, {timeAgo(m.startTime)}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="f-num px-2 py-2 text-right text-[12.5px] whitespace-nowrap text-[var(--f-ink)]">
                            {m.kills}/{m.deaths}/{m.assists}
                          </td>
                          <td className="f-num hidden px-2 py-2 text-right text-[12.5px] whitespace-nowrap text-[var(--f-dim)] sm:table-cell">
                            {formatDuration(m.durationS)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--f-line)] px-4 py-2.5">
                    <p className="text-[11.5px] text-[var(--f-mute)]">Latest {Math.min(5, trackedProfile.matches.length)} of {trackedProfile.matches.length} matches shown.</p>
                    <button type="button" className="f-btn f-btn--quiet !h-7 !px-2 text-[var(--f-amber)]" onClick={() => navigate(`/players/${trackedProfile.accountId}`)}>
                      Open full profile
                    </button>
                  </div>
                </>
              )}
            </div>
          </section>

          <div className="f-rule" />

          {/* ------------------------------------------------------ 3. hero stats */}
          <section id="w-heroes" className="w-section py-14 lg:py-20">
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
              <div>
                <h2 className="f-display text-[30px] leading-tight font-semibold tracking-tight text-[var(--f-ink)] sm:text-[40px]">
                  Who is winning this month.
                </h2>
                <p className="mt-3 max-w-[52ch] text-[14px] leading-relaxed text-[var(--f-dim)]">
                  The six highest win rates in ranked play over the last 30 days, from public match data.
                </p>
              </div>
              {heroes.data && (
                <p className="text-[11.5px] text-[var(--f-mute)]">
                  <span className="f-num">{compactNumber(heroes.data.totalMatches)}</span> matches analysed. Updated {timeAgo(heroes.data.updatedAt)}.
                </p>
              )}
            </div>

            <div className="f-panel mt-6 overflow-hidden">
              {heroes.error && !heroes.data ? (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-6">
                  <p className="max-w-[48ch] text-[13px] leading-relaxed text-[var(--f-dim)]">
                    Hero stats did not load: {heroes.error}
                  </p>
                  <button type="button" className="f-btn" onClick={heroes.reload}>
                    Try again
                  </button>
                </div>
              ) : topHeroes.length === 0 ? (
                <div className="space-y-2 p-4" aria-label="Loading hero stats">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <Skeleton key={i} className="h-10 w-full rounded-md" />
                  ))}
                </div>
              ) : (
                <table className="field-table">
                  <caption className="sr-only">Top heroes by ranked win rate, last 30 days</caption>
                  <thead>
                    <tr className="border-b border-[var(--f-line)]">
                      <th scope="col" className="w-[44px] py-2.5 pr-1 pl-4 text-right">
                        Rank
                      </th>
                      <th scope="col" className="px-2 py-2.5">
                        Hero
                      </th>
                      <th scope="col" className="w-[190px] px-2 py-2.5 text-right">
                        Win rate
                      </th>
                      <th scope="col" className="hidden w-[92px] px-2 py-2.5 text-right sm:table-cell">
                        Pick rate
                      </th>
                      <th scope="col" className="w-[92px] py-2.5 pr-4 text-right">
                        Matches
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {topHeroes.map((h) => (
                      <tr key={h.heroId} data-w-hero-row className="field-row">
                        <td className="f-num py-2.5 pr-1 pl-4 text-right text-[12px] text-[var(--f-mute)]">{h.rank}</td>
                        <td className="px-2 py-2.5">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <HeroAvatar src={h.image} name={h.name} hue={hueOf(h.heroId)} size="sm" />
                            <span className="f-display truncate text-[13px] font-semibold text-[var(--f-ink)]">{h.name}</span>
                          </div>
                          <button
                            type="button"
                            className="field-row-hit"
                            onClick={() => navigate(`/heroes/${h.heroId}`)}
                            aria-label={`Open ${h.name} hero page. ${h.winRate.toFixed(1)} percent win rate, ${h.pickRate.toFixed(1)} percent pick rate, ${compactNumber(h.matches)} matches.`}
                          />
                        </td>
                        <td className="px-2 py-2.5">
                          <div className="flex items-center justify-end gap-2.5">
                            <span className="w-bar-track hidden max-w-[92px] flex-1 sm:block" aria-hidden>
                              <span data-w-bar className="w-bar-fill" style={{ width: `${Math.min(100, Math.max(0, h.winRate))}%` }} />
                            </span>
                            <span className="f-num w-[52px] text-right text-[12.5px] font-semibold whitespace-nowrap text-[var(--f-win)]">
                              {h.winRate.toFixed(1)}%
                            </span>
                          </div>
                        </td>
                        <td className="f-num hidden px-2 py-2.5 text-right text-[12.5px] whitespace-nowrap text-[var(--f-dim)] sm:table-cell">
                          {h.pickRate.toFixed(1)}%
                        </td>
                        <td className="f-num py-2.5 pr-4 text-right text-[12.5px] whitespace-nowrap text-[var(--f-dim)]">
                          {compactNumber(h.matches)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <p className="mt-3 text-[11.5px] text-[var(--f-mute)]">
              Source: deadlock-api.com hero stats, ranked, last 30 days. Select a hero for its counters and builds.
            </p>
          </section>

          <div className="f-rule" />

          {/* ------------------------------------------------------- 4. search again */}
          <section id="w-again" className="w-section flex min-h-[380px] flex-col justify-center py-14 lg:py-20">
            <h2 className="f-display text-[34px] leading-[1.05] font-bold tracking-tight text-[var(--f-ink)] sm:text-[48px]">
              Look up the next player.
            </h2>
            <p className="mt-4 max-w-[46ch] text-[14px] leading-relaxed text-[var(--f-dim)]">
              Every profile opens with win rate, recent matches, hero pool and KDA trend.
            </p>
            <div className="mt-7">
              <LandingSearch label="End of page" />
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <button type="button" className="f-btn" onClick={() => navigate('/')}>
                Open Deadlock Atlas
              </button>
              <button type="button" className="f-btn f-btn--quiet" onClick={() => navigate('/heroes')}>
                Browse the hero table
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
