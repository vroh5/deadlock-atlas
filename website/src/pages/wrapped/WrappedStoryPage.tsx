import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pause,
  Play,
  RotateCcw
} from 'lucide-react'
import { AtlasLogo } from '@/components/AtlasLogo'
import {
  AtlasApiError,
  fetchWrappedBundle,
  type WrappedBundle
} from '@/lib/deadlockApi'
import { computeWrapped2026 } from '@/lib/wrappedStats'
import { renderShareCardDataUrl } from '@/lib/shareCard'
import { isValidAccountId } from '@/shared/steam'
import { usePrefersReducedMotion } from '@/lib/usePrefersReducedMotion'
import { buildWrappedSlides, type SlideDefinition } from './WrappedSlides'

const SLIDE_DURATION_MS = 6500

function getTransitionVariants(type: SlideDefinition['transition'], reduced: boolean) {
  if (reduced) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      exit: { opacity: 0 }
    }
  }
  switch (type) {
    case 'rise':
      return {
        initial: { opacity: 0, y: 28 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -20 }
      }
    case 'slideLeft':
      return {
        initial: { opacity: 0, x: 42 },
        animate: { opacity: 1, x: 0 },
        exit: { opacity: 0, x: -42 }
      }
    case 'zoom':
      return {
        initial: { opacity: 0, scale: 0.92 },
        animate: { opacity: 1, scale: 1 },
        exit: { opacity: 0, scale: 1.04 }
      }
    default:
      return {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0 }
      }
  }
}

