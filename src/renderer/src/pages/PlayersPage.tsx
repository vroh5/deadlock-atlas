import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { ChevronRight, Lock, RefreshCw, Search, ShieldCheck, Swords, UserRoundSearch } from 'lucide-react'
import { getPlayerProfile } from '@/lib/data'
import { useAsync } from '@/lib/hooks'
import { navigate } from '@/lib/router'
import { useAtlas } from '@/state/AtlasContext'
import { cn } from '@/lib/utils'
import { FieldModeTabs, FieldPage } from '@/components/field'
import { Skeleton } from '@/components/ui/Feedback'
import { useToast } from '@/components/ui/Toast'
import { PlayerSearch, type RecentInput } from '@/components/players/PlayerSearch'
import { PlayerBanner } from '@/components/players/PlayerBanner'
import { MatchList } from '@/components/players/MatchList'
import { PlayerOverview, OverviewEmpty } from '@/components/players/PlayerOverview'
import { PlayerHeroesTab } from '@/components/players/PlayerHeroesTab'
import { PlayerPerformanceTab } from '@/components/players/PlayerPerformanceTab'
import { PlayerTeammatesTab } from '@/components/players/PlayerTeammatesTab'
import { addRecentPlayer, clearRecentPlayers, readRecentPlayers, type RecentPlayer } from '@/lib/recentPlayers'
import { readFavoritePlayers, toggleFavoritePlayer, type FavoritePlayer } from '@/lib/favoritePlayers'

const PRIVATE_PATTERN = /private|not public|hidden|forbidden|403/i
const STALE_AFTER_MS = 10 * 60 * 1000

type TabKey = 'overview' | 'matches' | 'heroes' | 'performance' | 'teammates'

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'overview', label: 'Overview' },
  { key: 'matches', label: 'Matches' },
  { key: 'heroes', label: 'Heroes' },
  { key: 'performance', label: 'Performance' },
  { key: 'teammates', label: 'Teammates' }
]

export function PlayersPage({ accountId }: { accountId?: number }): ReactNode {
  const [recents, setRecents] = useState<RecentPlayer[]>(() => readRecentPlayers())
  const [favorites, setFavorites] = useState<FavoritePlayer[]>(() => readFavoritePlayers())
  const onRecent = useCallback((player: RecentInput) => {
    setRecents(addRecentPlayer(player))
  }, [])
  const onClearRecents = useCallback(() => {
    clearRecentPlayers()
    setRecents([])
  }, [])
  const onToggleFavorite = useCallback((player: FavoritePlayer) => {
    setFavorites(toggleFavoritePlayer(player))
  }, [])

  return (
    <FieldPage>
      {accountId === undefined ? (
        <NoPlayer
          recents={recents}
          favorites={favorites}
          onRecent={onRecent}
          onClearRecents={onClearRecents}
          onToggleFavorite={onToggleFavorite}
        />
      ) : (
        <>
          <div className="f-panel mb-5 p-3 sm:p-4">
            <PlayerSearch
              variant="bar"
              recents={recents}
              favorites={favorites}
              onRecent={onRecent}
              onClearRecents={onClearRecents}
              onToggleFavorite={onToggleFavorite}
            />
          </div>
          <PlayerView
            key={accountId}
            accountId={accountId}
            onRecent={onRecent}
            favorites={favorites}
            onToggleFavorite={onToggleFavorite}
          />
        </>
      )}
    </FieldPage>
  )
}

/* ------------------------------------------------------------- no selection */

