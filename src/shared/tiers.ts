import type { Tier } from './types'

/** Tier thresholds matched to the reference tracker's S/A/B/C/D buckets. */
export function tierFromWinRate(winRate: number): Tier {
  if (winRate >= 53.5) return 'S'
  if (winRate >= 51) return 'A'
  if (winRate >= 49.5) return 'B'
  if (winRate >= 47) return 'C'
  return 'D'
}

export const TIER_ORDER: Tier[] = ['S', 'A', 'B', 'C', 'D']

export const TIER_STYLES: Record<Tier, { text: string; bg: string; border: string; glow: string }> = {
  S: { text: '#ffd166', bg: 'rgba(255,209,102,0.12)', border: 'rgba(255,209,102,0.4)', glow: '255,209,102' },
  A: { text: '#5ee6b0', bg: 'rgba(94,230,176,0.12)', border: 'rgba(94,230,176,0.38)', glow: '94,230,176' },
  B: { text: '#5cc8ff', bg: 'rgba(92,200,255,0.12)', border: 'rgba(92,200,255,0.38)', glow: '92,200,255' },
  C: { text: '#ff9f6b', bg: 'rgba(255,159,107,0.12)', border: 'rgba(255,159,107,0.38)', glow: '255,159,107' },
  D: { text: '#ff7a8a', bg: 'rgba(255,122,138,0.12)', border: 'rgba(255,122,138,0.38)', glow: '255,122,138' }
}

export const SLOT_LABELS: Record<string, string> = {
  weapon: 'Weapon',
  spirit: 'Spirit',
  vitality: 'Vitality',
  ability: 'Ability'
}

export const SLOT_COLORS: Record<string, string> = {
  weapon: '#ff9f6b',
  spirit: '#a77bf7',
  vitality: '#5ee6b0',
  ability: '#5cc8ff'
}
