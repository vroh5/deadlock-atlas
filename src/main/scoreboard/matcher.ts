import { createRequire } from 'node:module'
import type { ScoreboardCandidate } from '@shared/scoreboard'
import type { RawImage } from './image'

/**
 * OpenCV.js (WASM) wrapper. The module is a thenable; awaiting it resolves to
 * the `cv` namespace. Only this file touches raw OpenCV calls.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Cv = any

let cvPromise: Promise<Cv> | null = null

export function loadOpenCv(): Promise<Cv> {
  if (!cvPromise) {
    cvPromise = (async () => {
      // Load the CommonJS build directly so no bundler interop wraps its thenable.
      const localRequire = createRequire(import.meta.url)
      const loaded: Cv = localRequire('@techstark/opencv-js')
      let candidate: Cv = loaded
      if (candidate && typeof candidate.then === 'function') candidate = await candidate
      if (!candidate?.Mat && loaded?.default) candidate = loaded.default
      if (!candidate?.Mat) throw new Error('OpenCV did not load')
      return candidate
    })()
  }
  return cvPromise
}

/** Side of the square grayscale sample used for every comparison. */
export const ICON_SIZE = 64

export interface PreparedIcon {
  name: string
  mat: Cv
}

function toSquareGray(cv: Cv, image: RawImage, size: number): Cv {
  const rgba = cv.matFromArray(image.height, image.width, cv.CV_8UC4, Array.from(image.data))
  const gray = new cv.Mat()
  const square = new cv.Mat()
  try {
    cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY)
    cv.resize(gray, square, new cv.Size(size, size), 0, 0, cv.INTER_AREA)
    return square
  } catch (err) {
    square.delete()
    throw err
  } finally {
    rgba.delete()
    gray.delete()
  }
}

/** Turn one icon image into a 64×64 grayscale OpenCV matrix. Free it with disposeIcons(). */
export function prepareIcon(cv: Cv, name: string, image: RawImage): PreparedIcon {
  return { name, mat: toSquareGray(cv, image, ICON_SIZE) }
}

export function disposeIcons(icons: readonly PreparedIcon[]): void {
  for (const icon of icons) {
    try {
      icon.mat.delete()
    } catch {
      /* already freed */
    }
  }
}

/**
 * Score one crop against every icon with template matching (TM_CCOEFF_NORMED).
 * Returns the best icons, highest score first. Scores are 0..1.
 */
export function matchCrop(
  cv: Cv,
  crop: RawImage,
  icons: readonly PreparedIcon[],
  topN = 5
): ScoreboardCandidate[] {
  if (!crop || crop.width < 4 || crop.height < 4 || icons.length === 0) return []
  const sample = toSquareGray(cv, crop, ICON_SIZE)
  const result = new cv.Mat()
  const out: ScoreboardCandidate[] = []
  try {
    for (const icon of icons) {
      if (!icon.mat || icon.mat.rows !== ICON_SIZE || icon.mat.cols !== ICON_SIZE) continue
      try {
        cv.matchTemplate(sample, icon.mat, result, cv.TM_CCOEFF_NORMED)
        const mm = cv.minMaxLoc(result)
        const raw = Number(mm?.maxVal)
        const score = Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 0
        out.push({ name: icon.name, score })
      } catch {
        /* one bad icon must not stop the match */
      }
    }
  } finally {
    sample.delete()
    result.delete()
  }
  out.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
  return out.slice(0, Math.max(1, topN))
}
