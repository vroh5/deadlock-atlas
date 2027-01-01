import {
  SCOREBOARD_TOP_CANDIDATES,
  type RawScoreboardMatch,
  type RawSlotMatch
} from '@shared/scoreboard'
import { cropPixels, type RawImage } from './image'
import type { CropBox, ScoreboardLayout } from './layout'
import { matchCrop, type Cv, type PreparedIcon } from './matcher'

/** Pixel box for a fractional crop box, clamped to the frame. */
export function boxToPixels(
  image: RawImage,
  box: CropBox
): { x: number; y: number; width: number; height: number } {
  const x = Math.round(box.x * image.width)
  const y = Math.round(box.y * image.height)
  const width = Math.round(box.w * image.width)
  const height = Math.round(box.h * image.height)
  return { x, y, width, height }
}

export function cropBox(image: RawImage, box: CropBox): RawImage | null {
  const p = boxToPixels(image, box)
  return cropPixels(image, p.x, p.y, p.width, p.height)
}

function matchBox(
  cv: Cv,
  image: RawImage,
  box: CropBox | undefined,
  icons: readonly PreparedIcon[],
  topN: number
): RawSlotMatch {
  if (!box || icons.length === 0) return { candidates: [] }
  const crop = cropBox(image, box)
  if (!crop) return { candidates: [] }
  return { candidates: matchCrop(cv, crop, icons, topN) }
}

/**
 * Match every hero box and every item box of the layout against the icon
 * library. Pure function over pixels: no screen access, no key access.
 */
export function detectScoreboard(
  cv: Cv,
  image: RawImage,
  layout: ScoreboardLayout,
  heroIcons: readonly PreparedIcon[],
  itemIcons: readonly PreparedIcon[],
  topN = SCOREBOARD_TOP_CANDIDATES
): RawScoreboardMatch {
  const heroes: RawSlotMatch[] = layout.heroSlots.map((box) =>
    matchBox(cv, image, box, heroIcons, topN)
  )
  const items: RawSlotMatch[][] = layout.heroSlots.map((_, heroIndex) =>
    (layout.itemSlots[heroIndex] ?? []).map((box) => matchBox(cv, image, box, itemIcons, topN))
  )
  return { heroes, items }
}
