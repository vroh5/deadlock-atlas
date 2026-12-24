import { execFileSync } from 'node:child_process'
import { closeSync, existsSync, openSync, readFileSync, readSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { parseBridgeRoster, parseLastLobbyLine, type BridgeRoster } from '@shared/gameLog'

export type GameLogLevel = 'missing' | 'stale' | 'ready' | 'live'

export interface GameLogStatus {
  level: GameLogLevel
  path: string | null
  live: { matchId: number; startTime: number } | null
}

/** The log must be written to within this window to count as a running game. */
const FRESH_MS = 3 * 60 * 1000
const CHUNK_BYTES = 256 * 1024
const MAX_CHUNKS = 64
const PATH_TTL_MS = 30_000

let cachedPath: string | null = null
let pathCheckedAt = 0

function steamRoots(): string[] {
  const roots = new Set<string>()
  if (process.platform === 'win32') {
    try {
      const out = execFileSync('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], {
        encoding: 'utf8',
        timeout: 3000,
        windowsHide: true
      })
      const m = /SteamPath\s+REG_SZ\s+(.+)/i.exec(out)
      if (m) roots.add(m[1].trim())
    } catch {
      /* registry lookup is best effort */
    }
  }
  for (const p of [
    'C:\\Program Files (x86)\\Steam',
    'C:\\Program Files\\Steam',
    'C:\\Steam',
    'D:\\Steam',
    'D:\\SteamLibrary',
    'E:\\Steam',
    'E:\\SteamLibrary',
    'F:\\SteamLibrary',
    'G:\\SteamLibrary'
  ]) {
    roots.add(p)
  }
  return [...roots]
}

function libraryRoots(): string[] {
  const libs = new Set<string>()
  for (const root of steamRoots()) {
    libs.add(root)
    try {
      const vdfPath = join(root, 'steamapps', 'libraryfolders.vdf')
      if (!existsSync(vdfPath)) continue
      const vdf = readFileSync(vdfPath, 'utf8')
      for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) {
        libs.add(m[1].replace(/\\\\/g, '\\'))
      }
    } catch {
      /* a broken library file must not stop the scan */
    }
  }
  return [...libs]
}

export function findConsoleLog(now = Date.now()): string | null {
  if (cachedPath && now - pathCheckedAt < PATH_TTL_MS && existsSync(cachedPath)) return cachedPath
  pathCheckedAt = now
  for (const lib of libraryRoots()) {
    const candidate = join(lib, 'steamapps', 'common', 'Deadlock', 'game', 'citadel', 'console.log')
    if (existsSync(candidate)) {
      cachedPath = candidate
      return candidate
    }
  }
  cachedPath = null
  return null
}

function readChunk(fd: number, start: number, length: number): string {
  const buf = Buffer.alloc(length)
  const read = readSync(fd, buf, 0, length, start)
  return buf.subarray(0, read).toString('utf8')
}

/** Walk the log backwards for the newest lobby line, so a long match log still resolves. */
function findNewestLobbyEvent(path: string, now: number) {
  const size = statSync(path).size
  if (size <= 0) return null
  const fd = openSync(path, 'r')
  try {
    let end = size
    let carry = ''
    for (let i = 0; i < MAX_CHUNKS && end > 0; i++) {
      const start = Math.max(0, end - CHUNK_BYTES)
      const text = readChunk(fd, start, end - start) + carry
      const event = parseLastLobbyLine(text, now)
      if (event) return event
      // Keep a partial first line for the next chunk, and skip a tiny overlap.
      const firstNewline = text.indexOf('\n')
      carry = firstNewline >= 0 ? text.slice(0, firstNewline + 1) : text
      end = start
    }
    return null
  } finally {
    closeSync(fd)
  }
}

/** Newest Mod Manager live bridge panels in the log tail, when the bridge is installed. */
export function readGameLogBridge(path: string): BridgeRoster | null {
  try {
    const size = statSync(path).size
    if (size <= 0) return null
    const start = Math.max(0, size - CHUNK_BYTES)
    const fd = openSync(path, 'r')
    try {
      return parseBridgeRoster(readChunk(fd, start, size - start))
    } finally {
      closeSync(fd)
    }
  } catch {
    return null
  }
}

export function readGameLogStatus(now = Date.now()): GameLogStatus {
  const path = findConsoleLog(now)
  if (!path) return { level: 'missing', path: null, live: null }
  try {
    const stat = statSync(path)
    if (now - stat.mtimeMs > FRESH_MS) return { level: 'stale', path, live: null }
    const last = findNewestLobbyEvent(path, now)
    if (last && last.action === 'created') {
      const startTime = last.stampSec ?? Math.floor(stat.mtimeMs / 1000)
      // A lobby line from hours ago with no "destroyed" line (crash/alt-f4) is not live.
      if (now / 1000 - startTime < 3 * 3600) {
        return { level: 'live', path, live: { matchId: last.matchId, startTime } }
      }
    }
    return { level: 'ready', path, live: null }
  } catch {
    return { level: 'missing', path: null, live: null }
  }
}
