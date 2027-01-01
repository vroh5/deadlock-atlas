import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { apiGet, USER_AGENT } from '../api'
import { getHeroes } from '../atlas'
import { assetSlug, resolveCounterHero } from '@shared/counterItems'
import { decodeIconBuffer } from './capture'
import type { RawImage } from './image'
import { ICON_SIZE } from './matcher'

/**
 * Hero and item icons from deadlock-api.com (the same cached asset endpoints
 * the rest of Atlas uses). Images are downloaded once, kept on disk and
 * resampled to 64×64 for the OpenCV matcher.
 */
export interface ScoreboardIcon {
  name: string
  raw: RawImage
}

export interface RawIconEntry {
  name: string
  url: string
}

export interface ScoreboardIconLibrary {
  heroes: ScoreboardIcon[]
  items: ScoreboardIcon[]
}

interface IconIndexEntry {
  name: string
  url: string
  file: string
}

interface IconIndex {
  version: number
  heroes: IconIndexEntry[]
  items: IconIndexEntry[]
}

const INDEX_VERSION = 1
const DAY_MS = 24 * 60 * 60 * 1000

interface RawItemAsset {
  name?: string
  type?: string
  disabled?: boolean
  cost?: number
  image?: string
  image_webp?: string
  shop_image?: string
  shop_image_webp?: string
}

export function iconCacheDir(): string {
  return join(app.getPath('userData'), 'scoreboard-icons')
}

export function iconDebugDir(): string {
  return join(app.getPath('userData'), 'scoreboard-debug')
}

function readIndex(): IconIndex | null {
  try {
    const path = join(iconCacheDir(), 'index.json')
    if (!existsSync(path)) return null
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as IconIndex
    if (parsed && parsed.version === INDEX_VERSION && Array.isArray(parsed.heroes) && Array.isArray(parsed.items)) {
      return parsed
    }
    return null
  } catch {
    return null
  }
}

async function downloadIcon(url: string, target: string): Promise<void> {
  const res = await fetch(url, {
    headers: { Accept: 'image/*', 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(20_000)
  })
  if (!res.ok) throw new Error(`Icon download failed with status ${res.status}`)
  const buffer = Buffer.from(await res.arrayBuffer())
  if (buffer.length === 0) throw new Error('Icon download was empty')
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, buffer)
}

async function withLimit<T>(items: T[], limit: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const i = next++
      if (i >= items.length) return
      try {
        await work(items[i])
      } catch {
        /* one failed icon must not stop the rest */
      }
    }
  })
  await Promise.all(workers)
}

function extensionFor(url: string): string {
  const clean = url.split('?')[0]
  const ext = clean.slice(clean.lastIndexOf('.')).toLowerCase()
  if (ext === '.png' || ext === '.jpg' || ext === '.jpeg' || ext === '.webp') return ext
  return '.png'
}

/** Build the list of hero and item icons the scoreboard can show. */
export async function fetchScoreboardIconList(): Promise<{ heroes: RawIconEntry[]; items: RawIconEntry[] }> {
  const [heroes, rawItems] = await Promise.all([
    getHeroes(),
    apiGet<RawItemAsset[]>('/v1/assets/items', { language: 'english' }, { ttlMs: DAY_MS, disk: true })
  ])
  const heroList: RawIconEntry[] = []
  const seenHeroes = new Set<string>()
  for (const hero of heroes) {
    if (!hero.image) continue
    const name = resolveCounterHero(hero.name) ?? hero.name.trim()
    const key = name.toLowerCase()
    if (!name || seenHeroes.has(key)) continue
    seenHeroes.add(key)
    heroList.push({ name, url: hero.image })
  }
  const itemList: RawIconEntry[] = []
  const seenItems = new Set<string>()
  for (const item of rawItems) {
    if (!item || item.type !== 'upgrade' || item.disabled || !item.name) continue
    if (!(Number(item.cost) > 0)) continue
    // The scoreboard shows the square shop image.
    const image = item.shop_image_webp || item.shop_image || item.image_webp || item.image || ''
    if (!image) continue
    const name = item.name.trim()
    const key = name.toLowerCase()
    if (!name || seenItems.has(key)) continue
    seenItems.add(key)
    itemList.push({ name, url: image })
  }
  return { heroes: heroList, items: itemList }
}

/** Download missing icons, decode them and return the ready-to-match library. */
export async function loadScoreboardIconLibrary(): Promise<ScoreboardIconLibrary> {
  const dir = iconCacheDir()
  mkdirSync(dir, { recursive: true })
  const previous = readIndex()
  const previousFiles = new Map<string, string>()
  for (const entry of [...(previous?.heroes ?? []), ...(previous?.items ?? [])]) {
    previousFiles.set(`${entry.name}\u0000${entry.url}`, entry.file)
  }

  const { heroes, items } = await fetchScoreboardIconList()

  const ensureKind = async (kind: 'heroes' | 'items', entries: RawIconEntry[]): Promise<IconIndexEntry[]> => {
    const out: IconIndexEntry[] = []
    const pending: Array<{ entry: RawIconEntry; index: IconIndexEntry; target: string }> = []
    for (const entry of entries) {
      const key = `${entry.name}\u0000${entry.url}`
      const cached = previousFiles.get(key)
      const ext = extensionFor(entry.url)
      const fileName = cached && existsSync(join(dir, cached)) ? cached : `${assetSlug(entry.name) || 'icon'}${ext}`
      const index: IconIndexEntry = { name: entry.name, url: entry.url, file: join(kind, fileName) }
      out.push(index)
      if (!existsSync(join(dir, index.file))) {
        pending.push({ entry, index, target: join(dir, kind, fileName) })
      }
    }
    await withLimit(pending, 8, async ({ entry, target }) => {
      await downloadIcon(entry.url, target)
    })
    return out.filter((entry) => existsSync(join(dir, entry.file)))
  }

  const [heroIndex, itemIndex] = await Promise.all([
    ensureKind('heroes', heroes),
    ensureKind('items', items)
  ])
  try {
    const index: IconIndex = { version: INDEX_VERSION, heroes: heroIndex, items: itemIndex }
    writeFileSync(join(dir, 'index.json'), JSON.stringify(index, null, 2), 'utf8')
  } catch {
    /* the cache index is best effort */
  }

  const decode = (entries: IconIndexEntry[]): ScoreboardIcon[] => {
    const out: ScoreboardIcon[] = []
    for (const entry of entries) {
      try {
        const buffer = readFileSync(join(dir, entry.file))
        out.push({ name: entry.name, raw: decodeIconBuffer(buffer, ICON_SIZE, ICON_SIZE) })
      } catch {
        /* skip an unreadable icon */
      }
    }
    return out
  }

  return { heroes: decode(heroIndex), items: decode(itemIndex) }
}
