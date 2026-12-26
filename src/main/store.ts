import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  DEFAULT_SETTINGS,
  OVERLAY_MAX_OPACITY,
  OVERLAY_MIN_OPACITY,
  OVERLAY_SCALE_DEFAULT,
  OVERLAY_SCALE_MAX,
  OVERLAY_SCALE_MIN,
  type CounterPanelSettings,
  type Settings,
  type SettingsPatch
} from '@shared/types'
import { clamp } from '@shared/format'
import { normalizeEnemySelection } from '@shared/counterItems'

let filePath = ''
let state: Settings = structuredClone(DEFAULT_SETTINGS)

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function sanitizePanel(input: unknown): CounterPanelSettings {
  const raw = isObj(input) ? input : {}
  const selected = Array.isArray(raw.selectedHeroes)
    ? normalizeEnemySelection(raw.selectedHeroes.filter((h): h is string => typeof h === 'string'))
    : []
  return { selectedHeroes: selected }
}

function sanitizePosition(input: unknown): Settings['overlay']['position'] {
  if (!isObj(input)) return null
  const x = Number(input.x)
  const y = Number(input.y)
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null
  return { x: Math.round(x), y: Math.round(y) }
}

function sanitizeScale(inputOverlay: Record<string, unknown>): number {
  const raw = Number(inputOverlay.scale)
  const custom = inputOverlay.scaleCustom === true
  // Old builds saved scale 1 by default without a marker. Treat that as the
  // old default so the panel opens compact; a user-chosen 100% has the marker.
  if (!custom && (!Number.isFinite(raw) || raw <= 0 || raw === 1)) return OVERLAY_SCALE_DEFAULT
  return clamp(raw || OVERLAY_SCALE_DEFAULT, OVERLAY_SCALE_MIN, OVERLAY_SCALE_MAX)
}

function sanitize(input: Partial<Settings>): Settings {
  const d = structuredClone(DEFAULT_SETTINGS)
  const inputOverlay: Record<string, unknown> = isObj(input.overlay)
    ? (input.overlay as Record<string, unknown>)
    : {}
  const inputHotkeys: Record<string, unknown> = isObj(input.hotkeys)
    ? (input.hotkeys as Record<string, unknown>)
    : {}
  const out: Settings = {
    ...d,
    ...input,
    overlay: {
      enabled: inputOverlay.enabled !== undefined ? Boolean(inputOverlay.enabled) : d.overlay.enabled,
      opacity: clamp(
        Number(inputOverlay.opacity) || OVERLAY_MAX_OPACITY,
        OVERLAY_MIN_OPACITY,
        OVERLAY_MAX_OPACITY
      ),
      scale: sanitizeScale(inputOverlay),
      scaleCustom: inputOverlay.scaleCustom === true,
      // Old builds saved a width/height box (bounds). Those are ignored on
      // purpose so the new 640 px panel starts centered at its default size.
      position: sanitizePosition(inputOverlay.position),
      panel: sanitizePanel(inputOverlay.panel)
    },
    hotkeys: {
      toggle:
        typeof inputHotkeys.toggle === 'string' && inputHotkeys.toggle.trim()
          ? inputHotkeys.toggle.trim()
          : d.hotkeys.toggle
    }
  }
  if (typeof out.accountId !== 'number' || !Number.isFinite(out.accountId) || out.accountId <= 0) out.accountId = null
  out.theme = out.theme === 'light' ? 'light' : 'dark'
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
  const overlayPatch: Partial<Settings['overlay']> = { ...(patch.overlay ?? {}) }
  if (overlayPatch.scale !== undefined) overlayPatch.scaleCustom = true
  const next: Partial<Settings> = {
    ...state,
    ...patch,
    overlay: { ...state.overlay, ...overlayPatch },
    hotkeys: { ...state.hotkeys, ...(patch.hotkeys ?? {}) }
  }
  state = sanitize(next)
  persist()
  return structuredClone(state)
}
