import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  Check,
  CircleHelp,
  Loader2,
  Radio,
  Search,
  ShieldCheck,
  Sparkles,
  UserRoundSearch,
  X
} from 'lucide-react'
import type { PlayerSearchHit } from '@shared/types'
import { parseSteamInput } from '@shared/steam'
import { resolvePlayer, searchPlayers } from '@/lib/data'
import { useDebounced } from '@/lib/hooks'
import { navigate, useRoute } from '@/lib/router'
import { useAtlas } from '@/state/AtlasContext'
import { cn, errorMessage } from '@/lib/utils'
import { FieldEmpty, FieldHeader, FieldKbd, FieldPage, FieldTag } from '@/components/field'
import { useToast } from '@/components/ui/Toast'

export function FindPage(): ReactNode {
  const route = useRoute()
  const initialQuery = route.name === 'find' ? (route.query ?? '') : ''
  const { settings, setAccount, clearAccount } = useAtlas()
  const toast = useToast()
  const [input, setInput] = useState(initialQuery)
  const debounced = useDebounced(input, 320)
  const [results, setResults] = useState<PlayerSearchHit[]>([])
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [touched, setTouched] = useState(initialQuery.trim().length > 0)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [resolving, setResolving] = useState(false)

  useEffect(() => {
    if (initialQuery) setInput(initialQuery)
  }, [initialQuery])

  const parsed = useMemo(() => parseSteamInput(input.trim()), [input])
  const directId =
    parsed.kind === 'accountId' || parsed.kind === 'steam64' || parsed.kind === 'profileUrl' ? parsed.accountId : null
  const isVanity = parsed.kind === 'vanity'
  const q = debounced.trim()

  useEffect(() => {
    if (q.length < 2 || directId !== null) {
      setResults([])
      setSearching(false)
      setError(null)
      return
    }
    if (isVanity) {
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
  }, [q, directId, isVanity])

  useEffect(() => {
    if (input.trim().length >= 2) setTouched(true)
  }, [input])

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
      navigate(`/players/${player.accountId}`)
    } catch (err) {
      toast.error('Could not resolve that link', errorMessage(err))
    } finally {
      setResolving(false)
    }
  }

  const searchingNow = searching || (input.trim().length >= 2 && q !== input.trim() && !error)
  const nothingFound = touched && input.trim().length >= 2 && !searchingNow && !error && results.length === 0 && directId === null

  return (
    <FieldPage>
      <FieldHeader
        title="Find a Steam account."
        description="Search by Steam name, or paste a SteamID64, account ID or profile link. Atlas reads public match data only: no login, no API key, nothing installed into the game."
      />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          {/* ------------------------------------------------------- search box */}
          <div className="f-panel p-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="f-field h-12 min-w-[240px] flex-1">
                <Search className="size-[18px] shrink-0 text-[var(--f-amber)]" aria-hidden />
                <input
                  autoFocus
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && isVanity) void openVanity()
                    if (e.key === 'Enter' && directId !== null) navigate(`/players/${directId}`)
                  }}
                  placeholder="Steam name, SteamID64, account ID or profile URL..."
                  aria-label="Steam name, SteamID64, account ID or profile URL"
                  className="f-input h-full flex-1 text-[14px]"
                  spellCheck={false}
                />
                {searchingNow && <Loader2 className="size-4 animate-spin text-[var(--f-amber)]" aria-hidden />}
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
              <span className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)] px-2.5 text-[11.5px] text-[var(--f-mute)]">
                Press <FieldKbd>Enter</FieldKbd> for IDs
              </span>
            </div>

            {/* direct account match */}
            {directId !== null && (
              <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-[var(--f-amber)]/30 bg-[var(--f-amber)]/[0.06] p-3.5">
                <span className="flex size-10 items-center justify-center rounded-lg border border-[var(--f-amber)]/30 text-[var(--f-amber)]">
                  <Sparkles className="size-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-[var(--f-ink)]">Account ID {directId} recognised</p>
                  <p className="mt-0.5 text-[11.5px] text-[var(--f-dim)]">
                    Open the profile or start tracking it in the live feed.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className="f-btn !h-9 !px-3" onClick={() => navigate(`/players/${directId}`)}>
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
              <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-[var(--f-line)] bg-[var(--f-ground)] p-3.5">
                <span className="flex size-10 items-center justify-center rounded-lg border border-[var(--f-line)] text-[var(--f-dim)]">
                  <UserRoundSearch className="size-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-[var(--f-ink)]">Custom Steam URL detected</p>
                  <p className="mt-0.5 truncate text-[11.5px] text-[var(--f-dim)]">
                    steamcommunity.com/id/{parsed.vanity}
                  </p>
                </div>
                <button
                  type="button"
                  className="f-btn f-btn--primary !h-9 !px-3"
                  disabled={resolving}
                  onClick={() => void openVanity()}
                >
                  {resolving ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <ArrowRight className="size-3.5" aria-hidden />}
                  Resolve profile
                </button>
              </div>
            )}

            {/* error */}
            {error && (
              <div
                className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-[var(--f-loss)]/30 bg-[var(--f-loss)]/[0.07] px-3.5 py-2.5 text-[12px] text-[var(--f-loss)]"
                role="alert"
              >
                <span>{error}</span>
                <button type="button" onClick={() => setInput((v) => v + ' ')} className="font-medium hover:underline">
                  Retry
                </button>
              </div>
            )}

            {/* results */}
            <div className="mt-3">
              {results.length > 0 && (
                <div>
                  <div className="flex items-center justify-between px-1 pb-2">
                    <p className="f-kicker text-[var(--f-ink)]">Steam matches ({results.length})</p>
                    <span className="text-[11px] text-[var(--f-mute)]">30-day activity is approximate</span>
                  </div>
                  <ul className="divide-y divide-[var(--f-line)] border-y border-[var(--f-line)]">
                    {results.map((hit) => {
                      const tracking = settings.accountId === hit.accountId
                      return (
                        <li key={hit.accountId} className="flex flex-wrap items-center gap-3 py-3">
                          <img
                            src={hit.avatar}
                            alt=""
                            className="size-11 shrink-0 rounded-full border border-[var(--f-line)] object-cover"
                            draggable={false}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="f-display truncate text-[13.5px] font-semibold text-[var(--f-ink)]">{hit.name}</p>
                              {tracking && <FieldTag tone="amber">Tracking</FieldTag>}
                            </div>
                            <p className="f-num mt-0.5 text-[11.5px] text-[var(--f-mute)]">
                              ID {hit.accountId}
                              {hit.matches30d !== null ? `, ${hit.matches30d} matches in the last 30 days` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button type="button" className="f-btn !h-9 !px-3" onClick={() => navigate(`/players/${hit.accountId}`)}>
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
                                <Check className="size-3.5 text-[var(--f-win)]" aria-hidden />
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
                <FieldEmpty
                  icon={<UserRoundSearch className="size-4" aria-hidden />}
                  title={isVanity ? 'Use the button above to resolve this Steam URL' : `No Steam players matched "${input.trim()}"`}
                  hint="Steam search needs a close name match. For the most reliable result, paste your Steam profile URL or SteamID64 instead."
                />
              )}

              {!touched && input.trim().length === 0 && (
                <div className="mt-1 grid gap-2.5 sm:grid-cols-3">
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
          </div>
        </div>

        {/* --------------------------------------------------------- side rail */}
        <aside className="space-y-4">
          <div className="f-panel p-4">
            <p className="f-kicker">Currently tracked</p>
            {settings.accountId ? (
              <>
                <div className="mt-3 flex items-center gap-3">
                  {settings.accountAvatar ? (
                    <img
                      src={settings.accountAvatar}
                      alt=""
                      className="size-11 rounded-full border border-[var(--f-line)] object-cover"
                    />
                  ) : (
                    <span className="f-num grid size-11 place-items-center rounded-full border border-[var(--f-line)] text-[14px] font-bold text-[var(--f-amber)]">
                      {(settings.accountName ?? '?').slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="f-display truncate text-[13px] font-semibold text-[var(--f-ink)]">
                      {settings.accountName ?? 'Player'}
                    </p>
                    <p className="f-num mt-0.5 text-[11px] text-[var(--f-mute)]">ID {settings.accountId}</p>
                  </div>
                </div>
                <div className="mt-3.5 flex gap-2">
                  <button
                    type="button"
                    className="f-btn !h-9 flex-1 !px-3"
                    onClick={() => navigate(`/players/${settings.accountId}`)}
                  >
                    View profile
                  </button>
                  <button
                    type="button"
                    className="f-btn f-btn--quiet !h-9 !px-3"
                    onClick={async () => {
                      await clearAccount()
                      toast.info('Stopped tracking')
                    }}
                  >
                    Stop
                  </button>
                </div>
              </>
            ) : (
              <p className="mt-2 text-[12px] leading-relaxed text-[var(--f-dim)]">
                No account connected yet. Pick a player from the results and select{' '}
                <span className="font-medium text-[var(--f-ink)]">Track</span> to light up the live overlay.
              </p>
            )}
          </div>

          <div className="f-panel p-4">
            <p className="f-display flex items-center gap-2 text-[13px] font-semibold text-[var(--f-ink)]">
              <ShieldCheck className="size-4 shrink-0 text-[var(--f-amber)]" aria-hidden /> Public data only
            </p>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-[var(--f-dim)]">
              Profiles, match history and rank come from Steam and the community Deadlock API. Atlas never asks for your Steam
              password or installs anything into the game.
            </p>
          </div>
          <div className="f-panel p-4">
            <p className="f-display flex items-center gap-2 text-[13px] font-semibold text-[var(--f-ink)]">
              <CircleHelp className="size-4 shrink-0 text-[var(--f-amber)]" aria-hidden /> Where is my SteamID64?
            </p>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-[var(--f-dim)]">
              Open your Steam profile in a browser. The 17-digit number at the end of steamcommunity.com/profiles/… is your
              SteamID64. Paste it above or paste the whole link.
            </p>
          </div>
        </aside>
      </div>
    </FieldPage>
  )
}
