import { app } from 'electron'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const API_BASE = 'https://api.deadlock-api.com'
export const USER_AGENT = 'DeadlockAtlasDesktop/1.0 (+https://github.com/; Windows; Electron)'
const DEFAULT_TIMEOUT_MS = 15_000
const DEFAULT_TTL_MS = 10 * 60 * 1000

export class HttpError extends Error {
  status: number
  url: string
  constructor(status: number, url: string, message?: string) {
    super(message ?? `Request failed with status ${status}`)
    this.name = 'HttpError'
    this.status = status
    this.url = url
  }
}

interface CacheEntry {
  exp: number
  data: unknown
}

export interface RequestOptions {
  ttlMs?: number
  timeoutMs?: number
  /** Allow serving stale data when the network request fails (default true). */
  disk?: boolean
  /** Number of retries for transient failures (default 1). */
  retries?: number
}

const memory = new Map<string, CacheEntry>()
const inflight = new Map<string, Promise<unknown>>()
let cacheDir = ''
let cacheReady = false

export function initApiCache(): void {
  try {
    cacheDir = join(app.getPath('userData'), 'cache')
    mkdirSync(cacheDir, { recursive: true })
    cacheReady = true
  } catch (err) {
    console.error('[api] cache dir unavailable:', err)
    cacheReady = false
  }
}

/** On-disk API cache size and file count. */
export function cacheInfo(): { bytes: number; files: number; dir: string } {
  if (!cacheReady || !cacheDir) return { bytes: 0, files: 0, dir: '' }
  let bytes = 0
  let files = 0
  try {
    for (const name of readdirSync(cacheDir)) {
      try {
        const st = statSync(join(cacheDir, name))
        if (!st.isFile()) continue
        files++
        bytes += st.size
      } catch {
        /* skip a file that vanished */
      }
    }
  } catch {
    /* cache dir may be unavailable */
  }
  return { bytes, files, dir: cacheDir }
}

/** Delete cached API responses (disk files and the in-memory copy). */
export function clearApiCache(): { ok: boolean; removedFiles: number; freedBytes: number; error?: string } {
  const before = cacheInfo()
  memory.clear()
  if (!cacheReady || !cacheDir) return { ok: false, removedFiles: 0, freedBytes: 0, error: 'Cache folder is unavailable.' }
  let removed = 0
  try {
    for (const name of readdirSync(cacheDir)) {
      try {
        rmSync(join(cacheDir, name), { force: true })
        removed++
      } catch {
        /* keep going; report what was removed */
      }
    }
  } catch (err) {
    return { ok: false, removedFiles: removed, freedBytes: 0, error: err instanceof Error ? err.message : String(err) }
  }
  const after = cacheInfo()
  return { ok: after.files === 0, removedFiles: removed, freedBytes: Math.max(0, before.bytes - after.bytes) }
}

function keyFor(url: string): string {
  return createHash('sha1').update(url).digest('hex')
}

function diskPath(url: string): string {
  return join(cacheDir, `${keyFor(url)}.json`)
}

function readDisk(url: string): CacheEntry | null {
  if (!cacheReady) return null
  try {
    const p = diskPath(url)
    if (!existsSync(p)) return null
    const parsed = JSON.parse(readFileSync(p, 'utf8')) as CacheEntry
    if (parsed && typeof parsed.exp === 'number' && 'data' in parsed) return parsed
    return null
  } catch {
    return null
  }
}

function writeDisk(url: string, entry: CacheEntry): void {
  if (!cacheReady) return
  try {
    writeFileSync(diskPath(url), JSON.stringify(entry), 'utf8')
  } catch {
    /* cache writes are best-effort */
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function buildUrl(base: string, query?: Record<string, string | number | boolean | null | undefined>): string {
  const url = new URL(base)
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v === null || v === undefined || v === '') continue
      url.searchParams.set(k, String(v))
    }
  }
  return url.toString()
}

/** Raw HTTP JSON with caching, retries, and stale-on-error fallback. */
export async function httpJson<T>(url: string, opts: RequestOptions = {}): Promise<T> {
  const ttlMs = opts.ttlMs ?? DEFAULT_TTL_MS
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const retries = opts.retries ?? 1
  const useDisk = opts.disk !== false

  const mem = memory.get(url)
  if (mem && mem.exp > Date.now()) return mem.data as T

  const pending = inflight.get(url)
  if (pending) return pending as Promise<T>

  const task = (async (): Promise<T> => {
    let lastError: unknown = null
    let staleRetryAfter = 0

    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = await fetch(url, {
          headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
          signal: AbortSignal.timeout(timeoutMs)
        })

        if (res.status === 429) {
          const header = Number(res.headers.get('retry-after') ?? '')
          staleRetryAfter = Number.isFinite(header) && header > 0 ? Math.min(header * 1000, 3000) : 1200
          lastError = new HttpError(429, url, 'Rate limited by the Deadlock API')
          if (attempt < retries) {
            await sleep(staleRetryAfter)
            continue
          }
          throw lastError
        }

        if (!res.ok) {
          lastError = new HttpError(res.status, url, `Deadlock API error ${res.status}`)
          if (res.status >= 500 && attempt < retries) {
            await sleep(350)
            continue
          }
          throw lastError
        }

        const data = (await res.json()) as T
        const entry: CacheEntry = { exp: Date.now() + ttlMs, data }
        memory.set(url, entry)
        if (ttlMs > 0 && useDisk) writeDisk(url, entry)
        return data
      } catch (err) {
        if (err instanceof HttpError && err.status !== 429 && err.status < 500) throw err
        lastError = err
        if (attempt < retries) await sleep(350)
      }
    }

    // Network or 5xx failure: fall back to any stale copy we have.
    const staleMem = memory.get(url)
    const stale = useDisk ? readDisk(url) : null
    const best = staleMem ?? stale
    if (best) {
      console.warn('[api] serving stale data after error:', url, lastError instanceof Error ? lastError.message : lastError)
      return best.data as T
    }
    if (lastError instanceof HttpError) throw lastError
    throw new Error(
      `Network request failed: ${lastError instanceof Error ? lastError.message : String(lastError)}`
    )
  })()

  inflight.set(url, task)
  try {
    return await task
  } finally {
    inflight.delete(url)
  }
}

export type Query = Record<string, string | number | boolean | null | undefined>

export async function apiGet<T>(path: string, query?: Query, opts?: RequestOptions): Promise<T> {
  return httpJson<T>(buildUrl(`${API_BASE}${path}`, query), opts)
}

/** Fetch a plain-text resource (used for Steam vanity URL resolution). */
export async function httpText(url: string, timeoutMs = 10_000): Promise<string> {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) DeadlockAtlasDesktop/1.0' },
    signal: AbortSignal.timeout(timeoutMs),
    redirect: 'follow'
  })
  if (!res.ok) throw new HttpError(res.status, url)
  return res.text()
}
