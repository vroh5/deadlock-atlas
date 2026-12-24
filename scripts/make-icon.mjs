// Generates build/icon.png (256x256) and build/icon.ico from a tiny software rasterizer.
// Run: node scripts/make-icon.mjs
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = resolve(root, 'build')
mkdirSync(outDir, { recursive: true })

const S = 256
const px = new Uint8Array(S * S * 4)

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}
function clamp01(v) { return Math.max(0, Math.min(1, v)) }
function smooth(e0, e1, x) { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t) }
function sdRoundRect(x, y, cx, cy, hw, hh, r) {
  const dx = Math.abs(x - cx) - hw + r
  const dy = Math.abs(y - cy) - hh + r
  return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - r
}
function sdSegment(px_, py_, ax, ay, bx, by) {
  const pax = px_ - ax, pay = py_ - ay, bax = bx - ax, bay = by - ay
  const h = clamp01((pax * bax + pay * bay) / (bax * bax + bay * bay))
  return Math.hypot(pax - bax * h, pay - bay * h)
}

const c1 = hex('#0a1622')
const c2 = hex('#0f2f33')
const mint = hex('#5ee6b0')
const lime = hex('#c8f56a')
const gold = hex('#ffd166')

for (let y = 0; y < S; y++) {
  for (let x = 0; x < S; x++) {
    const fx = x + 0.5, fy = y + 0.5
    // base rounded tile
    const dTile = sdRoundRect(fx, fy, 128, 128, 118, 118, 56)
    const tileA = 1 - smooth(-1.2, 1.2, dTile)
    if (tileA <= 0) continue
    // diagonal gradient + soft radial glow
    const t = clamp01((fx + fy) / (2 * S))
    let col = mix(c1, c2, Math.pow(t, 1.15))
    const glow = Math.exp(-(((fx - 176) ** 2 + (fy - 70) ** 2) / (2 * 74 ** 2)))
    col = mix(col, mint, glow * 0.35)
    // subtle grid
    if (fx % 32 < 1.2 || fy % 32 < 1.2) col = mix(col, [255, 255, 255], 0.035)

    // outer ring
    const r = Math.hypot(fx - 128, fy - 128)
    const ring = smooth(5.5, 3.5, Math.abs(r - 84))
    col = mix(col, mint, ring * 0.55)
    const ringOuter = smooth(1.6, 0.2, Math.abs(r - 96))
    col = mix(col, mint, ringOuter * 0.16)

    // compass needle: two sharp diamonds crossing the centre, rotated 38deg
    const ang = (-38 * Math.PI) / 180
    const ca = Math.cos(ang), sa = Math.sin(ang)
    const rx = (fx - 128) * ca - (fy - 128) * sa
    const ry = (fx - 128) * sa + (fy - 128) * ca
    // north-east pointing needle (mint -> lime gradient)
    const dMain = Math.abs(rx) / 13 + Math.abs(ry) / 86 - 1 // diamond in local space
    const mainA = 1 - smooth(-0.03, 0.03, dMain)
    if (mainA > 0) {
      const grad = clamp01((ry + 86) / 172)
      const needleTop = mix(lime, mint, 1 - grad)
      const north = ry < 0
      const needle = north ? needleTop : mix(hex('#12343a'), hex('#1c4a4d'), grad)
      // split shading down the centre line
      const shade = north ? (rx > 0 ? 1.0 : 0.82) : (rx > 0 ? 0.95 : 0.8)
      col = mix(col, needle.map((v) => v * shade), mainA)
    }
    // small counterweight diamond (gold) opposite
    const dTail = Math.abs(rx) / 7 + Math.abs(ry - 62) / 26 - 1
    const tailA = 1 - smooth(-0.05, 0.05, dTail)
    if (tailA > 0) col = mix(col, gold, tailA * 0.95)
    // centre pivot
    const pivot = 1 - smooth(5, 7, Math.hypot(fx - 128, fy - 128))
    col = mix(col, hex('#071018'), pivot)
    const pivotDot = 1 - smooth(2.2, 3.4, Math.hypot(fx - 128, fy - 128))
    col = mix(col, lime, pivotDot)

    // top-left inner highlight for glass feel
    const hi = Math.exp(-(((fx - 70) ** 2 + (fy - 52) ** 2) / (2 * 42 ** 2)))
    col = mix(col, [255, 255, 255], hi * 0.07 * (1 - smooth(-1, 1, dTile)))

    const i = (y * S + x) * 4
    px[i] = Math.max(0, Math.min(255, Math.round(col[0])))
    px[i + 1] = Math.max(0, Math.min(255, Math.round(col[1])))
    px[i + 2] = Math.max(0, Math.min(255, Math.round(col[2])))
    px[i + 3] = Math.round(255 * tileA)
  }
}

// ---- PNG encoder -----------------------------------------------------------
const crcTable = new Uint32Array(256)
for (let n = 0; n < 256; n++) {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  crcTable[n] = c >>> 0
}
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crc])
}
function encodePng(width, height, rgba) {
  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}

const png = encodePng(S, S, px)
writeFileSync(resolve(outDir, 'icon.png'), png)

// Downscaled 48px PNG for tray / small icon usage
function downscale(src, size) {
  const out = new Uint8Array(size * size * 4)
  const factor = S / size
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0, wsum = 0
      const y0 = Math.floor(y * factor), y1 = Math.min(S, Math.ceil((y + 1) * factor))
      const x0 = Math.floor(x * factor), x1 = Math.min(S, Math.ceil((x + 1) * factor))
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * S + xx) * 4
          const wa = src[i + 3] / 255
          r += src[i] * wa; g += src[i + 1] * wa; b += src[i + 2] * wa; a += src[i + 3]; wsum += wa
        }
      }
      const o = (y * size + x) * 4
      out[o] = wsum ? Math.round(r / wsum) : 0
      out[o + 1] = wsum ? Math.round(g / wsum) : 0
      out[o + 2] = wsum ? Math.round(b / wsum) : 0
      out[o + 3] = Math.round(a / ((y1 - y0) * (x1 - x0)))
    }
  }
  return out
}
const png48 = encodePng(48, 48, downscale(px, 48))
const png32 = encodePng(32, 32, downscale(px, 32))
const png16 = encodePng(16, 16, downscale(px, 16))

// ---- ICO (PNG-embedded entries) --------------------------------------------
const images = [png16, png32, png48, png]
const header = Buffer.alloc(6)
header.writeUInt16LE(0, 0)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(images.length, 4)
const sizes = [16, 32, 48, 256]
const entries = []
let offset = 6 + images.length * 16
for (let i = 0; i < images.length; i++) {
  const e = Buffer.alloc(16)
  e[0] = sizes[i] === 256 ? 0 : sizes[i]
  e[1] = sizes[i] === 256 ? 0 : sizes[i]
  e[2] = 0
  e[3] = 0
  e.writeUInt16LE(1, 4)
  e.writeUInt16LE(32, 6)
  e.writeUInt32LE(images[i].length, 8)
  e.writeUInt32LE(offset, 12)
  entries.push(e)
  offset += images[i].length
}
writeFileSync(resolve(outDir, 'icon.ico'), Buffer.concat([header, ...entries, ...images]))
console.log('icon written:', resolve(outDir, 'icon.png'), resolve(outDir, 'icon.ico'))