function NoPlayer({
  recents,
  favorites,
  onRecent,
  onClearRecents,
  onToggleFavorite
}: {
  recents: RecentPlayer[]
  favorites: FavoritePlayer[]
  onRecent: (player: RecentInput) => void
  onClearRecents: () => void
  onToggleFavorite: (player: FavoritePlayer) => void
}): ReactNode {
  const { settings, clearAccount } = useAtlas()
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  const stopTracking = async (): Promise<void> => {
    setBusy(true)
    await clearAccount()
    setBusy(false)
    toast.info('Stopped tracking', 'Atlas will no longer poll the live feed for this account.')
  }

  return (
    <>
      <section className="f-panel relative overflow-hidden p-5 sm:p-8 lg:p-10" aria-labelledby="players-search-head">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(70% 110% at 100% 0%, color-mix(in srgb, var(--f-amber) 14%, transparent), transparent 58%), radial-gradient(60% 90% at 0% 100%, color-mix(in srgb, var(--f-win) 11%, transparent), transparent 58%)'
          }}
        />
        <div className="relative z-10">
          <p className="f-kicker inline-flex items-center gap-2 text-[var(--f-win)]">
            <span className="size-1.5 rounded-full bg-[var(--f-win)]" aria-hidden /> Players
          </p>
          <h1
            id="players-search-head"
            className="f-display mt-3 max-w-[16ch] text-[34px] leading-[1.02] font-bold tracking-tight text-[var(--f-ink)] sm:text-[48px]"
          >
            Look up a player<span className="text-[var(--f-amber)]">.</span>
          </h1>
          <p className="mt-3 max-w-[56ch] text-[14px] leading-relaxed text-[var(--f-dim)] sm:text-[15px]">
            Search by Steam name, SteamID64, account ID or profile link. Open a profile for rank, charts, heroes, matches,
            performance and the players they meet. Atlas reads public match data only: no login, no API key, nothing installed
            into the game.
          </p>
          <div className="mt-6 max-w-[760px]">
            <PlayerSearch
              variant="page"
              recents={recents}
              favorites={favorites}
              onRecent={onRecent}
              onClearRecents={onClearRecents}
              onToggleFavorite={onToggleFavorite}
              autoFocus
            />
          </div>
        </div>
      </section>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="f-panel p-5" aria-labelledby="players-linked-head">
          <p className="f-kicker">My linked profile</p>
          {settings.accountId ? (
            <>
              <div className="mt-4 flex flex-wrap items-center gap-4">
                {settings.accountAvatar ? (
                  <img
                    src={settings.accountAvatar}
                    alt=""
                    loading="lazy"
                    className="size-14 shrink-0 rounded-2xl border border-[var(--f-line-2)] object-cover"
                    draggable={false}
                  />
                ) : (
                  <span className="f-display grid size-14 shrink-0 place-items-center rounded-2xl border border-[var(--f-line-2)] bg-[var(--f-panel-2)] text-[20px] font-bold text-[var(--f-amber)]">
                    {(settings.accountName ?? '?').slice(0, 1).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="f-display truncate text-[20px] leading-tight font-bold text-[var(--f-ink)]">
                    {settings.accountName ?? 'Player'}
                  </p>
                  <p className="f-num mt-1 text-[12px] text-[var(--f-mute)]">
                    Account ID {settings.accountId} · linked for the live overlay
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="f-btn f-btn--primary"
                  onClick={() => navigate(`/players/${settings.accountId}`)}
                >
                  Open my profile <ChevronRight className="size-3.5" aria-hidden />
                </button>
                <button type="button" className="f-btn f-btn--quiet" disabled={busy} onClick={() => void stopTracking()}>
                  {busy ? 'Stopping…' : 'Stop tracking'}
                </button>
              </div>
            </>
          ) : (
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <span className="grid size-14 shrink-0 place-items-center rounded-2xl border border-dashed border-[var(--f-line-2)] text-[var(--f-dim)]">
                <UserRoundSearch className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="f-display text-[16px] font-semibold text-[var(--f-ink)]">No linked profile yet.</p>
                <p className="mt-1 max-w-[58ch] text-[12.5px] leading-relaxed text-[var(--f-dim)]">
                  Search for your Steam account above, open the profile and select{' '}
                  <span className="font-medium text-[var(--f-ink)]">Track this player</span>. The live overlay will start on
                  its own when a match goes live.
                </p>
              </div>
            </div>
          )}
        </section>

        <aside className="f-panel p-5">
          <p className="f-display flex items-center gap-2 text-[13.5px] font-semibold text-[var(--f-ink)]">
            <ShieldCheck className="size-4 shrink-0 text-[var(--f-amber)]" aria-hidden /> Public data only
          </p>
          <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--f-dim)]">
            Profiles, match history, rank and performance come from Steam and the community Deadlock API. Atlas never asks for
            your Steam password, reads game memory, injects code or installs anything into the game.
          </p>
          <p className="mt-3 text-[12px] leading-relaxed text-[var(--f-dim)]">
            <span className="font-medium text-[var(--f-ink)]">Where is my SteamID64?</span> Open your Steam profile in a
            browser. The 17-digit number at the end of steamcommunity.com/profiles/… is your SteamID64. Paste it above or
            paste the whole link.
          </p>
        </aside>
      </div>
    </>
  )
}

