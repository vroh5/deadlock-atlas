import type { RankInfo } from '@/shared/ranks'
import type { HeroAsset, ModeKey, RawMatchHistoryRow } from './deadlockApi'

export const YEAR_2026_START_UNIX = Math.floor(Date.UTC(2026, 0, 1, 0, 0, 0) / 1000)
export const YEAR_2026_END_UNIX = Math.floor(Date.UTC(2027, 0, 1, 0, 0, 0) / 1000)

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
] as const

export interface WrappedHeroEntry {
  heroId: number
  name: string
  role: string
  image: string
  card: string
  hue: number
  matches: number
  wins: number
  losses: number
  winRate: number
  kills: number
  deaths: number
  assists: number
  kda: number
  sharePct: number
}

export interface BestMatchStat {
  matchId: number
  heroId: number
  heroName: string
  heroImage: string
  heroCard: string
  kills: number
  deaths: number
  assists: number
  kda: number
  netWorth: number
  durationS: number
  startTime: number
  result: 'win' | 'loss'
  modeLabel: string
}

export interface BusiestMonthStat {
  monthIndex: number
  monthName: string
  matches: number
  wins: number
  losses: number
  hours: number
}

export interface PlayerTitle {
  title: string
  tagline: string
  basis: string
}

export interface WrappedStats2026 {
  totalMatches: number
  hoursPlayed: number
  totalDurationS: number
  wins: number
  losses: number
  winRate: number
  avgKda: number
  totalKills: number
  totalDeaths: number
  totalAssists: number
  includedModes: string[]
  mainHero: WrappedHeroEntry | null
  topHeroes: WrappedHeroEntry[]
  bestMatch: BestMatchStat | null
  longestWinStreak: number
  busiestMonth: BusiestMonthStat | null
  monthBreakdown: Array<{ label: string; matches: number }>
  rank: RankInfo | null
  playerTitle: PlayerTitle
}

export function modeFromNumeric(gameMode?: number, matchMode?: number): ModeKey {
  if (gameMode === 4 || gameMode === 5) return 'brawl'
  if (matchMode === 4) return 'ranked'
  return 'unranked'
}

export function modeLabelShort(mode: ModeKey): string {
  return mode === 'ranked' ? 'Ranked' : mode === 'unranked' ? 'Unranked' : 'Street Brawl'
}

function toNum(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : fallback
}

function kdaOf(k: number, d: number, a: number): number {
  return (k + a) / Math.max(1, d)
}

/**
 * Filter raw match history strictly to 2026 UTC matches with valid scored outcomes (1=win, 2=loss).
 */
export function filterMatches2026(history: readonly RawMatchHistoryRow[]): RawMatchHistoryRow[] {
  return history
    .filter((row) => {
      const ts = toNum(row.start_time, 0)
      const outcome = row.player_match_outcome
      return (
        ts >= YEAR_2026_START_UNIX &&
        ts < YEAR_2026_END_UNIX &&
        (outcome === 1 || outcome === 2)
      )
    })
    .sort((a, b) => toNum(a.start_time) - toNum(b.start_time))
}

