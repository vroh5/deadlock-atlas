import type { ReactNode } from 'react'
import {
  Check,
  ChevronRight,
  Clock3,
  Eye,
  Info,
  Monitor,
  Newspaper,
  Play,
  Settings2,
  ShieldCheck,
  Sparkles,
  Swords,
  TrendingUp,
  UserRoundSearch
} from 'lucide-react'
import { MODE_LABELS, type HeroStatView, type PatchNote } from '@shared/types'
import { compactNumber, formatDate, timeAgo } from '@shared/format'
import { navigate } from '@/lib/router'
import { getHome, getPatches, requestDemoOverlay } from '@/lib/data'
import { useAsync } from '@/lib/hooks'
import { useAtlas } from '@/state/AtlasContext'
import { Skeleton } from '@/components/ui/Feedback'
import { HeroAvatar } from '@/components/ui/HeroImage'
import { useToast } from '@/components/ui/Toast'
import {
  FieldBar,
  FieldError,
  FieldHeader,
  FieldKbd,
  FieldModeTabs,
  FieldPage,
  FieldRefresh,
  FieldTag,
  FieldTier
} from '@/components/field'

function hueOf(heroId: number): number {
  return (heroId * 47 + 13) % 360
}

export function HomePage(): ReactNode {
  const { mode, setMode, live, refreshLive } = useAtlas()
  const toast = useToast()
  const home = useAsync(() => getHome(mode), [mode], { keepPrevious: true })
  const patches = useAsync(() => getPatches(), [])

  const data = home.data
  const top = data?.top ?? []
  const mostPicked = data?.mostPicked ?? []
  const initialLoading = home.loading && !data

  const previewOverlay = async (): Promise<void> => {
    try {
      await requestDemoOverlay()
      toast.info('Demo overlay launched', 'Press the toggle hotkey or wait 90 seconds for it to close.')
    } catch {
      toast.error('Could not launch the demo overlay')
    }
  }

  return (
    <FieldPage>
      {/* -------------------------------------------------------- live indicator */}
      {live.match && (
        <section className="border-b border-[var(--f-line)] pb-8">
          <div className="flex items-center gap-4 px-4 py-3 rounded-lg border border-[var(--f-line-2)] bg-[var(--f-ground)]">
            <span className="flex h-2 w-2 rounded-full bg-[var(--f-win)] animate-pulse" aria-hidden />
            <span className="f-num text-[var(--f-win)]">
              Live match active: <span className="text-[var(--f-ink)]">{live.match.modeLabel}</span>
              · <span className="text-[var(--f-ink)]">{live.match.myHeroName}</span>
            </span>
            <button type="button" className="ml-auto f-btn f-btn--quiet" onClick={refreshLive}>
              Refresh <Clock3 className="ml-1 size-3.5" aria-hidden />
            </button>
          </div>
        </section>
      )}

      {/* -------------------------------------------------------- opening band */}
      <section className="border-b border-[var(--f-line)] pb-8">
        <div className="grid items-center gap-8 lg:grid-cols-[1.04fr_0.96fr]">
          <div className="min-w-0">
            <h1 className="f-display text-[32px] leading-[1.06] font-bold tracking-tight text-[var(--f-ink)] sm:text-[42px]">
              Know your next move before the match starts.
            </h1>
            <p className="mt-4 max-w-[54ch] text-[14px] leading-relaxed text-[var(--f-dim)]">
              Deadlock Atlas turns public match data into a tier list, hero deep-dives and patch impact, plus a live overlay
              that joins you in-game.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <button type="button" className="f-btn f-btn--primary" onClick={() => navigate('/find')}>
                <UserRoundSearch className="size-4" aria-hidden /> Find your profile
              </button>
              <button type="button" className="f-btn" onClick={() => void previewOverlay()}>
                <Play className="size-4" aria-hidden /> Preview live overlay
              </button>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11.5px] text-[var(--f-mute)]">
              <span>Auto-shows during your matches</span>
              <span className="inline-flex items-center gap-1">
                <FieldKbd>Ctrl</FieldKbd>
                <FieldKbd>Shift</FieldKbd>
                <FieldKbd>O</FieldKbd> toggle
              </span>
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="size-3.5" aria-hidden /> No game memory access
              </span>
            </div>
          </div>

          <HeroShowcase top={top} mostPicked={mostPicked} loading={initialLoading} mode={mode} />
        </div>
      </section>

      {/* ------------------------------------------------------ meta snapshot */}
      <section className="mt-9" aria-labelledby="home-meta-head">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div>
            <h2 id="home-meta-head" className="f-display text-[26px] leading-tight font-bold tracking-tight text-[var(--f-ink)] sm:text-[30px]">
              Who's winning right now
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--f-dim)]">
              {live.match ? (
                `Live match: <span className="text-[var(--f-win)]">${live.match.modeLabel}</span> - <span className="text-[var(--f-ink)]">${live.match.myHeroName}</span>`
              ) : (
                `Win rate, pick rate and tier over the last 30 days of public ${MODE_LABELS[mode]} matches.`
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <FieldModeTabs value={mode} onChange={setMode} />
            <FieldRefresh loading={home.loading} onClick={home.reload} label="Refresh meta snapshot" />
          </div>
        </div>

        {home.error && !data ? (
          <FieldError message={home.error} onRetry={home.reload} />
        ) : (
          <>
            <div className="f-panel grid sm:grid-cols-3" aria-label="Meta summary">
              <div className="border-b border-[var(--f-line)] px-4 py-3.5 sm:border-r sm:border-b-0">
                <p className="f-kicker">Matches analysed</p>
                <div className="mt-2 min-h-[32px]">
                  {initialLoading ? (
                    <Skeleton className="h-7 w-28 rounded-md" />
                  ) : data ? (
                    <p className="f-display f-num text-[26px] leading-none font-bold text-[var(--f-ink)]">
                      {compactNumber(data.totalMatches)}
                    </p>
                  ) : null}
                </div>
                <p className="mt-1.5 text-[11.5px] text-[var(--f-mute)]">All tracked public matches in the last 30 days</p>
              </div>
              <div className="border-b border-[var(--f-line)] px-4 py-3.5 sm:border-r sm:border-b-0">
                <p className="f-kicker">Highest win rate</p>
                <div className="mt-2 min-h-[32px]">
                  {initialLoading ? (
                    <Skeleton className="h-7 w-24 rounded-md" />
                  ) : top[0] ? (
                    <p className="f-display f-num text-[26px] leading-none font-bold text-[var(--f-win)]">
                      {top[0].winRate.toFixed(1)}
                      <span className="ml-0.5 text-[16px] text-[var(--f-dim)]">%</span>
                    </p>
                  ) : null}
                </div>
                <p className="mt-1.5 truncate text-[11.5px] text-[var(--f-mute)]">
                  {top[0] ? `${top[0].name}, ${compactNumber(top[0].matches)} matches` : 'Not enough data yet'}
                </p>
              </div>
              <div className="px-4 py-3.5">
                <p className="f-kicker">Most picked hero</p>
                <div className="mt-2 min-h-[32px]">
                  {initialLoading ? (
                    <Skeleton className="h-7 w-32 rounded-md" />
                  ) : mostPicked[0] ? (
                    <p className="f-display truncate text-[20px] leading-[32px] font-bold text-[var(--f-ink)]">{mostPicked[0].name}</p>
                  ) : null}
                </div>
                <p className="f-num mt-1.5 truncate text-[11.5px] text-[var(--f-mute)]">
                  {mostPicked[0]
                    ? `${mostPicked[0].pickRate.toFixed(1)}% pick rate, ${mostPicked[0].winRate.toFixed(1)}% win rate`
                    : 'Not enough data yet'}
                </p>
              </div>
            </div>

            <div className="f-panel mt-4 overflow-hidden">
              <div className="f-scroll overflow-x-auto">
                <table className="field-table">
                  <caption className="sr-only">Top heroes by {MODE_LABELS[mode]} win rate, last 30 days</caption>
                  <thead>
                    <tr className="border-b border-[var(--f-line)]">
                      <th scope="col" className="hidden w-[48px] py-2.5 pr-1 pl-4 text-right sm:table-cell">
                        Rank
                      </th>
                      <th scope="col" className="px-4 py-2.5 sm:pl-2">
                        Hero
                      </th>
                      <th scope="col" className="w-[150px] px-2 py-2.5 text-right">
                        Win rate
                      </th>
                      <th scope="col" className="hidden w-[92px] px-2 py-2.5 text-right md:table-cell">
                        Pick rate
                      </th>
                      <th scope="col" className="w-[88px] py-2.5 pr-4 text-right">
                        Matches
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {initialLoading
                      ? Array.from({ length: 6 }).map((_, i) => (
                          <tr key={i}>
                            <td colSpan={5} className="px-4 py-2">
                              <Skeleton className="h-9 w-full rounded-md" />
                            </td>
                          </tr>
                        ))
                      : top.map((hero) => <TopHeroRow key={hero.heroId} hero={hero} />)}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="f-panel mt-4 px-4 py-3.5">
              <p className="f-kicker">Most picked this month</p>
              {initialLoading ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Skeleton key={i} className="h-11 w-48 rounded-lg" />
                  ))}
                </div>
              ) : mostPicked.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {mostPicked.map((h) => (
                    <button
                      key={h.heroId}
                      type="button"
                      onClick={() => navigate(`/heroes/${h.heroId}`)}
                      className="f-chip !h-11 !gap-2.5 !rounded-lg !border-[var(--f-line)] !px-2"
                    >
                      <HeroAvatar src={h.image} name={h.name} hue={hueOf(h.heroId)} size="xs" className="size-7 rounded-lg" />
                      <span className="text-left leading-tight">
                        <span className="f-display block text-[12.5px] font-semibold text-[var(--f-ink)]">{h.name}</span>
                        <span className="f-num block text-[11px] text-[var(--f-mute)]">
                          {h.pickRate.toFixed(1)}% pick, {h.winRate.toFixed(1)}% win rate
                        </span>
                      </span>
                      <FieldTier tier={h.tier} />
                    </button>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-[12px] text-[var(--f-mute)]">No pick-rate data available for this mode yet.</p>
              )}
            </div>
          </>
        )}
      </section>

      {/* ---------------------------------------------------- overlay showcase */}
      <section className="mt-10" aria-labelledby="home-overlay-head">
        <div className="f-panel grid gap-6 p-5 sm:p-6 lg:grid-cols-[1.16fr_0.84fr] lg:items-center">
          <div className="min-w-0">
            <h2 id="home-overlay-head" className="f-display max-w-md text-[24px] leading-tight font-bold tracking-tight text-[var(--f-ink)]">
              Their draft, your counter sheet.
            </h2>
            <p className="mt-2 max-w-[62ch] text-[13px] leading-relaxed text-[var(--f-dim)]">
              Atlas puts a counter sheet on top of Deadlock. Pick the enemy heroes to see the best counter items for the
              team, ranked by how many enemies each item counters, plus a priority list for every enemy. Drag it by the
              header to move it away from your view.
            </p>
            <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
              {[
                ['Every enemy hero from the live match', <Swords key="i" className="size-3.5" aria-hidden />],
                ['Counter item picks for each enemy', <Sparkles key="i" className="size-3.5" aria-hidden />],
                ['Enemies ranked by threat to your hero', <TrendingUp key="i" className="size-3.5" aria-hidden />],
                ['Last 30 days of public match data', <Check key="i" className="size-3.5" aria-hidden />],
                ['Drag by the header to move', <Monitor key="i" className="size-3.5" aria-hidden />],
                ['Auto hide when the match ends', <Eye key="i" className="size-3.5" aria-hidden />]
              ].map(([label, icon]) => (
                <li key={label as string} className="flex items-center gap-2 text-[12px] text-[var(--f-dim)]">
                  <span className="shrink-0 text-[var(--f-amber)]">{icon}</span>
                  {label}
                </li>
              ))}
            </ul>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <button type="button" className="f-btn f-btn--primary" onClick={() => void previewOverlay()}>
                <Play className="size-4" aria-hidden /> Test overlay now
              </button>
              <button type="button" className="f-btn" onClick={() => navigate('/settings')}>
                <Settings2 className="size-4" aria-hidden /> Overlay settings
              </button>
              <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11.5px] text-[var(--f-mute)]">
                <span className="inline-flex items-center gap-1">
                  <FieldKbd>Ctrl</FieldKbd>
                  <FieldKbd>Shift</FieldKbd>
                  <FieldKbd>O</FieldKbd> toggle
                </span>
              </span>
            </div>
          </div>

          <OverlayMock top={top} mostPicked={mostPicked} />
        </div>
      </section>

      {/* ------------------------------------------------- updates + honesty */}
      <section className="mt-10 grid items-start gap-5 lg:grid-cols-[1.22fr_0.78fr]">
        <div className="f-panel p-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="f-display flex items-center gap-2 text-[18px] font-semibold tracking-tight text-[var(--f-ink)]">
                <Newspaper className="size-4 text-[var(--f-amber)]" aria-hidden /> Latest updates
              </h2>
              <p className="mt-1 text-[12px] text-[var(--f-dim)]">Patch notes and dev updates from Steam.</p>
            </div>
            <button type="button" className="f-btn f-btn--quiet !h-8 !px-2" onClick={() => navigate('/patches')}>
              All patches <ChevronRight className="size-3.5" aria-hidden />
            </button>
          </div>
          <div className="mt-4">
            {patches.loading && !patches.data ? (
              <div className="space-y-2.5" aria-busy="true" aria-label="Loading updates">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-[62px] rounded-lg" />
                ))}
              </div>
            ) : patches.error && !patches.data ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--f-line)] px-3.5 py-3" role="alert">
                <p className="text-[12px] text-[var(--f-dim)]">Updates did not load: {patches.error}</p>
                <button type="button" className="f-btn !h-8 !px-2" onClick={patches.reload}>
                  Try again
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[var(--f-line)] border-y border-[var(--f-line)]">
                {(patches.data ?? []).slice(0, 3).map((p) => (
                  <PatchRow key={p.id} patch={p} />
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="f-panel p-5">
          <h2 className="f-display flex items-center gap-2 text-[18px] font-semibold tracking-tight text-[var(--f-ink)]">
            <ShieldCheck className="size-4 text-[var(--f-amber)]" aria-hidden /> Honest about the data
          </h2>
          <p className="mt-1 text-[12px] text-[var(--f-dim)]">What Atlas can and cannot see.</p>
          <ul className="mt-4 space-y-3">
            {[
              {
                icon: <Info className="size-3.5" aria-hidden />,
                text: "Atlas finds your match in Deadlock's game log (add -condebug to the launch options in Steam). Enemy heroes come from the Mod Manager live bridge, or from the community API live stream. The Watch tab feed is a backup. If your match is not visible, Atlas stays on standby and keeps trying."
              },
              {
                icon: <Eye className="size-3.5" aria-hidden />,
                text: 'Per-player live KDA and net worth are not shown. The overlay shows the enemy heroes and the best counter items for your hero against each of them.'
              },
              {
                icon: <Monitor className="size-3.5" aria-hidden />,
                text: 'Exclusive fullscreen hides every overlay. Play Deadlock in Borderless Windowed mode for the HUD to appear.'
              }
            ].map((row, i) => (
              <li key={i} className="flex items-start gap-2.5 text-[12px] leading-relaxed text-[var(--f-dim)]">
                <span className="mt-0.5 shrink-0 text-[var(--f-amber)]">{row.icon}</span>
                <span>{row.text}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 border-t border-[var(--f-line)] pt-3 text-[11.5px] leading-relaxed text-[var(--f-mute)]">
            <span className="font-medium text-[var(--f-ink)]">Independent fan project.</span> Not affiliated with Valve. Data
            comes from the community-run Deadlock API and public Steam endpoints. Atlas never reads game memory, injects code,
            or automates input.
          </p>
        </div>
      </section>
    </FieldPage>
  )
}

/* ------------------------------------------------------------------ helpers */

function TopHeroRow({ hero }: { hero: HeroStatView }): ReactNode {
  const strong = hero.winRate >= 50
  return (
    <tr className="field-row">
      <td className="f-num hidden py-2.5 pr-1 pl-4 text-right text-[12px] text-[var(--f-mute)] sm:table-cell">{hero.rank}</td>
      <td className="py-2.5 pr-2 pl-4 sm:pl-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <HeroAvatar src={hero.image} name={hero.name} hue={hueOf(hero.heroId)} size="sm" />
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <span className="f-display truncate text-[13px] font-semibold text-[var(--f-ink)]">{hero.name}</span>
              <FieldTier tier={hero.tier} />
            </div>
            <p className="truncate text-[11.5px] text-[var(--f-mute)] capitalize max-sm:normal-case md:normal-case">
              {hero.pickRate.toFixed(1)}% pick, {compactNumber(hero.matches)} matches
            </p>
            <p className="hidden truncate text-[11.5px] text-[var(--f-mute)] capitalize md:block">{hero.role || 'Hero'}</p>
          </div>
        </div>
      </td>
      <td className="py-2.5 pr-2 pl-2">
        <div className="flex items-center justify-end gap-2.5">
          <FieldBar value={hero.winRate} tone={strong ? 'win' : 'loss'} className="hidden max-w-[72px] flex-1 sm:block" />
          <span className={cnNum(strong)}>
            {hero.winRate.toFixed(1)}%
          </span>
        </div>
      </td>
      <td className="f-num hidden px-2 py-2.5 text-right text-[12.5px] whitespace-nowrap text-[var(--f-dim)] md:table-cell">
        {hero.pickRate.toFixed(1)}%
      </td>
      <td className="f-num py-2.5 pr-4 text-right text-[12.5px] whitespace-nowrap text-[var(--f-dim)]">
        {compactNumber(hero.matches)}
      </td>
    </tr>
  )
}

function cnNum(strong: boolean): string {
  return strong
    ? 'f-num w-[52px] text-right text-[12.5px] font-semibold whitespace-nowrap text-[var(--f-win)]'
    : 'f-num w-[52px] text-right text-[12.5px] font-semibold whitespace-nowrap text-[var(--f-loss)]'
}

function HeroShowcase({
  top,
  mostPicked,
  loading,
  mode
}: {
  top: HeroStatView[]
  mostPicked: HeroStatView[]
  loading: boolean
  mode: 'ranked' | 'unranked' | 'brawl'
}): ReactNode {
  const featured = top[0]
  const second = mostPicked.find((h) => h.heroId !== featured?.heroId) ?? top[1]
  const third = top[2]

  if (loading || !featured) {
    return (
      <div className="f-panel p-5" aria-busy="true" aria-label="Loading top hero">
        <Skeleton className="h-4 w-32 rounded-md" />
        <div className="mt-4 flex items-center gap-3">
          <Skeleton className="size-16 rounded-xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-32 rounded-md" />
            <Skeleton className="h-3.5 w-24 rounded-md" />
          </div>
        </div>
        <Skeleton className="mt-5 h-10 w-40 rounded-md" />
        <Skeleton className="mt-5 h-14 w-full rounded-lg" />
      </div>
    )
  }

  return (
    <div className="f-panel overflow-hidden">
      <div className="p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="f-kicker">Top win rate, 30 days</p>
          <FieldTier tier={featured.tier} label />
        </div>
        <div className="mt-3 flex items-center gap-3.5">
          <HeroAvatar src={featured.image} name={featured.name} hue={hueOf(featured.heroId)} size="xl" className="size-16 rounded-xl" />
          <div className="min-w-0">
            <p className="f-display truncate text-[20px] font-bold tracking-tight text-[var(--f-ink)]">{featured.name}</p>
            <p className="text-[11.5px] text-[var(--f-dim)] capitalize">
              {featured.role || 'Hero'}, rank #{featured.rank} overall
            </p>
            <p className="f-num mt-1 text-[11.5px] text-[var(--f-mute)]">{MODE_LABELS[mode]}, {compactNumber(featured.matches)} matches</p>
          </div>
        </div>
        <div className="mt-4 flex items-end justify-between gap-3">
          <p className="f-display f-num text-[38px] leading-none font-bold text-[var(--f-ink)]">
            {featured.winRate.toFixed(1)}
            <span className="ml-0.5 text-[20px] text-[var(--f-dim)]">%</span>
          </p>
          <p className="f-num pb-1 text-[11.5px] text-[var(--f-mute)]">{featured.pickRate.toFixed(1)}% pick rate</p>
        </div>
        <FieldBar value={featured.winRate} tone="win" className="mt-3 h-1.5" />
      </div>

      <div className="grid grid-cols-2 border-t border-[var(--f-line)]">
        {second && (
          <button
            type="button"
            onClick={() => navigate(`/heroes/${second.heroId}`)}
            className="flex items-center gap-2.5 border-r border-[var(--f-line)] px-4 py-3 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--f-ink)_4%,transparent)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--f-amber)]"
          >
            <HeroAvatar src={second.image} name={second.name} hue={hueOf(second.heroId)} size="sm" className="rounded-lg" />
            <span className="min-w-0">
              <span className="f-kicker block">Most picked</span>
              <span className="f-display block truncate text-[13px] font-semibold text-[var(--f-ink)]">{second.name}</span>
              <span className="f-num block truncate text-[11px] text-[var(--f-mute)]">
                {second.pickRate.toFixed(1)}% pick, {second.winRate.toFixed(1)}% WR
              </span>
            </span>
          </button>
        )}
        {third && (
          <button
            type="button"
            onClick={() => navigate(`/heroes/${third.heroId}`)}
            className="flex items-center gap-2.5 px-4 py-3 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--f-ink)_4%,transparent)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--f-amber)]"
          >
            <TrendingUp className="size-4 shrink-0 text-[var(--f-amber)]" aria-hidden />
            <span className="min-w-0">
              <span className="f-kicker block">Also rising</span>
              <span className="f-display block truncate text-[13px] font-semibold text-[var(--f-ink)]">{third.name}</span>
              <span className="f-num block truncate text-[11px] text-[var(--f-mute)]">{third.winRate.toFixed(1)}% win rate</span>
            </span>
          </button>
        )}
      </div>
    </div>
  )
}

function OverlayMock({ top, mostPicked }: { top: HeroStatView[]; mostPicked: HeroStatView[] }): ReactNode {
  const pool = [...top, ...mostPicked].filter((h, i, arr) => arr.findIndex((x) => x.heroId === h.heroId) === i)
  const pick = (i: number): HeroStatView | null => (pool.length ? pool[i % pool.length] : null)
  const myHero = pick(0)
  const enemies = Array.from({ length: 4 }, (_, i) => pick(i + 1))
  const ready = pool.length > 1
  const threatTones = ['loss', 'amber', 'neutral', 'neutral'] as const
  const threatLabels = ['High threat', 'Medium threat', 'Low threat', 'Low threat']

  return (
    <div className="rounded-[10px] border border-[var(--f-line-2)] bg-[var(--f-ground)] p-3.5" aria-label="Live overlay preview">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid size-5 place-items-center rounded-md bg-[var(--f-amber)] text-[var(--f-amber-ink)]">
            <Sparkles className="size-3" aria-hidden />
          </span>
          <span className="f-display text-[12px] font-bold text-[var(--f-ink)]">Atlas</span>
          {myHero && (
            <>
              <span className="text-[11px] text-[var(--f-mute)]">Counters for</span>
              <HeroAvatar src={myHero.image} name={myHero.name} hue={hueOf(myHero.heroId)} size="xs" className="size-5" />
              <span className="truncate text-[11px] font-semibold text-[var(--f-ink)]">{myHero.name}</span>
            </>
          )}
        </div>
        <span className="f-num shrink-0 rounded border border-[var(--f-amber)]/40 bg-[var(--f-amber)]/10 px-1.5 py-0.5 text-[10px] font-medium text-[var(--f-amber)]">
          Live
        </span>
      </div>

      {ready ? (
        <ul className="mt-3 space-y-1.5">
          {enemies.map((h, i) =>
            h ? (
              <li key={h.heroId} className="flex items-center gap-2.5 rounded-lg border border-[var(--f-line)] bg-[var(--f-panel)] px-2 py-1.5">
                <HeroAvatar src={h.image} name={h.name} hue={hueOf(h.heroId)} size="sm" className="size-8" />
                <div className="w-[92px] min-w-0 shrink-0">
                  <p className="f-display truncate text-[12px] leading-tight font-semibold text-[var(--f-ink)]">{h.name}</p>
                  <span className="mt-1 inline-block">
                    <FieldTag tone={threatTones[i]}>{threatLabels[i]}</FieldTag>
                  </span>
                </div>
                <span className="ml-auto inline-flex items-center gap-1.5 px-2 py-1.5 text-[11px] font-medium text-[var(--f-ink)]">
                  <Sparkles className="size-3 text-[var(--f-amber)]" aria-hidden /> 2 counter items
                </span>
              </li>
            ) : null
          )}
        </ul>
      ) : (
        <p className="mt-3 rounded-lg border border-dashed border-[var(--f-line)] px-3 py-4 text-center text-[11.5px] text-[var(--f-mute)]">
          Enemy counters appear here when you are in a match.
        </p>
      )}
    </div>
  )
}

function PatchRow({ patch }: { patch: PatchNote }): ReactNode {
  const [month, day] = formatDate(patch.date).split(' ')
  return (
    <button
      type="button"
      onClick={() => navigate('/patches')}
      className="flex w-full items-start gap-3 py-3 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--f-ink)_3%,transparent)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--f-amber)]"
    >
      <span className="f-num flex size-10 shrink-0 flex-col items-center justify-center rounded-lg border border-[var(--f-line)] text-center">
        <span className="text-[10px] leading-tight text-[var(--f-mute)]">{month}</span>
        <span className="text-[13px] leading-none font-bold text-[var(--f-ink)]">{day}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="f-display truncate text-[13px] font-semibold text-[var(--f-ink)]">{patch.title}</span>
          <span className="shrink-0 text-[11px] text-[var(--f-mute)]">{timeAgo(patch.date)}</span>
        </span>
        <span className="mt-0.5 line-clamp-2 block text-[11.5px] leading-relaxed text-[var(--f-dim)]">{patch.excerpt}</span>
      </span>
      <ChevronRight className="mt-1 size-3.5 shrink-0 text-[var(--f-mute)]" aria-hidden />
    </button>
  )
}