import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { ArrowLeft, ArrowRight, Loader2, Search, Sparkles } from 'lucide-react'
import { AtlasLogo } from '@/components/AtlasLogo'
import { PointerBlur } from '@/components/PointerBlur'
import { Footer } from '@/components/Footer'
import {
  AtlasApiError,
  resolveSteamInputToAccountId,
  type PlayerSearchHit
} from '@/lib/deadlockApi'
import { usePrefersReducedMotion } from '@/lib/usePrefersReducedMotion'

export function WrappedSearchPage() {
  const navigate = useNavigate()
  const reduced = usePrefersReducedMotion()
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hits, setHits] = useState<PlayerSearchHit[]>([])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = input.trim()
    if (!trimmed) {
      setError('Enter a Steam name, profile link, SteamID64, or account ID.')
      return
    }
    setLoading(true)
    setError(null)
    setHits([])

    try {
      const result = await resolveSteamInputToAccountId(trimmed)
      if (result.kind === 'resolved') {
        navigate(`/wrapped/${result.accountId}`)
        return
      }
      setHits(result.hits)
    } catch (err) {
      if (err instanceof AtlasApiError) {
        setError(err.message)
      } else {
        setError('Could not look up that player right now. Please try again.')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col bg-[#070a10] text-[#e9eef5]">
      <PointerBlur color="rgba(94, 230, 176, 0.14)" />

      {/* Header */}
      <header className="relative z-10 border-b border-white/10 bg-[#070a10]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4 sm:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <AtlasLogo className="h-8 w-8" />
            <span className="font-display text-sm font-bold tracking-tight">Deadlock Atlas</span>
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-[#8f9cae] transition-colors hover:border-[#5ee6b0]/40 hover:text-[#e9eef5]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back home
          </Link>
        </div>
      </header>

      {/* Main Search Hero */}
      <main className="atlas-grid-bg relative z-10 flex flex-1 items-center justify-center px-5 py-16 sm:px-8">
        <motion.div
          initial={reduced ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-xl"
        >
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#ffd166]/30 bg-[#ffd166]/10 px-3.5 py-1 font-mono text-[11px] font-semibold text-[#ffd166]">
            <Sparkles className="h-3.5 w-3.5" />
            2026 YEAR IN DEADLOCK
          </div>

          <h1 className="font-display text-4xl font-extrabold tracking-tight sm:text-5xl">
            Get your <span className="text-[#5ee6b0]">2026 Wrapped</span>
          </h1>
          <p className="mt-3 max-w-lg text-sm leading-relaxed text-[#8f9cae] sm:text-base">
            Paste your Steam name, profile URL, SteamID64, or numeric account ID to replay your
            2026 matches as a full-screen story and download a shareable PNG card.
          </p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-3">
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#8f9cae]" />
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Account ID, SteamID64, URL, or name..."
                  className="w-full rounded-xl border border-white/15 bg-[#0e141e] py-3.5 pr-4 pl-11 text-sm text-[#e9eef5] placeholder-[#8f9cae]/70 transition-colors focus:border-[#5ee6b0] focus:outline-none"
                  aria-label="Steam name, profile link, or account ID"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#5ee6b0] px-6 py-3.5 font-display text-sm font-bold text-[#04140e] transition-transform hover:bg-[#3dd6a0] active:scale-[0.98] disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Searching
                  </>
                ) : (
                  <>
                    Build Wrapped
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-[#8f9cae]">
              <span>Try test account:</span>
              <button
                type="button"
                onClick={() => navigate('/wrapped/1850778099')}
                className="rounded-md border border-white/10 bg-[#0e141e] px-2.5 py-1 font-mono text-[11px] text-[#5ee6b0] transition-colors hover:border-[#5ee6b0]/50"
              >
                1850778099
              </button>
            </div>
          </form>

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-[#ff6b7a]/40 bg-[#ff6b7a]/10 px-4 py-3 text-sm text-[#ffb3bb]"
            >
              {error}
            </div>
          )}

          {hits.length > 0 && (
            <div className="mt-6 rounded-2xl border border-white/10 bg-[#0e141e] p-3">
              <div className="px-2 pb-2 font-mono text-[11px] font-semibold text-[#8f9cae] uppercase">
                Multiple players found — pick yours
              </div>
              <div className="space-y-1">
                {hits.map((hit) => (
                  <button
                    key={hit.accountId}
                    type="button"
                    onClick={() => navigate(`/wrapped/${hit.accountId}`)}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-white/5"
                  >
                    {hit.avatar ? (
                      <img
                        src={hit.avatar}
                        alt=""
                        className="h-9 w-9 rounded-lg border border-white/10 object-cover"
                      />
                    ) : (
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#131b28] font-mono text-xs font-bold text-[#5ee6b0]">
                        ?
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-[#e9eef5]">{hit.name}</div>
                      <div className="font-mono text-[11px] text-[#8f9cae]">
                        ID {hit.accountId}
                        {hit.matches30d !== null ? ` · ${hit.matches30d} matches (30d)` : ''}
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-[#5ee6b0]" />
                  </button>
                ))}
              </div>
            </div>
          )}

          <p className="mt-8 text-xs leading-relaxed text-[#8f9cae]/80">
            Counts only 2026 scored matches (Ranked, Unranked, and Street Brawl) from{' '}
            <code className="font-mono text-[#e9eef5]/80">api.deadlock-api.com</code>. No login
            required.
          </p>
        </motion.div>
      </main>

      <Footer />
    </div>
  )
}
