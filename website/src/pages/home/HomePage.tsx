import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { motion } from 'motion/react'
import {
  ArrowRight,
  Download,
  ExternalLink,
  ImageOff,
  Sparkles
} from 'lucide-react'
import { AtlasLogo } from '@/components/AtlasLogo'
import { CounterOverlay } from '@/components/CounterPanel'
import {
  COUNTER_ITEMS,
  COUNTER_HEROES,
  collectHeroCounterItemNames,
  heroPortraitSrc,
  heroPortraitFallbackSrc,
  heroRingColor,
  itemIconSrc,
  itemIconFallbackSrc,
  categoryColorForItem
} from '@/shared/counterItems'
import { PointerBlur } from '@/components/PointerBlur'
import { Footer } from '@/components/Footer'
import {
  fetchLatestGitHubRelease,
  GITHUB_URL,
  type LatestRelease
} from '@/lib/deadlockApi'
import { usePrefersReducedMotion } from '@/lib/usePrefersReducedMotion'

gsap.registerPlugin(ScrollTrigger)

interface StoryChapter {
  id: string
  index: string
  eyebrow: string
  title: string
  description: string
  accent: string
  points: string[]
  screenshot: string | null
  screenshotAlt: string
  missingLabel?: string
  imageScale?: number
  imageOrigin?: string
}

const CHAPTERS: StoryChapter[] = [
  {
    id: 'live-overlay',
    index: '01',
    eyebrow: 'Live Overlay',
    title: 'Stays over Deadlock. Clicks pass straight through.',
    description:
      'A transparent, frameless, always-on-top window for Borderless Windowed mode. Lock it with Ctrl+Shift+L so every click reaches the game; unlock anytime to drag, resize, or check your enemy lineup.',
    accent: '#5ee6b0',
    points: [
      'Reads public feeds and local -condebug logs — zero memory reading',
      'Supports Mod Manager [DMM-LIVE] bridge, live API stream, and Watch tab backup',
      'Toggle visibility anywhere with Ctrl+Shift+O'
    ],
    screenshot: '/screenshots/counter-items-overlay.png',
    screenshotAlt: 'Deadlock Atlas transparent overlay showing counter items',
    imageScale: 1.0,
    imageOrigin: 'center center'
  },
  {
    id: 'counter-items',
    index: '02',
    eyebrow: 'Counter Items',
    title: 'Ranked team counters in one glance.',
    description:
      'Open Live to pull opponent heroes from your active match—or pick up to six enemy heroes manually—and Atlas immediately ranks the items that cover the most threats, broken down by deadlockitembuilder.com priority order and 13 item categories.',
    accent: '#ffd166',
    points: [
      '44 heroes × 5 ordered counter items bundled locally',
      'Filter by Healing, Debuffs & CC, Gunners, Casters, and more',
      'Zero scroll clutter, always dark high-contrast surface'
    ],
    screenshot: '/screenshots/counter-items-overlay.png',
    screenshotAlt: 'Deadlock Atlas counter items panel zoomed on team rankings',
    imageScale: 1.12,
    imageOrigin: 'center top'
  },
  {
    id: 'hero-stats',
    index: '03',
    eyebrow: 'Hero Stats',
    title: '30-day meta snapshots without the browser tabs.',
    description:
      'Track Ranked, Unranked, and Street Brawl separately. Jump into hero win rates, pick rates, matchups, community builds, ability upgrade orders, and Early / Mid / Late counter item picks.',
    accent: '#5ee6b0',
    points: [
      'Role and S–D tier bucket filters across every active hero',
      'Win-rate bars for counters and favoured matchups',
      'Item win rates, pick rates, and average buy times'
    ],
    screenshot: '/screenshots/home-dashboard.png',
    screenshotAlt: 'Deadlock Atlas desktop home dashboard showing hero stats',
    imageScale: 1.0,
    imageOrigin: 'center center'
  },
  {
    id: 'patch-impact',
    index: '04',
    eyebrow: 'Patch Impact',
    title: 'See which heroes moved after every update.',
    description:
      'Steam patch notes for Deadlock cleaned into readable text, paired with a Patch Impact view comparing ranked hero and item win rates 14 days before a patch versus up to 7 days after.',
    accent: '#ffd166',
    points: [
      'Sourced directly from Steam News for app ID 1422450',
      'Side-by-side before/after ranked win rate deltas',
      'No manual wiki checking after balance updates'
    ],
    screenshot: null,
    screenshotAlt: 'Patch impact screenshot not yet supplied',
    missingLabel: 'Patch Impact screenshot requested (not yet in docs/screenshots/)'
  },
  {
    id: 'player-profiles',
    index: '05',
    eyebrow: 'Player Profiles',
    title: 'Look up any Steam player in seconds.',
    description:
      'Search by persona name, account ID, SteamID64, or profile URL. View rank crests, recent matches, and hero pools—and turn your 2026 history into a shareable Wrapped story.',
    accent: '#7cc4f5',
    points: [
      'Reuses the exact Steam ID parser from the desktop app',
      'Decodes ranked badge numbers into tier + roman sub-rank',
      'No login, no API key, no telemetry'
    ],
    screenshot: null,
    screenshotAlt: 'Player profile screenshot not yet supplied',
    missingLabel: 'Player Profile screenshot requested (not yet in docs/screenshots/)'
  }
]

