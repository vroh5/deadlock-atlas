/**
 * Crop boxes for the in-game scoreboard (Tab screen).
 *
 * ============================================================================
 * PLACEHOLDER CROP LAYOUT — NOT MEASURED FROM A REAL SCOREBOARD SCREENSHOT.
 * ============================================================================
 * These boxes are guesses used only so the capture, matcher and debug output
 * can run end to end. `ready` is false, so the result is never written into
 * the overlay yet. When the real scoreboard screenshot is available:
 *   1. Measure the 6 enemy hero portrait boxes and the item boxes on it.
 *   2. Replace the boxes below (fractions of the captured frame, 0..1).
 *   3. Set `ready: true` and keep `label` short.
 * ============================================================================
 */

export interface CropBox {
  /** Left edge as a fraction of the frame width (0..1). */
  x: number
  /** Top edge as a fraction of the frame height (0..1). */
  y: number
  /** Box width as a fraction of the frame width (0..1). */
  w: number
  /** Box height as a fraction of the frame height (0..1). */
  h: number
}

export interface ScoreboardLayout {
  /** False while the boxes are placeholders. Detection is not applied until true. */
  ready: boolean
  label: string
  /** One box per enemy hero, top to bottom (6 rows). */
  heroSlots: CropBox[]
  /** Item boxes per enemy hero, same order as heroSlots. */
  itemSlots: CropBox[][]
}

const PLACEHOLDER_ROWS = 6
const PLACEHOLDER_ITEMS = 6

export const SCOREBOARD_LAYOUT: ScoreboardLayout = {
  ready: false,
  label: 'placeholder — not measured from a real scoreboard screenshot',
  heroSlots: Array.from({ length: PLACEHOLDER_ROWS }, (_, row) => ({
    x: 0.62,
    y: 0.29 + row * 0.075,
    w: 0.032,
    h: 0.058
  })),
  itemSlots: Array.from({ length: PLACEHOLDER_ROWS }, (_, row) =>
    Array.from({ length: PLACEHOLDER_ITEMS }, (__, item) => ({
      x: 0.66 + item * 0.035,
      y: 0.3 + row * 0.075,
      w: 0.03,
      h: 0.05
    }))
  )
}
