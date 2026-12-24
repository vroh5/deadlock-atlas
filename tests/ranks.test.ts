import { describe, expect, it } from 'vitest'
import { decodeRank, ROMAN, RANK_TIER_NAMES } from '@shared/ranks'

describe('decodeRank', () => {
  it('decodes badge 83 as Oracle III', () => {
    const r = decodeRank(83)
    expect(r).toMatchObject({ badge: 83, tier: 8, subrank: 3, tierName: 'Oracle', subrankLabel: 'III', label: 'Oracle III' })
    expect(r.color).toMatch(/^#[0-9a-f]{6}$/i)
  })

  it('decodes the lowest ranked badge', () => {
    expect(decodeRank(11)).toMatchObject({ badge: 11, tier: 1, subrank: 1, label: 'Obscurus I' })
  })

  it('decodes the highest ranked badge', () => {
    expect(decodeRank(116)).toMatchObject({ badge: 116, tier: 11, subrank: 6, label: 'Eternus VI' })
  })

  it('keeps tier colors stable across a tier', () => {
    expect(decodeRank(41).color).toBe(decodeRank(46).color)
    expect(decodeRank(81).color).not.toBe(decodeRank(91).color)
  })

  it('returns Unranked for missing or out-of-range badges', () => {
    for (const badge of [0, 10, 117, -3, null, undefined, Number.NaN, 83.9]) {
      // 83.9 is truncated to 83 and therefore valid; treat separately below.
      if (badge === 83.9) continue
      const r = decodeRank(badge)
      expect(r).toMatchObject({ badge: 0, tier: 0, subrank: 0, label: 'Unranked', tierName: 'Unranked' })
    }
    expect(decodeRank(83.9).label).toBe('Oracle III')
  })

  it('exposes a tier name and roman numerals for all eleven tiers', () => {
    expect(Object.keys(RANK_TIER_NAMES)).toHaveLength(11)
    for (let tier = 1; tier <= 11; tier++) {
      expect(RANK_TIER_NAMES[tier]).toBeTruthy()
      for (let sub = 1; sub <= 6; sub++) {
        const r = decodeRank(tier * 10 + sub)
        expect(r.tierName).toBe(RANK_TIER_NAMES[tier])
        expect(r.subrankLabel).toBe(ROMAN[sub])
        expect(r.label).toBe(`${RANK_TIER_NAMES[tier]} ${ROMAN[sub]}`)
      }
    }
  })
})
