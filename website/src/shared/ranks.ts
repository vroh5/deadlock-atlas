export const RANK_TIER_NAMES: Record<number, string> = {
  1: 'Obscurus',
  2: 'Initiate',
  3: 'Seeker',
  4: 'Alchemist',
  5: 'Arcanist',
  6: 'Ritualist',
  7: 'Emissary',
  8: 'Oracle',
  9: 'Phantom',
  10: 'Ascendant',
  11: 'Eternus'
}

export const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'] as const

export interface RankInfo {
  badge: number
  tier: number
  subrank: number
  tierName: string
  subrankLabel: string
  label: string
  /** Accent color per tier family */
  color: string
}

const TIER_COLORS: Record<number, string> = {
  1: '#8b8f9a',
  2: '#a3a8b3',
  3: '#a8b3a1',
  4: '#7fbf8f',
  5: '#5cc8b0',
  6: '#4fb8e8',
  7: '#6f8cf5',
  8: '#a77bf7',
  9: '#e06fe6',
  10: '#ff8c5a',
  11: '#ffd166'
}

/** Decode a Deadlock ranked badge (e.g. 83 -> Oracle III). */
export function decodeRank(badge: number | null | undefined): RankInfo {
  const b = Math.max(0, Math.trunc(Number(badge) || 0))
  if (b < 11 || b > 116) {
    return {
      badge: 0,
      tier: 0,
      subrank: 0,
      tierName: 'Unranked',
      subrankLabel: '',
      label: 'Unranked',
      color: '#6b7280'
    }
  }
  const tier = Math.floor(b / 10)
  const subrank = b % 10
  const tierName = RANK_TIER_NAMES[tier] ?? 'Unknown'
  const subrankLabel = ROMAN[subrank] ?? ''
  return {
    badge: b,
    tier,
    subrank,
    tierName,
    subrankLabel,
    label: subrankLabel ? `${tierName} ${subrankLabel}` : tierName,
    color: TIER_COLORS[tier] ?? '#8b8f9a'
  }
}
