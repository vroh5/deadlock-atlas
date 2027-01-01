import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  APP_ZOOM_DEFAULT,
  APP_ZOOM_MAX,
  APP_ZOOM_MIN,
  DEFAULT_SETTINGS,
  OVERLAY_MAX_OPACITY,
  OVERLAY_MIN_OPACITY,
  OVERLAY_OVERSCALE_DEFAULT,
  OVERLAY_OVERSCALE_MAX,
  OVERLAY_OVERSCALE_MIN,
  OVERLAY_SCALE_DEFAULT,
  OVERLAY_SCALE_MAX,
  OVERLAY_SCALE_MIN,
  OVERLAY_SCALE_REV,
  OVERLAY_TEXT_DEFAULT,
  OVERLAY_TEXT_MAX,
  OVERLAY_TEXT_MIN,
  OVERSCALE_REV,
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
  // A saved scale without the marker came from an old default. Move it to the
  // current smallest default; a scale the user chose with the slider has the marker.
  if (!custom) return OVERLAY_SCALE_DEFAULT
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
  const inputScoreboard: Record<string, unknown> = isObj(input.scoreboard)
    ? (input.scoreboard as Record<string, unknown>)
    : {}
  const out: Settings = {
    ...d,
    ...input,
    overlay: {
      enabled: inputOverlay.enabled !== undefined ? Boolean(inputOverlay.enabled) : d.overlay.enabled,
      autoShow: inputOverlay.autoShow !== undefined ? Boolean(inputOverlay.autoShow) : d.overlay.autoShow,
      opacity: clamp(
        Number(inputOverlay.opacity) || OVERLAY_MAX_OPACITY,
        OVERLAY_MIN_OPACITY,
        OVERLAY_MAX_OPACITY
      ),
      // Older builds saved a larger scale. Move them once to the current small default.
      scale: Number(inputOverlay.scaleRev) < OVERLAY_SCALE_REV ? OVERLAY_SCALE_DEFAULT : sanitizeScale(inputOverlay),
      scaleCustom: Number(inputOverlay.scaleRev) < OVERLAY_SCALE_REV ? false : inputOverlay.scaleCustom === true,
      scaleRev: OVERLAY_SCALE_REV,
      // Older builds saved smaller text. The new 50% default needs larger text to stay readable.
      textScale: Number(inputOverlay.scaleRev) < OVERLAY_SCALE_REV
        ? OVERLAY_TEXT_DEFAULT
        : clamp(Number(inputOverlay.textScale) || OVERLAY_TEXT_DEFAULT, OVERLAY_TEXT_MIN, OVERLAY_TEXT_MAX),
      // In-game popup overscaling (separate from the app overscaling).
      overscale: Number(input.overscaleRev) < OVERSCALE_REV
        ? OVERLAY_OVERSCALE_DEFAULT
        : clamp(
            Number(inputOverlay.overscale) || OVERLAY_OVERSCALE_DEFAULT,
            OVERLAY_OVERSCALE_MIN,
            OVERLAY_OVERSCALE_MAX
          ),
      // Old builds saved a width/height box (bounds). Those are ignored on
      // purpose so the new 640 px panel starts centered at its default size.
      position: sanitizePosition(inputOverlay.position),
      collapsed: inputOverlay.collapsed !== undefined ? Boolean(inputOverlay.collapsed) : d.overlay.collapsed,
      panel: sanitizePanel(inputOverlay.panel)
    },
    hotkeys: {
      toggle:
        typeof inputHotkeys.toggle === 'string' && inputHotkeys.toggle.trim()
          ? inputHotkeys.toggle.trim()
          : d.hotkeys.toggle,
      sidebar:
        typeof inputHotkeys.sidebar === 'string' && inputHotkeys.sidebar.trim()
          ? inputHotkeys.sidebar.trim()
          : d.hotkeys.sidebar
    },
    scoreboard: {
      enabled:
        inputScoreboard.enabled !== undefined
          ? Boolean(inputScoreboard.enabled)
          : d.scoreboard.enabled,
      debug: inputScoreboard.debug !== undefined ? Boolean(inputScoreboard.debug) : d.scoreboard.debug
    }
  }
  if (typeof out.accountId !== 'number' || !Number.isFinite(out.accountId) || out.accountId <= 0) out.accountId = null
  out.theme = out.theme === 'light' ? 'light' : 'dark'
  out.overscaleRev = OVERSCALE_REV
  // Old builds saved a smaller app zoom (80–140%). Start them at the new 100% default once.
  out.appZoom =
    Number(input.overscaleRev) < OVERSCALE_REV
      ? APP_ZOOM_DEFAULT
      : clamp(Number(out.appZoom) || APP_ZOOM_DEFAULT, APP_ZOOM_MIN, APP_ZOOM_MAX)
  out.pollIntervalMs = clamp(Math.round(Number(out.pollIntervalMs) || 30000), 15000, 120000)
  out.launchAtLogin = Boolean(out.launchAtLogin)
  out.startMinimized = Boolean(out.startMinimized)
  out.minimizeToTray = out.minimizeToTray !== false
  out.hideMainInMatch = Boolean(out.hideMainInMatch)
  out.reduceMotion = Boolean(out.reduceMotion)
  out.notifications = out.notifications !== false
  out.defaultMode = out.defaultMode === 'unranked' || out.defaultMode === 'brawl' ? out.defaultMode : 'ranked'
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

/** Reset every preference to its default. The linked Steam account and onboarding state stay. */
export function resetSettings(): Settings {
  const keep = {
    accountId: state.accountId,
    accountName: state.accountName,
    accountAvatar: state.accountAvatar,
    hasOnboarded: state.hasOnboarded
  }
  state = sanitize({ ...structuredClone(DEFAULT_SETTINGS), ...keep })
  persist()
  return structuredClone(state)
}

export function getSettingsFilePath(): string {
  return filePath
}

export function updateSettings(patch: SettingsPatch): Settings {
  const overlayPatch: Partial<Settings['overlay']> = { ...(patch.overlay ?? {}) }
  if (overlayPatch.scale !== undefined) overlayPatch.scaleCustom = true
  const next: Partial<Settings> = {
    ...state,
    ...patch,
    overlay: { ...state.overlay, ...overlayPatch },
    hotkeys: { ...state.hotkeys, ...(patch.hotkeys ?? {}) },
    scoreboard: { ...state.scoreboard, ...(patch.scoreboard ?? {}) }
  }
  state = sanitize(next)
  persist()
  return structuredClone(state)
}
