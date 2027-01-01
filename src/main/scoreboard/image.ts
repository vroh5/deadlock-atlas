/** Plain RGBA pixel buffer shared by the capture, matcher and icon helpers. */
export interface RawImage {
  width: number
  height: number
  /** RGBA, 4 bytes per pixel, row-major. */
  data: Uint8Array
}

/** Copy a pixel box out of an image. Returns null when the box is empty or outside the image. */
export function cropPixels(
  image: RawImage,
  x: number,
  y: number,
  width: number,
  height: number
): RawImage | null {
  const sx = Math.max(0, Math.floor(x))
  const sy = Math.max(0, Math.floor(y))
  const ex = Math.min(image.width, Math.floor(x + width))
  const ey = Math.min(image.height, Math.floor(y + height))
  const w = ex - sx
  const h = ey - sy
  if (w < 2 || h < 2) return null
  const data = new Uint8Array(w * h * 4)
  for (let row = 0; row < h; row++) {
    const from = ((sy + row) * image.width + sx) * 4
    data.set(image.data.subarray(from, from + w * 4), row * w * 4)
  }
  return { width: w, height: h, data }
}
