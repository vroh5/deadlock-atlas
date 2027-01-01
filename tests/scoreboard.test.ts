import { describe, expect, it } from 'vitest'
import {
  decideSlot,
  heroNamesFromSlots,
  mergeScoreboardMatch,
  type ScoreboardCandidate,
  type ScoreboardState
} from '../src/shared/scoreboard'
import type { RawImage } from '../src/main/scoreboard/image'
import { disposeIcons, loadOpenCv, matchCrop, prepareIcon } from '../src/main/scoreboard/matcher'

function candidates(...pairs: Array<[string, number]>): ScoreboardCandidate[] {
  return pairs.map(([name, score]) => ({ name, score }))
}

describe('scoreboard slot decisions', () => {
  it('uses a match at or above the threshold', () => {
    const result = decideSlot(candidates(['Bebop', 0.93], ['Seven', 0.5]), 0.8, null)
    expect(result).toEqual({ name: 'Bebop', confidence: 0.93, status: 'match' })
  })

  it('keeps the previous value and marks "?" below the threshold', () => {
    const result = decideSlot(candidates(['Seven', 0.61]), 0.8, 'Abrams')
    expect(result.name).toBe('Abrams')
    expect(result.status).toBe('uncertain')
    expect(result.confidence).toBeCloseTo(0.61)
  })

  it('never guesses without a previous value', () => {
    const result = decideSlot(candidates(['Seven', 0.2]), 0.8, null)
    expect(result.name).toBeNull()
    expect(result.status).toBe('uncertain')
  })

  it('handles an empty candidate list', () => {
    const result = decideSlot([], 0.8, 'Haze')
    expect(result).toEqual({ name: 'Haze', confidence: 0, status: 'uncertain' })
  })
})

describe('mergeScoreboardMatch', () => {
  it('fills confident heroes and keeps previous heroes and items on low scores', () => {
    const previous: ScoreboardState = {
      matchId: 1,
      capturedAt: 10,
      threshold: 0.8,
      layoutPlaceholder: false,
      applied: true,
      heroes: [
        {
          slot: 0,
          name: 'Abrams',
          confidence: 0.9,
          status: 'match',
          items: [{ slot: 0, name: 'Healbane', confidence: 0.9, status: 'match' }]
        }
      ],
      debugDir: null,
      error: null
    }
    const merged = mergeScoreboardMatch(
      previous,
      {
        heroes: [{ candidates: candidates(['Bebop', 0.91]) }, { candidates: candidates(['Seven', 0.55]) }],
        items: [
          [{ candidates: candidates(['Healbane', 0.31]) }],
          [{ candidates: candidates(['Decay', 0.88]) }]
        ]
      },
      0.8
    )
    expect(merged[0].name).toBe('Bebop')
    expect(merged[0].status).toBe('match')
    // Low item score keeps the previous item and marks it uncertain.
    expect(merged[0].items[0]).toMatchObject({ name: 'Healbane', status: 'uncertain' })
    // Low hero score with no previous hero stays empty and uncertain.
    expect(merged[1].name).toBeNull()
    expect(merged[1].status).toBe('uncertain')
    expect(merged[1].items[0]).toMatchObject({ name: 'Decay', status: 'match' })
    expect(heroNamesFromSlots(merged)).toEqual(['Bebop'])
  })
})

describe('OpenCV matcher', () => {
  function makeImage(width: number, height: number, paint: (x: number, y: number) => [number, number, number]): RawImage {
    const data = new Uint8Array(width * height * 4)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const [r, g, b] = paint(x, y)
        const i = (y * width + x) * 4
        data[i] = r
        data[i + 1] = g
        data[i + 2] = b
        data[i + 3] = 255
      }
    }
    return { width, height, data }
  }

  const patterns: Record<string, (x: number, y: number) => [number, number, number]> = {
    stripes: (x, y) => [((x * 6) % 256), (y * 3) % 256, x * y % 256],
    rings: (x, y) => {
      const d = Math.hypot(x - 32, y - 32)
      return [d * 4 % 256, (x * 2) % 256, (y * 5) % 256]
    },
    blocks: (x, y) => [Math.floor(x / 8) * 32 % 256, Math.floor(y / 8) * 32, (x + y) % 256],
    noise: (x, y) => [(x * 37 + y * 91) % 256, (x * 13 + y * 57) % 256, (x * 71 + y * 29) % 256]
  }

  it('matches the same icon at another size and rejects an unknown image', async () => {
    const cv = await loadOpenCv()
    const icons = Object.entries(patterns).map(([name, paint]) =>
      prepareIcon(cv, name, makeImage(64, 64, paint))
    )
    try {
      // Same pattern rendered at 48×48 and then compared at the matcher size.
      const crop = makeImage(48, 48, (x, y) => patterns.rings(Math.round(x * 64 / 48), Math.round(y * 64 / 48)))
      const ranked = matchCrop(cv, crop, icons, 4)
      expect(ranked[0].name).toBe('rings')
      expect(ranked[0].score).toBeGreaterThan(0.8)

      // A flat grey box is not any icon: every score stays below the threshold.
      const grey = makeImage(48, 48, () => [120, 120, 120])
      const flat = matchCrop(cv, grey, icons, 4)
      for (const hit of flat) expect(hit.score).toBeLessThan(0.8)
    } finally {
      disposeIcons(icons)
    }
  })
})
