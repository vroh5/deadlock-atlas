import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ArrowRight, Check, Clock3, Loader2, Radio, Search, Sparkles, Star, UserRoundSearch, X } from 'lucide-react'
import type { PlayerSearchHit } from '@shared/types'
import { parseSteamInput } from '@shared/steam'
import { resolvePlayer, searchPlayers } from '@/lib/data'
import { useDebounced } from '@/lib/hooks'
import { navigate } from '@/lib/router'
import { useAtlas } from '@/state/AtlasContext'
import { cn, errorMessage } from '@/lib/utils'
import { FieldEmpty, FieldKbd } from '@/components/field'
import { useToast } from '@/components/ui/Toast'
import type { RecentPlayer } from '@/lib/recentPlayers'
import type { FavoritePlayer } from '@/lib/favoritePlayers'

export interface RecentInput {
  accountId: number
  name: string
  avatar: string
}

/** Search bar with recent searches, ID shortcuts, Steam results and live tracking. */
export function PlayerSearch({
  variant,
  recents,
  favorites,
  onRecent,
  onClearRecents,
  onToggleFavorite,
  autoFocus = false
}: {
  variant: 'page' | 'bar'
  recents: RecentPlayer[]
  favorites: FavoritePlayer[]
  onRecent: (player: RecentInput) => void
  onClearRecents: () => void
  onToggleFavorite: (player: FavoritePlayer) => void
  autoFocus?: boolean
}): ReactNode {
  const { settings, setAccount } = useAtlas()
  const toast = useToast()
  const [input, setInput] = useState('')
  const debounced = useDebounced(input, 320)
  const [results, setResults] = useState<PlayerSearchHit[]>([])
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [touched, setTouched] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [resolving, setResolving] = useState(false)
  const [retryTick, setRetryTick] = useState(0)

  const parsed = useMemo(() => parseSteamInput(input.trim()), [input])
  const directId =
    parsed.kind === 'accountId' || parsed.kind === 'steam64' || parsed.kind === 'profileUrl' ? parsed.accountId : null
  const isVanity = parsed.kind === 'vanity'
  const q = debounced.trim()

  useEffect(() => {
    if (q.length < 2 || directId !== null || isVanity) {
      setResults([])
      setSearching(false)
      setError(null)
      return
    }
    let cancelled = false
    setSearching(true)
    setError(null)
    searchPlayers(q)
      .then((hits) => {
        if (!cancelled) setResults(hits)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(errorMessage(err))
          setResults([])
        }
      })
      .finally(() => {
        if (!cancelled) setSearching(false)
      })
    return () => {
      cancelled = true
    }
  }, [q, directId, isVanity, retryTick])

  useEffect(() => {
    if (input.trim().length >= 2) setTouched(true)
  }, [input])

  const openProfile = (accountId: number, name: string, avatar: string): void => {
    onRecent({ accountId, name, avatar })
    navigate(`/players/${accountId}`)
  }

  const track = async (accountId: number, name: string): Promise<void> => {
    setBusyId(accountId)
    const res = await setAccount(accountId)
    setBusyId(null)
    if (res.ok) {
      toast.success(`Now tracking ${name}`, 'The live overlay will appear automatically when a match goes live.')
    } else {
      toast.error('Could not track player', res.error)
    }
  }

  const openVanity = async (): Promise<void> => {
    if (!isVanity) return
    setResolving(true)
    try {
      const player = await resolvePlayer(input.trim())
      openProfile(player.accountId, player.name, player.avatar)
    } catch (err) {
      toast.error('Could not resolve that link', errorMessage(err))
    } finally {
      setResolving(false)
    }
  }

  const searchingNow = searching || (input.trim().length >= 2 && q !== input.trim() && !error)
  const nothingFound = touched && input.trim().length >= 2 && !searchingNow && !error && results.length === 0 && directId === null
  const showRecents = input.trim() === '' && recents.length > 0
  const showFavorites = input.trim() === '' && favorites.length > 0
  const big = variant === 'page'

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2.5">
        <label className={cn('f-field min-w-[240px] flex-1', big ? '!h-[54px] !px-4' : '!h-11')}>
          <Search className={cn('shrink-0 text-[var(--f-amber)]', big ? 'size-5' : 'size-4')} aria-hidden />
          <input
            autoFocus={autoFocus}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              if (isVanity) {
                void openVanity()
              } else if (directId !== null) {
                openProfile(directId, `Player ${directId}`, '')
              } else if (results.length > 0) {
                const hit = results[0]
                openProfile(hit.accountId, hit.name, hit.avatar)
              }
            }}
            placeholder="Steam name, SteamID64, account ID or profile URL..."
            aria-label="Search a Steam player by name, ID or profile URL"
            className={cn('f-input flex-1', big && '!text-[15px]')}
            spellCheck={false}
          />
          {searchingNow && <Loader2 className="size-4 shrink-0 animate-spin text-[var(--f-amber)]" aria-hidden />}
          {input && !searchingNow && (
            <button
              type="button"
              onClick={() => {
                setInput('')
                setTouched(false)
              }}
              className="f-icon-btn !size-7 !border-0"
              aria-label="Clear search"
            >
              <X className="size-4" aria-hidden />
            </button>
          )}
        </label>
        {big && (
          <span className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)] px-2.5 text-[11.5px] text-[var(--f-mute)]">
            Press <FieldKbd>Enter</FieldKbd> for IDs
          </span>
        )}
      </div>

      {/* recent searches */}
      {showRecents && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="f-kicker inline-flex items-center gap-1.5 pr-1">
            <Clock3 className="size-3.5" aria-hidden /> Recent searches
          </span>
          {recents.map((r) => (
            <button
              key={r.accountId}
              type="button"
              className="f-chip !h-8 max-w-[200px]"
              onClick={() => openProfile(r.accountId, r.name, r.avatar)}
              title={`Open ${r.name}`}
            >
              {r.avatar ? (
                <img src={r.avatar} alt="" loading="lazy" className="size-4 shrink-0 rounded-full object-cover" draggable={false} />
              ) : (
                <UserRoundSearch className="size-3.5 shrink-0" aria-hidden />
              )}
              <span className="truncate">{r.name}</span>
            </button>
          ))}
          <button type="button" className="f-btn f-btn--quiet !h-8 !px-2" onClick={onClearRecents}>
            Clear
          </button>
        </div>
      )}

      {/* favorite players */}
      {showFavorites && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="f-kicker inline-flex items-center gap-1.5 pr-1 text-[var(--f-amber)]">
            <Star className="size-3.5 fill-current" aria-hidden /> Favorite players
          </span>
          {favorites.map((f) => (
            <span key={f.accountId} className="inline-flex items-center">
              <button
                type="button"
                className="f-chip !h-8 !rounded-r-none !border-r-0 max-w-[190px]"
                onClick={() => openProfile(f.accountId, f.name, f.avatar)}
                title={`Open ${f.name}`}
              >
                {f.avatar ? (
                  <img src={f.avatar} alt="" loading="lazy" className="size-4 shrink-0 rounded-full object-cover" draggable={false} />
                ) : (
                  <UserRoundSearch className="size-3.5 shrink-0" aria-hidden />
                )}
                <span className="truncate">{f.name}</span>
              </button>
              <button
                type="button"
                onClick={() => onToggleFavorite(f)}
                className="f-icon-btn !h-8 !w-7 !rounded-l-none !border-l-0"
                title={`Remove ${f.name} from favorites`}
                aria-label={`Remove ${f.name} from favorites`}
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* direct account match */}
      {directId !== null && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-[var(--f-amber)]/30 bg-[var(--f-amber)]/[0.06] p-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-[var(--f-amber)]/30 text-[var(--f-amber)]">
            <Sparkles className="size-4" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-[var(--f-ink)]">Account ID {directId} recognised</p>
            <p className="mt-0.5 text-[11.5px] text-[var(--f-dim)]">Open the profile or track it in the live feed.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="f-btn !h-9 !px-3" onClick={() => openProfile(directId, `Player ${directId}`, '')}>
              Open profile
            </button>
            <button
              type="button"
              className="f-btn f-btn--primary !h-9 !px-3"
              disabled={busyId === directId || settings.accountId === directId}
              onClick={() => void track(directId, `Account ${directId}`)}
            >
              {busyId === directId ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : settings.accountId === directId ? (
                <Check className="size-3.5" aria-hidden />
              ) : (
                <Radio className="size-3.5" aria-hidden />
              )}
              {settings.accountId === directId ? 'Tracking' : 'Track account'}
            </button>
          </div>
        </div>
      )}

      {isVanity && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)] p-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-[var(--f-line)] text-[var(--f-dim)]">
            <UserRoundSearch className="size-4" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-[var(--f-ink)]">Custom Steam URL detected</p>
            <p className="mt-0.5 truncate text-[11.5px] text-[var(--f-dim)]">steamcommunity.com/id/{parsed.vanity}</p>
          </div>
          <button type="button" className="f-btn f-btn--primary !h-9 !px-3" disabled={resolving} onClick={() => void openVanity()}>
            {resolving ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <ArrowRight className="size-3.5" aria-hidden />}
            Resolve profile
          </button>
        </div>
      )}

      {error && (
        <div
          className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-[var(--f-loss)]/30 bg-[var(--f-loss)]/[0.07] px-3.5 py-2.5 text-[12px] text-[var(--f-loss)]"
          role="alert"
        >
          <span>{error}</span>
          <button type="button" onClick={() => setRetryTick((t) => t + 1)} className="font-medium hover:underline">
            Retry
          </button>
        </div>
      )}

      {results.length > 0 && (
        <div className="mt-3">
          <div className="flex items-center justify-between px-1 pb-2">
            <p className="f-kicker text-[var(--f-ink)]">Steam matches ({results.length})</p>
            <span className="text-[11px] text-[var(--f-mute)]">30-day activity is approximate</span>
          </div>
          <ul className="divide-y divide-[var(--f-line)] border-y border-[var(--f-line)]">
            {results.map((hit) => {
              const tracking = settings.accountId === hit.accountId
              return (
                <li key={hit.accountId} className="flex flex-wrap items-center gap-3 py-3">
                  {hit.avatar ? (
                    <img
                      src={hit.avatar}
                      alt=""
                      loading="lazy"
                      className="size-11 shrink-0 rounded-full border border-[var(--f-line)] object-cover"
                      draggable={false}
                    />
                  ) : (
                    <span className="grid size-11 shrink-0 place-items-center rounded-full border border-[var(--f-line)] text-[var(--f-dim)]">
                      <UserRoundSearch className="size-4" aria-hidden />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="f-display truncate text-[13.5px] font-semibold text-[var(--f-ink)]">{hit.name}</p>
                      {tracking && (
                        <span className="f-num inline-flex h-5 items-center rounded border border-[var(--f-amber)]/40 bg-[var(--f-amber)]/10 px-1.5 text-[11px] font-medium text-[var(--f-amber)]">
                          Tracking
                        </span>
                      )}
                    </div>
                    <p className="f-num mt-0.5 text-[11.5px] text-[var(--f-mute)]">
                      ID {hit.accountId}
                      {hit.matches30d !== null ? `, ${hit.matches30d} matches in the last 30 days` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {(() => {
                      const fav = favorites.some((f) => f.accountId === hit.accountId)
                      return (
                        <button
                          type="button"
                          className={cn('f-icon-btn', fav && '!border-[var(--f-amber)]/50 !text-[var(--f-amber)]')}
                          aria-pressed={fav}
                          aria-label={fav ? `Remove ${hit.name} from favorites` : `Add ${hit.name} to favorites`}
                          title={fav ? 'Remove from favorites' : 'Add to favorites'}
                          onClick={() => onToggleFavorite({ accountId: hit.accountId, name: hit.name, avatar: hit.avatar })}
                        >
                          <Star className={cn('size-3.5', fav && 'fill-current')} aria-hidden />
                        </button>
                      )
                    })()}
                    <button
                      type="button"
                      className="f-btn !h-9 !px-3"
                      onClick={() => openProfile(hit.accountId, hit.name, hit.avatar)}
                    >
                      View profile
                    </button>
                    <button
                      type="button"
                      className={cn('f-btn !h-9 !px-3', !tracking && 'f-btn--primary')}
                      disabled={busyId === hit.accountId || tracking}
                      onClick={() => void track(hit.accountId, hit.name)}
                    >
                      {busyId === hit.accountId ? (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden />
                      ) : tracking ? (
                        <Check className="size-3.5" aria-hidden />
                      ) : (
                        <Radio className="size-3.5" aria-hidden />
                      )}
                      {tracking ? 'Tracked' : 'Track'}
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {nothingFound && (
        <div className="mt-3">
          <FieldEmpty
            icon={<UserRoundSearch className="size-4" aria-hidden />}
            title={isVanity ? 'Use the button above to resolve this Steam URL' : `No Steam players matched "${input.trim()}"`}
            hint="Steam search needs a close name match. For the most reliable result, paste your Steam profile URL or SteamID64 instead."
          />
        </div>
      )}

      {big && !touched && input.trim().length === 0 && (
        <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
          {[
            { t: 'Steam name', d: 'Type the in-game persona name and pick from matches.' },
            { t: 'Profile link', d: 'Paste steamcommunity.com/profiles/… or /id/…' },
            { t: 'SteamID64', d: 'The 17-digit number from your Steam profile URL.' }
          ].map((c) => (
            <div key={c.t} className="rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)] p-3.5">
              <p className="f-display text-[12.5px] font-semibold text-[var(--f-ink)]">{c.t}</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--f-dim)]">{c.d}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
