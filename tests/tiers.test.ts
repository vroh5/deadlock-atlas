import { describe, expect, it } from 'vitest'
import { SLOT_COLORS, TIER_ORDER, TIER_STYLES, tierFromWinRate } from '@shared/tiers'

describe('tierFromWinRate', () => {
  it('maps exact thresholds to their tiers', () => {
    expect(tierFromWinRate(53.5)).toBe('S')
    expect(tierFromWinRate(51)).toBe('A')
    expect(tierFromWinRate(49.5)).toBe('B')
    expect(tierFromWinRate(47)).toBe('C')
  })

  it('drops a tier just below each threshold', () => {
    expect(tierFromWinRate(53.49)).toBe('A')
    expect(tierFromWinRate(50.99)).toBe('B')
    expect(tierFromWinRate(49.49)).toBe('C')
    expect(tierFromWinRate(46.99)).toBe('D')
  })

  it('handles extremes', () => {
    expect(tierFromWinRate(100)).toBe('S')
    expect(tierFromWinRate(0)).toBe('D')
    expect(tierFromWinRate(-10)).toBe('D')
  })

  it('is monotonic across a fine sweep', () => {
    const order = ['D', 'C', 'B', 'A', 'S']
    let lastIndex = 0
    for (let wr = 40; wr <= 60; wr += 0.05) {
      const idx = order.indexOf(tierFromWinRate(wr))
      expect(idx).toBeGreaterThanOrEqual(lastIndex)
      lastIndex = idx
    }
  })
})

describe('tier presentation metadata', () => {
  it('keeps TIER_ORDER and TIER_STYLES in sync', () => {
    expect(TIER_ORDER).toEqual(['S', 'A', 'B', 'C', 'D'])
    for (const tier of TIER_ORDER) {
      const style = TIER_STYLES[tier]
      expect(style.text).toMatch(/^#[0-9a-f]{6}$/i)
      expect(style.bg).toBeTruthy()
      expect(style.border).toBeTruthy()
      expect(style.glow).toBeTruthy()
    }
  })

  it('defines colours for all four item slots', () => {
    expect(Object.keys(SLOT_COLORS).sort()).toEqual(['ability', 'spirit', 'vitality', 'weapon'])
    for (const color of Object.values(SLOT_COLORS)) expect(color).toMatch(/^#[0-9a-f]{6}$/i)
  })
})
