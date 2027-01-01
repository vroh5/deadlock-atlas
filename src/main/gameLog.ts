import { execFileSync } from 'node:child_process'
import { closeSync, existsSync, openSync, readFileSync, readSync, statSync } from 'node:fs'
import { join } from 'node:path'
import {
  MatchLogTracker,
  parseBridgeRoster,
  type BridgeRoster,
  type LogMatchSnapshot
} from '@shared/gameLog'

export type GameLogLevel = 'missing' | 'stale' | 'ready' | 'live'

export interface GameLogSnapshot {
  level: GameLogLevel
  path: string | null
  state: LogMatchSnapshot
  /** True when the parsed state or level differs from the previous poll. */
  changed: boolean
}

/** The log must be written to within this window to count as a running game. */
const FRESH_MS = 3 * 60 * 1000
const BRIDGE_TAIL_BYTES = 256 * 1024
const PATH_TTL_MS = 60_000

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

/** All default console.log locations Atlas checks, for diagnostics. */
export function searchedConsoleLogPaths(): string[] {
  return libraryRoots().map((lib) => join(lib, 'steamapps', 'common', 'Deadlock', 'game', 'citadel', 'console.log'))
}

/** Force the next lookup to scan Steam libraries again. */
export function recheckConsoleLog(): void {
  pathCheckedAt = 0
  cachedPath = null
}

/** Path that the running log watcher is reading, when known. */
export function watchedConsoleLogPath(): string | null {
  return lastPath
}

export function findConsoleLog(now = Date.now()): string | null {
  if (now - pathCheckedAt < PATH_TTL_MS) {
    return cachedPath && existsSync(cachedPath) ? cachedPath : null
  }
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

// ---------------------------------------------------------------- incremental log

const tracker = new MatchLogTracker()
let lastPath: string | null = null
let offset = 0
let partial = ''
let lastSnapshot: LogMatchSnapshot = tracker.snapshot()
let lastLevel: GameLogLevel = 'missing'

let bridgeCache: { path: string; size: number; roster: BridgeRoster | null } | null = null

function readNewText(path: string, from: number, to: number): string {
  const length = to - from
  if (length <= 0) return ''
  const buf = Buffer.allocUnsafe(length)
  const fd = openSync(path, 'r')
  try {
    let read = 0
    while (read < length) {
      const n = readSync(fd, buf, read, length - read, from + read)
      if (n <= 0) break
      read += n
    }
    return buf.subarray(0, read).toString('utf8')
  } finally {
    closeSync(fd)
  }
}

function sameSnapshot(a: LogMatchSnapshot, b: LogMatchSnapshot): boolean {
  return (
    a.searching === b.searching &&
    a.searchingSinceSec === b.searchingSinceSec &&
    (a.match?.matchId ?? null) === (b.match?.matchId ?? null) &&
    (a.match?.lobbyCreatedSec ?? null) === (b.match?.lobbyCreatedSec ?? null) &&
    (a.match?.gameStartedSec ?? null) === (b.match?.gameStartedSec ?? null)
  )
}

function resetWatcher(path: string | null): void {
  tracker.reset()
  lastPath = path
  offset = 0
  partial = ''
  bridgeCache = null
}

/**
 * Cheap poll intended to run about once a second: stats the log, reads only
 * newly appended bytes, and folds them into the match-state tracker.
 */
export function pollGameLog(now = Date.now()): GameLogSnapshot {
  const prevLevel = lastLevel
  const prevSnapshot = lastSnapshot
  const path = findConsoleLog(now)
  if (!path) {
    if (lastPath !== null) resetWatcher(null)
    lastLevel = 'missing'
    lastSnapshot = { searching: false, searchingSinceSec: null, match: null }
    return { level: lastLevel, path: null, state: lastSnapshot, changed: prevLevel !== 'missing' }
  }
  if (path !== lastPath) resetWatcher(path)
  let stat: ReturnType<typeof statSync>
  try {
    stat = statSync(path)
  } catch {
    resetWatcher(null)
    lastLevel = 'missing'
    lastSnapshot = { searching: false, searchingSinceSec: null, match: null }
    return { level: lastLevel, path: null, state: lastSnapshot, changed: prevLevel !== 'missing' }
  }
  if (now - stat.mtimeMs > FRESH_MS) {
    // Keep the read offset (the log file can be several MB), but drop any match
    // that was still open when the game stopped writing, so a closed game never
    // leaves the popup stuck in a match.
    if (lastLevel !== 'stale') {
      tracker.reset()
      bridgeCache = null
    }
    lastLevel = 'stale'
    lastSnapshot = { searching: false, searchingSinceSec: null, match: null }
    return {
      level: lastLevel,
      path,
      state: lastSnapshot,
      changed: prevLevel !== 'stale' || prevSnapshot.match !== null || prevSnapshot.searching
    }
  }
  if (stat.size < offset) resetWatcher(path)
  if (stat.size > offset) {
    try {
      const chunk = readNewText(path, offset, stat.size)
      offset = stat.size
      const text = partial + chunk
      const lines = text.split('\n')
      partial = lines.pop() ?? ''
      for (const raw of lines) {
        const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw
        if (line) tracker.applyLine(line, now)
      }
    } catch {
      /* a transiently locked log will be retried on the next poll */
    }
  }
  const state = tracker.snapshot(now)
  lastSnapshot = state
  lastLevel = state.match ? 'live' : 'ready'
  const changed = prevLevel !== lastLevel || !sameSnapshot(state, prevSnapshot)
  return { level: lastLevel, path, state, changed }
}

/** Newest Mod Manager live bridge panels in the log tail, when the bridge is installed. */
export function readCurrentBridge(): BridgeRoster | null {
  const path = lastPath
  if (!path) return null
  try {
    const stat = statSync(path)
    if (bridgeCache && bridgeCache.path === path && bridgeCache.size === stat.size) return bridgeCache.roster
    const size = stat.size
    if (size <= 0) return null
    const start = Math.max(0, size - BRIDGE_TAIL_BYTES)
    const text = readNewText(path, start, size)
    const roster = parseBridgeRoster(text)
    bridgeCache = { path, size, roster }
    return roster
  } catch {
    return null
  }
}