export function HomePage() {
  const reduced = usePrefersReducedMotion()
  const storyRef = useRef<HTMLDivElement>(null)
  const [release, setRelease] = useState<LatestRelease | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const [counterHeroes, setCounterHeroes] = useState<string[]>([])

  useEffect(() => {
    let cancelled = false
    fetchLatestGitHubRelease().then((res) => {
      if (!cancelled) setRelease(res)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (reduced || !storyRef.current) return
    const ctx = gsap.context(() => {
      const chapters = gsap.utils.toArray<HTMLElement>('.story-chapter-trigger')
      chapters.forEach((el, idx) => {
        ScrollTrigger.create({
          trigger: el,
          start: 'top 55%',
          end: 'bottom 45%',
          onEnter: () => setActiveIndex(idx),
          onEnterBack: () => setActiveIndex(idx)
        })

        const text = el.querySelector('.chapter-text')
        if (text) {
          gsap.fromTo(
            text,
            { opacity: 0.35, y: 28 },
            {
              opacity: 1,
              y: 0,
              ease: 'power2.out',
              scrollTrigger: {
                trigger: el,
                start: 'top 80%',
                end: 'top 35%',
                scrub: 0.6
              }
            }
          )
        }
      })

      // Subtle hero parallax transform (never hijacks scrolling)
      gsap.to('.hero-parallax', {
        y: 44,
        opacity: 0.85,
        ease: 'none',
        scrollTrigger: {
          trigger: '.hero-section',
          start: 'top top',
          end: 'bottom top',
          scrub: true
        }
      })
    }, storyRef)

    return () => ctx.revert()
  }, [reduced])

  const activeChapter = CHAPTERS[activeIndex] ?? CHAPTERS[0]

  return (
    <div ref={storyRef} className="relative min-h-screen bg-[#070a10] text-[#e9eef5]">
      <PointerBlur color="rgba(94, 230, 176, 0.13)" />

      {/* Minimal Top Bar */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#070a10]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <AtlasLogo className="h-8 w-8" />
            <span className="font-display text-sm font-bold tracking-tight">Deadlock Atlas</span>
          </Link>

          <div className="flex items-center gap-2.5">
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1.5 rounded-lg border border-white/12 px-3 py-1.5 text-xs font-medium text-[#8f9cae] transition-colors hover:border-white/25 hover:text-[#e9eef5] sm:inline-flex"
            >
              GitHub
              <ExternalLink className="h-3 w-3" />
            </a>
            {release && (
              <a
                href={release.downloadUrl || release.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#ffd166]/40 bg-[#ffd166]/10 px-3 py-1.5 text-xs font-semibold text-[#ffd166] transition-colors hover:bg-[#ffd166]/20"
              >
                <Download className="h-3.5 w-3.5" />
                {release.tag}
              </a>
            )}
            <Link
              to="/wrapped"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#5ee6b0] px-3.5 py-1.5 font-display text-xs font-bold text-[#04140e] transition-colors hover:bg-[#3dd6a0]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              2026 Wrapped
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="hero-section atlas-grid-bg relative z-10 overflow-hidden border-b border-white/10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-36 left-1/2 h-[460px] w-[760px] -translate-x-1/2 rounded-full opacity-20 blur-3xl"
          style={{
            background: 'radial-gradient(circle, rgba(94,230,176,0.55) 0%, transparent 70%)'
          }}
        />
        <div className="hero-parallax relative mx-auto max-w-6xl px-5 py-24 sm:px-8 sm:py-32">
          <motion.div
            initial={reduced ? false : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-3xl"
          >
            <div className="mb-6 inline-flex items-center gap-2 border-l-2 border-[#5ee6b0] pl-3 font-mono text-xs font-semibold tracking-wider text-[#5ee6b0] uppercase">
              Windows Desktop Companion · Fan Project
            </div>

            <h1 className="font-display text-5xl leading-[1.03] font-extrabold tracking-tight text-[#e9eef5] sm:text-7xl">
              Deadlock <span className="text-[#5ee6b0]">Atlas</span>
            </h1>

            <p className="mt-6 max-w-xl text-base leading-relaxed text-[#8f9cae] sm:text-xl">
              Stats tracker, live counter-pick overlay, and 2026 Wrapped built on public Deadlock
              data — zero memory reading, zero game injection.
            </p>

            <div className="mt-10 flex flex-wrap items-center gap-3.5">
              <Link
                to="/wrapped"
                className="inline-flex items-center gap-2 rounded-xl bg-[#5ee6b0] px-6 py-3.5 font-display text-sm font-bold text-[#04140e] transition-transform hover:bg-[#3dd6a0] active:scale-[0.98]"
              >
                Get your 2026 Wrapped
                <ArrowRight className="h-4 w-4" />
              </Link>

              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#0e141e] px-5 py-3.5 text-sm font-semibold text-[#e9eef5] transition-colors hover:border-[#ffd166]/50 hover:text-[#ffd166]"
              >
                GitHub
                <ExternalLink className="h-4 w-4" />
              </a>

              {release && (
                <a
                  href={release.downloadUrl || release.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl border border-[#ffd166]/45 bg-[#ffd166]/10 px-5 py-3.5 text-sm font-semibold text-[#ffd166] transition-colors hover:bg-[#ffd166]/20"
                >
                  <Download className="h-4 w-4" />
                  Download {release.tag}
                </a>
              )}
            </div>
          </motion.div>
        </div>
      </section>

      {/* Pinned Scroll Story (desktop sticky split; mobile stacked cleanly) */}
      <section className="relative z-10 mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-24">
        <div className="mb-12 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="font-mono text-xs font-semibold tracking-widest text-[#ffd166] uppercase">
              Scroll Story
            </div>
            <h2 className="mt-1 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
              Built for every phase of the queue.
            </h2>
          </div>
          <div className="font-mono text-xs text-[#8f9cae]">
            0{activeIndex + 1} / 0{CHAPTERS.length} — {activeChapter.eyebrow}
          </div>
        </div>

        <div className="grid gap-12 lg:grid-cols-12 lg:items-start">
          {/* Left scrolling chapters */}
          <div className="space-y-16 lg:col-span-5 lg:space-y-0">
            {CHAPTERS.map((chapter, idx) => {
              const isCurrent = idx === activeIndex
              return (
                <article
                  key={chapter.id}
                  className="story-chapter-trigger flex flex-col justify-center lg:min-h-[68vh]"
                >
                  <div className="chapter-text">
                    <div className="flex items-center gap-3">
                      <span
                        className="font-mono text-xs font-bold"
                        style={{ color: isCurrent ? chapter.accent : '#8f9cae' }}
                      >
                        {chapter.index}
                      </span>
                      <span
                        className="font-mono text-xs font-semibold tracking-wider uppercase"
                        style={{ color: chapter.accent }}
                      >
                        {chapter.eyebrow}
                      </span>
                    </div>

                    <h3 className="mt-3 font-display text-2xl font-extrabold leading-tight tracking-tight text-[#e9eef5] sm:text-3xl">
                      {chapter.title}
                    </h3>
                    <p className="mt-4 text-sm leading-relaxed text-[#8f9cae] sm:text-base">
                      {chapter.description}
                    </p>

                    <ul className="mt-6 space-y-2.5 border-l border-white/10 pl-4 text-xs leading-relaxed text-[#e9eef5]/85 sm:text-sm">
                      {chapter.points.map((pt) => (
                        <li key={pt}>{pt}</li>
                      ))}
                    </ul>

                    {/* Mobile screenshot preview inline */}
                    <div className="mt-6 overflow-hidden rounded-2xl border border-white/12 bg-[#0e141e] lg:hidden">
                      {chapter.screenshot ? (
                        <img
                          src={chapter.screenshot}
                          alt={chapter.screenshotAlt}
                          className="h-auto w-full object-cover"
                        />
                      ) : (
                        <div className="flex flex-col items-center justify-center px-6 py-14 text-center text-[#8f9cae]">
                          <ImageOff className="mb-2 h-6 w-6 opacity-60" />
                          <span className="font-mono text-xs">{chapter.missingLabel}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              )
            })}
          </div>

          {/* Right sticky screenshot showcase (desktop) */}
          <div className="hidden lg:sticky lg:top-28 lg:col-span-7 lg:block">
            <div className="overflow-hidden rounded-2xl border border-white/12 bg-[#0e141e] shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 bg-[#0b1019] px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: activeChapter.accent }}
                  />
                  <span className="font-mono text-[11px] font-semibold text-[#e9eef5]">
                    {activeChapter.eyebrow}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-[#8f9cae]">
                  Deadlock Atlas Desktop
                </span>
              </div>

              <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#070a10]">
                {CHAPTERS.map((chapter, idx) => {
                  const active = idx === activeIndex
                  return (
                    <div
                      key={chapter.id}
                      className="absolute inset-0 flex items-center justify-center transition-all duration-500 ease-out"
                      style={{
                        opacity: active ? 1 : 0,
                        transform: active
                          ? 'translate3d(0,0,0) scale(1)'
                          : 'translate3d(0,18px,0) scale(0.97)',
                        pointerEvents: active ? 'auto' : 'none'
                      }}
                    >
                      {chapter.screenshot ? (
                        <img
                          src={chapter.screenshot}
                          alt={chapter.screenshotAlt}
                          className="h-full w-full object-contain transition-transform duration-700"
                          style={{
                            transform: active
                              ? `scale(${chapter.imageScale ?? 1})`
                              : 'scale(0.98)',
                            transformOrigin: chapter.imageOrigin ?? 'center center'
                          }}
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-8 text-center">
                          <ImageOff className="h-8 w-8 text-[#8f9cae]/60" />
                          <div className="font-display text-lg font-bold text-[#e9eef5]">
                            {chapter.eyebrow} screenshot pending
                          </div>
                          <p className="max-w-sm font-mono text-xs text-[#8f9cae]">
                            {chapter.missingLabel}
                          </p>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Chapter indicator strip */}
            <div className="mt-4 flex gap-2">
              {CHAPTERS.map((chapter, idx) => (
                <div
                  key={chapter.id}
                  className="h-1 flex-1 rounded-full transition-colors duration-300"
                  style={{
                    backgroundColor:
                      idx === activeIndex ? activeChapter.accent : 'rgba(255,255,255,0.1)'
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Interactive counter panel */}
      <section className="relative z-10 mx-auto max-w-6xl px-5 py-16 sm:px-8">
        <motion.div
          initial={reduced ? false : { opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between"
        >
          <div>
            <div className="font-mono text-xs font-semibold tracking-widest text-[#5ee6b0] uppercase">
              Try it here
            </div>
            <h2 className="mt-1 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
              Interactive counter panel
            </h2>
          </div>
          <p className="max-w-md text-sm text-[#8f9cae]">
            Pick up to six enemy heroes manually, or open Live to track opponents from your active
            match. The panel ranks the items that cover the most threats.
          </p>
        </motion.div>
        <div className="overflow-x-auto rounded-3xl border border-white/10 bg-[#0b0f16] p-4 shadow-2xl sm:p-6">
          <CounterOverlay data={COUNTER_ITEMS} heroes={counterHeroes} onChangeHeroes={setCounterHeroes} />
        </div>
      </section>

      {/* All heroes */}
      <section className="relative z-10 mx-auto max-w-6xl px-5 py-16 sm:px-8">
        <motion.div
          initial={reduced ? false : { opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between"
        >
          <div>
            <div className="font-mono text-xs font-semibold tracking-widest text-[#ffd166] uppercase">
              Roster
            </div>
            <h2 className="mt-1 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
              All {COUNTER_HEROES.length} heroes
            </h2>
          </div>
          <p className="max-w-md text-sm text-[#8f9cae]">
            Every hero bundled with the desktop app, with its five ordered counter items.
          </p>
        </motion.div>
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
          {COUNTER_HEROES.map((hero, index) => (
            <motion.div
              key={hero}
              initial={reduced ? false : { opacity: 0, scale: 0.9 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.35, delay: Math.min(index * 0.012, 0.35), ease: [0.16, 1, 0.3, 1] }}
              className="group flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-[#0e141e] p-2.5 transition-colors hover:border-white/25"
            >
              <img
                src={heroPortraitSrc(hero)}
                alt={hero}
                className="h-14 w-14 rounded-full object-cover"
                style={{ boxShadow: `0 0 0 2px ${heroRingColor(hero, COUNTER_ITEMS)}` }}
                onError={(e) => {
                  const img = e.currentTarget
                  if (!img.dataset.fallback) {
                    img.dataset.fallback = '1'
                    img.src = heroPortraitFallbackSrc(hero)
                  }
                }}
              />
              <span className="text-center text-[11px] font-medium text-[#8f9cae] transition-colors group-hover:text-[#e9eef5]">
                {hero}
              </span>
            </motion.div>
          ))}
        </div>
      </section>

      {/* All items */}
      <section className="relative z-10 mx-auto max-w-6xl px-5 py-16 sm:px-8">
        <motion.div
          initial={reduced ? false : { opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between"
        >
          <div>
            <div className="font-mono text-xs font-semibold tracking-widest text-[#5ee6b0] uppercase">
              Item pool
            </div>
            <h2 className="mt-1 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
              All {collectHeroCounterItemNames(COUNTER_ITEMS).length} counter items
            </h2>
          </div>
          <p className="max-w-md text-sm text-[#8f9cae]">
            Shop icons pulled from the same asset set as the overlay.
          </p>
        </motion.div>
        <div className="grid grid-cols-4 gap-3 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-11">
          {collectHeroCounterItemNames(COUNTER_ITEMS).map((item, index) => {
            const color = categoryColorForItem(item, COUNTER_ITEMS) === 'purple' ? '#7b46a8' : '#4f7a1f'
            return (
              <motion.div
                key={item}
                initial={reduced ? false : { opacity: 0, scale: 0.9 }}
                whileInView={{ opacity: 1, scale: 1 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ duration: 0.35, delay: Math.min(index * 0.01, 0.3), ease: [0.16, 1, 0.3, 1] }}
                className="group flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-[#0e141e] p-2.5 transition-colors hover:border-white/25"
                title={item}
              >
                <span
                  className="grid h-12 w-12 place-items-center rounded-xl"
                  style={{ backgroundColor: color }}
                >
                  <img
                    src={itemIconSrc(item)}
                    alt={item}
                    className="h-9 w-9 rounded-lg object-cover"
                    onError={(e) => {
                      const img = e.currentTarget
                      if (!img.dataset.fallback) {
                        img.dataset.fallback = '1'
                        img.src = itemIconFallbackSrc(item)
                      }
                    }}
                  />
                </span>
                <span className="text-center text-[10px] font-medium text-[#8f9cae] transition-colors group-hover:text-[#e9eef5]">
                  {item}
                </span>
              </motion.div>
            )
          })}
        </div>
      </section>

      {/* Bottom Wrapped CTA */}
      <section className="relative z-10 border-t border-white/10 bg-[#0b1019]">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-5 py-16 sm:flex-row sm:items-center sm:px-8">
          <div>
            <div className="font-mono text-xs font-semibold tracking-widest text-[#5ee6b0] uppercase">
              2026 Year in Review
            </div>
            <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-[#e9eef5] sm:text-4xl">
              Ready to see your 2026 stats?
            </h2>
            <p className="mt-2 max-w-lg text-sm text-[#8f9cae]">
              No account needed. Paste your Steam name, link, or account ID and download your
              custom PNG share card.
            </p>
          </div>
          <Link
            to="/wrapped"
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#ffd166] px-6 py-3.5 font-display text-sm font-bold text-[#04140e] transition-transform hover:opacity-95 active:scale-[0.98]"
          >
            Get your 2026 Wrapped
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <Footer />
    </div>
  )
}