export function WrappedStoryPage() {
  const { accountId: rawId } = useParams<{ accountId: string }>()
  const reduced = usePrefersReducedMotion()
  const numericId = Number(rawId)
  const validId = isValidAccountId(numericId) ? numericId : null

  const [bundle, setBundle] = useState<WrappedBundle | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [slideIdx, setSlideIdx] = useState(0)
  const [paused, setPaused] = useState(false)
  const [progress, setProgress] = useState(0)

  const [downloadingPng, setDownloadingPng] = useState(false)
  const [pngError, setPngError] = useState<string | null>(null)
  const [pngPreviewUrl, setPngPreviewUrl] = useState<string | null>(null)

  const touchStartX = useRef<number | null>(null)

  useEffect(() => {
    if (!validId) {
      setLoading(false)
      setError('That account ID is not valid. Use a SteamID3 number like 1850778099.')
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    setBundle(null)
    setSlideIdx(0)
    setProgress(0)
    setPngPreviewUrl(null)

    fetchWrappedBundle(validId)
      .then((data) => {
        if (!cancelled) setBundle(data)
      })
      .catch((err) => {
        if (cancelled) return
        setError(
          err instanceof AtlasApiError
            ? err.message
            : 'Could not load player data from api.deadlock-api.com.'
        )
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [validId])

  const stats = useMemo(() => {
    if (!bundle) return null
    return computeWrapped2026(bundle.history, bundle.heroes, bundle.rank)
  }, [bundle])

  const handleDownloadPng = useCallback(async () => {
    if (!bundle || !stats) return
    setDownloadingPng(true)
    setPngError(null)
    try {
      const url = await renderShareCardDataUrl(bundle.profile, stats)
      setPngPreviewUrl(url)
      const a = document.createElement('a')
      a.href = url
      a.download = `deadlock-atlas-2026-${bundle.profile.accountId}.png`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
    } catch {
      setPngError('Could not generate the PNG card in this browser.')
    } finally {
      setDownloadingPng(false)
    }
  }, [bundle, stats])

  const slides = useMemo(() => {
    if (!bundle || !stats) return []
    return buildWrappedSlides({
      profile: bundle.profile,
      stats,
      onDownloadPng: handleDownloadPng,
      downloadingPng,
      pngError,
      pngPreviewUrl
    })
  }, [bundle, stats, handleDownloadPng, downloadingPng, pngError, pngPreviewUrl])

  const goNext = useCallback(() => {
    setSlideIdx((i) => Math.min(slides.length - 1, i + 1))
    setProgress(0)
  }, [slides.length])

  const goPrev = useCallback(() => {
    setSlideIdx((i) => Math.max(0, i - 1))
    setProgress(0)
  }, [])

  // Pre-render PNG preview when reaching the summary slide
  useEffect(() => {
    const active = slides[slideIdx]
    if (!active || active.id !== 'summary' || pngPreviewUrl || !bundle || !stats) return
    renderShareCardDataUrl(bundle.profile, stats)
      .then((url) => setPngPreviewUrl(url))
      .catch(() => undefined)
  }, [slides, slideIdx, pngPreviewUrl, bundle, stats])

  // Auto-advance timer with progress bar
  useEffect(() => {
    if (!slides.length || paused || slideIdx >= slides.length - 1) return
    let raf = 0
    let last = performance.now()
    const step = (now: number) => {
      const dt = now - last
      last = now
      setProgress((prev) => {
        const next = prev + dt / SLIDE_DURATION_MS
        if (next >= 1) {
          goNext()
          return 0
        }
        return next
      })
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [slides.length, paused, slideIdx, goNext])

  // Keyboard controls
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ') {
        if (e.key === ' ') e.preventDefault()
        goNext()
      } else if (e.key === 'ArrowLeft') {
        goPrev()
      } else if (e.key.toLowerCase() === 'p') {
        setPaused((p) => !p)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goNext, goPrev])

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#070a10] px-6 text-center text-[#e9eef5]">
        <Loader2 className="h-8 w-8 animate-spin text-[#5ee6b0]" />
        <h1 className="mt-4 font-display text-xl font-bold">Loading 2026 Wrapped</h1>
        <p className="mt-1 font-mono text-xs text-[#8f9cae]">
          Fetching account {rawId} from api.deadlock-api.com
        </p>
      </div>
    )
  }

  if (error || !bundle) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#070a10] px-6 text-center text-[#e9eef5]">
        <AtlasLogo className="mb-5 h-12 w-12" />
        <h1 className="font-display text-2xl font-extrabold">Unable to load Wrapped</h1>
        <p className="mt-2 max-w-md text-sm text-[#8f9cae]">{error || 'Unknown player.'}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            to="/wrapped"
            className="rounded-xl bg-[#5ee6b0] px-5 py-2.5 font-display text-sm font-bold text-[#04140e]"
          >
            Try another player
          </Link>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-5 py-2.5 text-sm font-semibold text-[#e9eef5]"
          >
            <RotateCcw className="h-4 w-4" />
            Retry
          </button>
        </div>
      </div>
    )
  }

  if (!stats || slides.length === 0) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#070a10] px-6 text-center text-[#e9eef5]">
        <AtlasLogo className="mb-5 h-12 w-12" />
        <h1 className="font-display text-2xl font-extrabold">
          No 2026 matches found for {bundle.profile.name}
        </h1>
        <p className="mt-2 max-w-md text-sm text-[#8f9cae]">
          We only count valid scored matches played in 2026 (Ranked, Unranked, Street Brawl).
          {bundle.history.length > 0
            ? ` Found ${bundle.history.length} matches outside 2026 or unscored.`
            : ' Match history came back empty.'}
        </p>
        <Link
          to="/wrapped"
          className="mt-6 rounded-xl bg-[#5ee6b0] px-5 py-2.5 font-display text-sm font-bold text-[#04140e]"
        >
          Search another player
        </Link>
      </div>
    )
  }

  const currentSlide = slides[slideIdx]
  const variants = getTransitionVariants(currentSlide.transition, reduced)

  return (
    <div
      className="relative flex min-h-screen flex-col overflow-hidden text-[#e9eef5] transition-colors duration-700"
      style={{ backgroundColor: currentSlide.bg }}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null
      }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null) return
        const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current
        touchStartX.current = null
        if (Math.abs(dx) < 40) return
        if (dx < 0) goNext()
        else goPrev()
      }}
    >
      {/* Ambient slide glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/2 h-[540px] w-[780px] -translate-x-1/2 rounded-full opacity-20 blur-3xl transition-colors duration-700"
        style={{ background: `radial-gradient(circle, ${currentSlide.accent} 0%, transparent 70%)` }}
      />

      {/* Top progress bars & chrome */}
      <div className="relative z-20 mx-auto w-full max-w-4xl px-4 pt-4 sm:px-6">
        <div className="flex gap-1.5" role="tablist" aria-label="Story progress">
          {slides.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setSlideIdx(idx)
                setProgress(0)
              }}
              aria-label={`Go to slide ${idx + 1}`}
              className="h-1 flex-1 overflow-hidden rounded-full bg-white/15"
            >
              <div
                className="h-full rounded-full"
                style={{
                  backgroundColor: currentSlide.accent,
                  width:
                    idx < slideIdx
                      ? '100%'
                      : idx === slideIdx
                        ? `${Math.min(100, progress * 100)}%`
                        : '0%'
                }}
              />
            </button>
          ))}
        </div>

        <div className="mt-3 flex items-center justify-between">
          <Link
            to="/wrapped"
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-[#8f9cae] transition-colors hover:text-[#e9eef5]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Search</span>
          </Link>

          <div className="font-mono text-[11px] text-[#8f9cae]">
            {slideIdx + 1} / {slides.length}
          </div>

          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/25 px-2.5 py-1 font-mono text-[11px] font-medium text-[#e9eef5] transition-colors hover:border-white/30"
          >
            {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
            {paused ? 'Play' : 'Pause'}
          </button>
        </div>
      </div>

      {/* Tap navigation zones on mobile/desktop sides */}
      <button
        type="button"
        onClick={goPrev}
        disabled={slideIdx === 0}
        aria-label="Previous slide"
        className="absolute inset-y-20 left-0 z-10 w-1/5 cursor-pointer bg-transparent disabled:cursor-default sm:w-1/4"
      />
      <button
        type="button"
        onClick={goNext}
        disabled={slideIdx === slides.length - 1}
        aria-label="Next slide"
        className="absolute inset-y-20 right-0 z-10 w-1/5 cursor-pointer bg-transparent disabled:cursor-default sm:w-1/4"
      />

      {/* Slide stage */}
      <main className="relative z-20 mx-auto flex w-full max-w-3xl flex-1 items-center justify-center px-6 py-10">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentSlide.id}
            initial={variants.initial}
            animate={variants.animate}
            exit={variants.exit}
            transition={{ duration: reduced ? 0.15 : 0.42, ease: [0.16, 1, 0.3, 1] }}
            className="flex w-full justify-center"
          >
            {currentSlide.render()}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Bottom controls */}
      <div className="relative z-20 mx-auto flex w-full max-w-4xl items-center justify-between px-4 pb-6 sm:px-6">
        <button
          type="button"
          onClick={goPrev}
          disabled={slideIdx === 0}
          className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-black/25 px-3.5 py-2 text-xs font-semibold text-[#e9eef5] transition-colors hover:border-white/30 disabled:opacity-30"
        >
          <ChevronLeft className="h-4 w-4" />
          Prev
        </button>

        <span className="hidden font-mono text-[10px] text-[#8f9cae] sm:inline">
          Tap sides, swipe, or use ← / → arrows · P to pause
        </span>

        <button
          type="button"
          onClick={goNext}
          disabled={slideIdx === slides.length - 1}
          className="inline-flex items-center gap-1 rounded-xl px-4 py-2 font-display text-xs font-bold text-[#04140e] transition-transform active:scale-[0.98] disabled:opacity-30"
          style={{ backgroundColor: currentSlide.accent }}
        >
          Next
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
