import { describe, expect, it } from 'vitest'
import {
  clamp,
  compactNumber,
  formatDate,
  formatDateTime,
  formatDuration,
  formatMinutes,
  formatNumber,
  initials,
  pct,
  signed,
  timeAgo,
  toDate
} from '@shared/format'

describe('number formatting', () => {
  it('formats plain numbers with thousands separators', () => {
    expect(formatNumber(1234567)).toBe('1,234,567')
    expect(formatNumber(0)).toBe('0')
    expect(formatNumber(-42.4)).toBe('-42')
    expect(formatNumber(null)).toBe('—')
    expect(formatNumber(undefined)).toBe('—')
    expect(formatNumber(Number.NaN)).toBe('—')
  })

  it('compacts numbers with k / M / B suffixes', () => {
    expect(compactNumber(999)).toBe('999')
    expect(compactNumber(1500)).toBe('1.5k')
    expect(compactNumber(-2500)).toBe('-2.5k')
    expect(compactNumber(2_500_000)).toBe('2.5M')
    expect(compactNumber(1_200_000_000, 2)).toBe('1.20B')
    expect(compactNumber(154_400, 1)).toBe('154.4k')
    expect(compactNumber(null)).toBe('—')
  })

  it('formats percentages and signed deltas', () => {
    expect(pct(52.345)).toBe('52.3%')
    expect(pct(null)).toBe('—')
    expect(signed(2.46)).toBe('+2.5')
    expect(signed(-1.2)).toBe('−1.2')
    expect(signed(0)).toBe('+0.0')
  })
})

describe('time formatting', () => {
  it('formats match clocks', () => {
    expect(formatDuration(0)).toBe('0:00')
    expect(formatDuration(65)).toBe('1:05')
    expect(formatDuration(764)).toBe('12:44')
    expect(formatDuration(3725)).toBe('1:02:05')
    expect(formatDuration(-5)).toBe('0:00')
    expect(formatDuration(null)).toBe('—')
  })

  it('formats minutes and seconds', () => {
    expect(formatMinutes(0)).toBe('0m 00s')
    expect(formatMinutes(125)).toBe('2m 05s')
    expect(formatMinutes(null)).toBe('—')
  })

  it('accepts both unix seconds and milliseconds', () => {
    const seconds = 1798009251
    expect(toDate(seconds)?.getTime()).toBe(seconds * 1000)
    expect(toDate(seconds * 1000)?.getTime()).toBe(seconds * 1000)
    expect(toDate(0)).toBeNull()
    expect(toDate(null)).toBeNull()
    expect(toDate(undefined)).toBeNull()
  })

  it('formats calendar dates in a readable en-US style', () => {
    expect(formatDate(1798009251)).toMatch(/^[A-Z][a-z]{2} \d{1,2}, \d{4}$/)
    expect(formatDateTime(1798009251)).toMatch(/^[A-Z][a-z]{2} \d{1,2}, \d{4}, \d{2}:\d{2}\s[AP]M$/)
    expect(formatDate(null)).toBe('—')
    expect(formatDateTime(0)).toBe('—')
  })

  it('describes relative time against a fixed now', () => {
    const now = Date.UTC(2026, 5, 15, 12, 0, 0)
    const ago = (seconds: number): string => timeAgo(now / 1000 - seconds, now)
    expect(ago(10)).toBe('just now')
    expect(ago(60)).toBe('1 min ago')
    expect(ago(300)).toBe('5 min ago')
    expect(ago(3600)).toBe('1 hour ago')
    expect(ago(7200)).toBe('2 hours ago')
    expect(ago(86400)).toBe('yesterday')
    expect(ago(3 * 86400)).toBe('3 days ago')
    expect(ago(10 * 86400)).toBe('10 days ago')
    expect(ago(60 * 86400)).toBe('2 months ago')
    expect(ago(400 * 86400)).toBe('1 year ago')
    expect(ago(800 * 86400)).toBe('2 years ago')
    expect(timeAgo(null, now)).toBe('—')
  })
})

describe('misc helpers', () => {
  it('builds initials from names', () => {
    expect(initials('Haze')).toBe('H')
    expect(initials('john doe')).toBe('JD')
    expect(initials('  spaced   out  name ')).toBe('SO')
    expect(initials('')).toBe('?')
    expect(initials(null)).toBe('?')
  })

  it('clamps values into a range', () => {
    expect(clamp(5, 0, 10)).toBe(5)
    expect(clamp(-1, 0, 10)).toBe(0)
    expect(clamp(42, 0, 10)).toBe(10)
  })
})
