import { desktopCapturer, nativeImage, screen, type NativeImage } from 'electron'
import type { RawImage } from './image'

/**
 * Screen capture only: reads the pixels the desktop compositor shows. No game
 * memory is touched and no input is sent to the game.
 */
export interface ScreenCapture {
  raw: RawImage
  png: Buffer
}

/** Grab the primary display at full physical resolution. */
export async function capturePrimaryScreen(): Promise<ScreenCapture> {
  const display = screen.getPrimaryDisplay()
  const scale = display.scaleFactor || 1
  const width = Math.max(1, Math.round(display.size.width * scale))
  const height = Math.max(1, Math.round(display.size.height * scale))
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width, height },
    fetchWindowIcons: false
  })
  if (!sources.length) throw new Error('Screen capture found no screen to read')
  const source =
    sources.find((s) => String(s.display_id) === String(display.id)) ?? sources[0]
  const native = source.thumbnail
  if (native.isEmpty()) throw new Error('Screen capture returned an empty image')
  return { raw: nativeToRaw(native), png: native.toPNG() }
}

/** Convert an Electron image to RGBA pixels. Optional size resamples the image first. */
export function nativeToRaw(image: NativeImage, width?: number, height?: number): RawImage {
  const sized = width && height ? image.resize({ width, height }) : image
  const size = sized.getSize()
  const bmp = sized.toBitmap() // BGRA
  const data = new Uint8Array(size.width * size.height * 4)
  for (let i = 0; i < data.length; i += 4) {
    data[i] = bmp[i + 2]
    data[i + 1] = bmp[i + 1]
    data[i + 2] = bmp[i]
    data[i + 3] = bmp[i + 3]
  }
  return { width: size.width, height: size.height, data }
}

/** Encode RGBA pixels as PNG for the debug folder. */
export function rawToPng(raw: RawImage): Buffer {
  const bmp = Buffer.alloc(raw.width * raw.height * 4)
  for (let i = 0; i < bmp.length; i += 4) {
    bmp[i] = raw.data[i + 2]
    bmp[i + 1] = raw.data[i + 1]
    bmp[i + 2] = raw.data[i]
    bmp[i + 3] = raw.data[i + 3]
  }
  return nativeImage.createFromBitmap(bmp, { width: raw.width, height: raw.height }).toPNG()
}

/** Decode a downloaded icon file and resample it to the matcher size. */
export function decodeIconBuffer(buffer: Buffer, width: number, height: number): RawImage {
  const image = nativeImage.createFromBuffer(buffer)
  if (image.isEmpty()) throw new Error('Could not decode the icon image')
  return nativeToRaw(image, width, height)
}