export function derivePlayerTitle(input: {
  totalMatches: number
  hoursPlayed: number
  winRate: number
  avgKda: number
  longestWinStreak: number
  mainHero: WrappedHeroEntry | null
  busiestMonth: BusiestMonthStat | null
}): PlayerTitle {
  const { totalMatches, hoursPlayed, winRate, avgKda, longestWinStreak, mainHero, busiestMonth } = input

  if (longestWinStreak >= 8) {
    return {
      title: 'The Unbroken Run',
      tagline: `Carved out a ${longestWinStreak}-game winning streak without blinking.`,
      basis: `Longest streak: ${longestWinStreak} wins`
    }
  }
  if (mainHero && totalMatches >= 15 && mainHero.sharePct >= 50) {
    return {
      title: `${mainHero.name} Specialist`,
      tagline: `Played ${mainHero.name} in ${mainHero.sharePct.toFixed(0)}% of your 2026 matches.`,
      basis: `${mainHero.matches} / ${totalMatches} matches on ${mainHero.name}`
    }
  }
  if (totalMatches >= 25 && avgKda >= 4.2) {
    return {
      title: 'Ghost in the Lane',
      tagline: `Kept a ${avgKda.toFixed(2)} KDA across ${totalMatches} matches.`,
      basis: `${avgKda.toFixed(2)} KDA over ${totalMatches} games`
    }
  }
  if (totalMatches >= 20 && winRate >= 58) {
    return {
      title: 'Patron’s Favorite',
      tagline: `Closed out ${winRate.toFixed(1)}% of your 2026 lobbies in the win column.`,
      basis: `${winRate.toFixed(1)}% win rate (${totalMatches} matches)`
    }
  }
  if (hoursPlayed >= 150 || totalMatches >= 250) {
    return {
      title: 'Cursed Apple Regular',
      tagline: `Logged ${hoursPlayed.toFixed(0)} hours on the streets of New York in 2026.`,
      basis: `${totalMatches} matches · ${hoursPlayed.toFixed(1)} hrs`
    }
  }
  if (busiestMonth && busiestMonth.matches >= 40) {
    return {
      title: `${busiestMonth.monthName} Grinder`,
      tagline: `Peaked in ${busiestMonth.monthName} with ${busiestMonth.matches} matches played.`,
      basis: `${busiestMonth.matches} games in ${busiestMonth.monthName}`
    }
  }
  if (totalMatches >= 10) {
    return {
      title: 'Street Tactician',
      tagline: `Showed up for ${totalMatches} matches across 2026 and kept climbing.`,
      basis: `${totalMatches} scored matches in 2026`
    }
  }
  return {
    title: 'Fresh Challenger',
    tagline: `Logged your first ${totalMatches} scored matches of 2026.`,
    basis: `${totalMatches} scored matches in 2026`
  }
}