/* ----------------------------------------------------------- selected player */

function PlayerView({
  accountId,
  onRecent,
  favorites,
  onToggleFavorite
}: {
  accountId: number
  onRecent: (player: RecentInput) => void
  favorites: FavoritePlayer[]
  onToggleFavorite: (player: FavoritePlayer) => void
}): ReactNode {
  const { settings, setAccount, clearAccount, mode, setMode } = useAtlas()
  const toast = useToast()
  const profile = useAsync(() => getPlayerProfile(accountId), [accountId])
  const [trackingBusy, setTrackingBusy] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [tab, setTab] = useState<TabKey>('overview')
  const data = profile.data
  const isTracked = settings.accountId === accountId
  const isFavorite = favorites.some((f) => f.accountId === accountId)

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    if (data) onRecent({ accountId: data.accountId, name: data.name, avatar: data.avatar })
  }, [data, onRecent])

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

  const toggleFavorite = (): void => {
    if (!data) return
    onToggleFavorite({ accountId: data.accountId, name: data.name, avatar: data.avatar })
  }

  if (profile.error && !data) {
    const isPrivate = PRIVATE_PATTERN.test(profile.error)
    return (
      <section className="f-panel px-5 py-10 text-center sm:px-8" aria-live="polite">
        <span className="mx-auto flex size-11 items-center justify-center rounded-xl border border-[var(--f-line)] text-[var(--f-dim)]">
          {isPrivate ? <Lock className="size-4" aria-hidden /> : <Swords className="size-4" aria-hidden />}
        </span>
        <h1 className="f-display mt-4 text-[24px] font-semibold tracking-tight text-[var(--f-ink)]">
          {isPrivate ? 'This profile is private.' : 'Could not load this profile.'}
        </h1>
        <p className="mx-auto mt-2 max-w-[48ch] text-[13px] leading-relaxed text-[var(--f-dim)]">
          {isPrivate
            ? 'Steam or the Deadlock API does not share this account’s match history. Set the Steam profile and game details to public, then try again.'
            : profile.error}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <button type="button" onClick={profile.reload} className="f-btn f-btn--primary">
            <RefreshCw className="size-3.5" aria-hidden /> Try again
          </button>
          <button type="button" onClick={() => navigate('/find')} className="f-btn">
            <Search className="size-3.5" aria-hidden /> Look up another player
          </button>
        </div>
        <p className="mt-5 text-[11.5px] text-[var(--f-mute)]">
          Source: deadlock-api.com player history and Steam public profile.
        </p>
      </section>
    )
  }

  if (!data) {
    return (
      <div aria-busy="true" aria-label="Loading player profile">
        <div className="f-panel p-5 sm:p-7">
          <div className="flex flex-wrap items-start gap-5">
            <Skeleton className="size-[84px] rounded-2xl sm:size-[96px]" />
            <div className="min-w-[200px] flex-1 space-y-3">
              <Skeleton className="h-3.5 w-32 rounded-md" />
              <Skeleton className="h-10 w-56 rounded-lg" />
              <Skeleton className="h-8 w-40 rounded-lg" />
              <div className="flex gap-2">
                <Skeleton className="h-9 w-36 rounded-lg" />
                <Skeleton className="h-9 w-32 rounded-lg" />
              </div>
            </div>
            <div className="grid w-full grid-cols-2 gap-2.5 xl:w-[380px]">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-[98px] rounded-lg" />
              ))}
            </div>
          </div>
        </div>
        <div className="mt-5 flex gap-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-28 rounded-lg" />
          ))}
        </div>
        <div className="mt-5 space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-[74px] rounded-[10px]" />
          ))}
        </div>
      </div>
    )
  }

  const ageMs = Math.max(0, now - data.fetchedAt)
  const stale = ageMs >= STALE_AFTER_MS
  const showModeTabs = tab === 'heroes' || tab === 'performance' || tab === 'teammates'

  return (
    <>
      {stale && (
        <p className="mb-3 inline-flex items-center gap-1.5 text-[11.5px] text-[var(--f-mute)]">
          <RefreshCw className="size-3.5" aria-hidden /> This profile was loaded a while ago. Select Refresh for the newest
          matches.
        </p>
      )}

      <PlayerBanner
        data={data}
        isTracked={isTracked}
        trackingBusy={trackingBusy}
        onToggleTrack={() => void (isTracked ? stopTracking() : track())}
        onRefresh={profile.reload}
        refreshing={profile.loading}
        now={now}
        isFavorite={isFavorite}
        onToggleFavorite={toggleFavorite}
      />

      {/* tabs */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--f-line)] pb-3">
        <div role="tablist" aria-label="Player sections" className="f-scroll -mx-1 flex max-w-full items-center gap-1 overflow-x-auto px-1 pb-0.5">
          {TABS.map((t) => {
            const active = tab === t.key
            const badge = t.key === 'matches' && data.matches.length > 0 ? data.matches.length : null
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                id={`player-tab-${t.key}`}
                aria-selected={active}
                aria-controls="player-tabpanel"
                onClick={() => setTab(t.key)}
                className={cn(
                  'f-tab f-num inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-[13px] font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--f-amber)]',
                  active && 'is-active'
                )}
              >
                {t.label}
                {badge !== null && <span className="text-[11px] text-[var(--f-mute)]">{badge}</span>}
              </button>
            )
          })}
        </div>
        {showModeTabs && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="f-kicker hidden sm:inline">Mode</span>
            <FieldModeTabs value={mode} onChange={setMode} />
          </div>
        )}
      </div>

      <div id="player-tabpanel" role="tabpanel" aria-labelledby={`player-tab-${tab}`} className="mt-5">
        {tab === 'overview' &&
          (data.matches.length === 0 && data.heroStats.length === 0 ? (
            <OverviewEmpty />
          ) : (
            <PlayerOverview profile={data} accountId={accountId} now={now} onOpenMatches={() => setTab('matches')} />
          ))}

        {tab === 'matches' && (
          <section aria-labelledby="player-matches-head">
            <div className="mb-4">
              <h2 id="player-matches-head" className="f-display text-[20px] leading-tight font-bold tracking-tight text-[var(--f-ink)]">
                Matches.
              </h2>
              <p className="mt-1 max-w-[80ch] text-[12px] leading-relaxed text-[var(--f-dim)]">
                {data.matches.length} public matches loaded, newest first. Filter by hero, mode, result or patch. Select a match
                to load its details on demand: all 12 players, items in buy order and a souls timeline.
              </p>
            </div>
            <MatchList
              matches={data.matches}
              accountId={accountId}
              now={now}
              filterable
              patches={data.patches}
              initialLimit={20}
            />
            {data.matches.length === 250 && (
              <p className="f-num mt-3 text-[11px] text-[var(--f-mute)]">
                The match history endpoint returns up to 250 recent matches. Older matches are not loaded.
              </p>
            )}
          </section>
        )}

        {tab === 'heroes' && <PlayerHeroesTab profile={data} accountId={accountId} mode={mode} />}
        {tab === 'performance' && <PlayerPerformanceTab profile={data} accountId={accountId} mode={mode} />}
        {tab === 'teammates' && <PlayerTeammatesTab accountId={accountId} mode={mode} />}
      </div>

      <p className="mt-6 border-t border-[var(--f-line)] pt-4 text-[11.5px] leading-relaxed text-[var(--f-mute)]">
        Source: deadlock-api.com public player, analytics and match endpoints, plus the Steam public profile. Atlas shows only
        data these endpoints return; stats that are missing for a match or player are hidden.
      </p>
    </>
  )
}
