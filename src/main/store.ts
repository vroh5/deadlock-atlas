import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DEFAULT_SETTINGS, type OverlaySettings, type Settings, type SettingsPatch } from '@shared/types'
import { clamp } from '@shared/format'

let filePath = ''
let state: Settings = structuredClone(DEFAULT_SETTINGS)

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function sanitize(input: Partial<Settings>): Settings {
  const d = structuredClone(DEFAULT_SETTINGS)
  const out: Settings = {
    ...d,
    ...input,
    overlay: { ...d.overlay, ...(isObj(input.overlay) ? input.overlay : {}) },
    hotkeys: { ...d.hotkeys, ...(isObj(input.hotkeys) ? input.hotkeys : {}) }
  }
  if (typeof out.accountId !== 'number' || !Number.isFinite(out.accountId) || out.accountId <= 0) out.accountId = null
  out.theme = out.theme === 'light' ? 'light' : 'dark'
  out.overlay.opacity = clamp(Number(out.overlay.opacity) || 1, 0.5, 1)
  out.overlay.enabled = Boolean(out.overlay.enabled)
  out.overlay.locked = out.overlay.locked !== false
  out.overlay.bounds = out.overlay.bounds && typeof out.overlay.bounds.x === 'number' ? out.overlay.bounds : null
  out.pollIntervalMs = clamp(Math.round(Number(out.pollIntervalMs) || 30000), 15000, 120000)
  out.launchAtLogin = Boolean(out.launchAtLogin)
  out.minimizeToTray = out.minimizeToTray !== false
  out.hasOnboarded = Boolean(out.hasOnboarded)
  out.paused = Boolean(out.paused)
  return out
}

export function initStore(): void {
  filePath = join(app.getPath('userData'), 'settings.json')
  try {
    if (existsSync(filePath)) {
      const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as Partial<Settings>
      state = sanitize(parsed)
    } else {
      state = structuredClone(DEFAULT_SETTINGS)
      persist()
    }
  } catch (err) {
    console.error('[store] failed to read settings, using defaults:', err)
    state = structuredClone(DEFAULT_SETTINGS)
  }
}

function persist(): void {
  try {
    mkdirSync(dirname(filePath), { recursive: true })
    const tmp = `${filePath}.tmp`
    writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8')
    renameSync(tmp, filePath)
  } catch (err) {
    console.error('[store] failed to write settings:', err)
  }
}

export function getSettings(): Settings {
  return structuredClone(state)
}

export function updateSettings(patch: SettingsPatch): Settings {
  const next: Partial<Settings> = {
    ...state,
    ...patch,
    overlay: { ...state.overlay, ...(patch.overlay ?? {}) },
    hotkeys: { ...state.hotkeys, ...(patch.hotkeys ?? {}) }
  }
  state = sanitize(next)
  persist()
  return structuredClone(state)
}