export function computeWrapped2026(
  history: readonly RawMatchHistoryRow[],
  heroes: Map<number, HeroAsset>,
  rank: RankInfo | null
): WrappedStats2026 | null {
  const matches = filterMatches2026(history)
  if (matches.length === 0) return null

  let wins = 0
  let losses = 0
  let totalDurationS = 0
  let totalKills = 0
  let totalDeaths = 0
  let totalAssists = 0

  let currentStreak = 0
  let longestWinStreak = 0

  const modeSet = new Set<string>()
  const heroBuckets = new Map<
    number,
    { matches: number; wins: number; losses: number; kills: number; deaths: number; assists: number }
  >()
  const monthBuckets = Array.from({ length: 12 }, (_, i) => ({
    monthIndex: i,
    monthName: MONTH_NAMES[i],
    matches: 0,
    wins: 0,
    losses: 0,
    durationS: 0
  }))

  let bestRow: RawMatchHistoryRow | null = null
  let bestScore = -Infinity

  for (const row of matches) {
    const isWin = row.player_match_outcome === 1
    if (isWin) {
      wins += 1
      currentStreak += 1
      if (currentStreak > longestWinStreak) longestWinStreak = currentStreak
    } else {
      losses += 1
      currentStreak = 0
    }

    const dur = Math.max(0, toNum(row.match_duration_s))
    const k = Math.max(0, toNum(row.player_kills))
    const d = Math.max(0, toNum(row.player_deaths))
    const a = Math.max(0, toNum(row.player_assists))
    totalDurationS += dur
    totalKills += k
    totalDeaths += d
    totalAssists += a

    const mode = modeFromNumeric(row.game_mode, row.match_mode)
    modeSet.add(modeLabelShort(mode))

    const heroId = row.hero_id
    let hb = heroBuckets.get(heroId)
    if (!hb) {
      hb = { matches: 0, wins: 0, losses: 0, kills: 0, deaths: 0, assists: 0 }
      heroBuckets.set(heroId, hb)
    }
    hb.matches += 1
    if (isWin) hb.wins += 1
    else hb.losses += 1
    hb.kills += k
    hb.deaths += d
    hb.assists += a

    const dt = new Date(toNum(row.start_time) * 1000)
    const monthIdx = dt.getUTCMonth()
    const mb = monthBuckets[monthIdx]
    if (mb) {
      mb.matches += 1
      if (isWin) mb.wins += 1
      else mb.losses += 1
      mb.durationS += dur
    }

    // Score prefers winning high-impact games with low deaths.
    const kda = kdaOf(k, d, a)
    const score = kda * 10 + k * 1.4 + a * 0.5 + (isWin ? 8 : 0)
    if (score > bestScore) {
      bestScore = score
      bestRow = row
    }
  }

  const totalMatches = matches.length
  const hoursPlayed = totalDurationS / 3600
  const winRate = (wins / totalMatches) * 100
  const avgKda = kdaOf(totalKills, totalDeaths, totalAssists)

  const topHeroes: WrappedHeroEntry[] = [...heroBuckets.entries()]
    .map(([heroId, hb]) => {
      const asset = heroes.get(heroId)
      return {
        heroId,
        name: asset?.name ?? `Hero ${heroId}`,
        role: asset?.role ?? '',
        image: asset?.image ?? '',
        card: asset?.card ?? '',
        hue: asset?.hue ?? (heroId * 47 + 13) % 360,
        matches: hb.matches,
        wins: hb.wins,
        losses: hb.losses,
        winRate: (hb.wins / hb.matches) * 100,
        kills: hb.kills,
        deaths: hb.deaths,
        assists: hb.assists,
        kda: kdaOf(hb.kills, hb.deaths, hb.assists),
        sharePct: (hb.matches / totalMatches) * 100
      }
    })
    .sort((a, b) => b.matches - a.matches || b.winRate - a.winRate)
    .slice(0, 5)

  const mainHero = topHeroes[0] ?? null

  const bestMatch: BestMatchStat | null = bestRow
    ? {
        matchId: bestRow.match_id,
        heroId: bestRow.hero_id,
        heroName: heroes.get(bestRow.hero_id)?.name ?? `Hero ${bestRow.hero_id}`,
        heroImage: heroes.get(bestRow.hero_id)?.image ?? '',
        heroCard: heroes.get(bestRow.hero_id)?.card ?? '',
        kills: toNum(bestRow.player_kills),
        deaths: toNum(bestRow.player_deaths),
        assists: toNum(bestRow.player_assists),
        kda: kdaOf(toNum(bestRow.player_kills), toNum(bestRow.player_deaths), toNum(bestRow.player_assists)),
        netWorth: toNum(bestRow.net_worth),
        durationS: toNum(bestRow.match_duration_s),
        startTime: toNum(bestRow.start_time),
        result: bestRow.player_match_outcome === 1 ? 'win' : 'loss',
        modeLabel: modeLabelShort(modeFromNumeric(bestRow.game_mode, bestRow.match_mode))
      }
    : null

  const busiestRaw = [...monthBuckets].sort((a, b) => b.matches - a.matches || b.wins - a.wins)[0]
  const busiestMonth: BusiestMonthStat | null =
    busiestRaw && busiestRaw.matches > 0
      ? {
          monthIndex: busiestRaw.monthIndex,
          monthName: busiestRaw.monthName,
          matches: busiestRaw.matches,
          wins: busiestRaw.wins,
          losses: busiestRaw.losses,
          hours: busiestRaw.durationS / 3600
        }
      : null

  const monthBreakdown = monthBuckets.map((m) => ({
    label: m.monthName.slice(0, 3),
    matches: m.matches
  }))

  const includedModes = ['Ranked', 'Unranked', 'Street Brawl'].filter((m) => modeSet.has(m))

  const playerTitle = derivePlayerTitle({
    totalMatches,
    hoursPlayed,
    winRate,
    avgKda,
    longestWinStreak,
    mainHero,
    busiestMonth
  })

  return {
    totalMatches,
    hoursPlayed,
    totalDurationS,
    wins,
    losses,
    winRate,
    avgKda,
    totalKills,
    totalDeaths,
    totalAssists,
    includedModes,
    mainHero,
    topHeroes,
    bestMatch,
    longestWinStreak,
    busiestMonth,
    monthBreakdown,
    rank,
    playerTitle
  }
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  const m = Math.floor(s / 60)
  const rem = s % 60
  return `${m}:${String(rem).padStart(2, '0')}`
}

export function formatMatchDate(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC'
  })
}
