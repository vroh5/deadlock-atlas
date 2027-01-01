import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeImage, Notification, screen, shell, Tray } from 'electron'
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type {
  ApiResult,
  Bootstrap,
  CacheInfo,
  ConnectionStatus,
  DiagnosticsResult,
  LiveState,
  MemoryInfo,
  OverlayConfig,
  Settings,
  SettingsPatch,
  UpdateInfo
} from '@shared/types'
import {
  APP_ZOOM_DEFAULT,
  APP_ZOOM_MAX,
  APP_ZOOM_MIN,
  OVERLAY_DEFAULT_HEIGHT,
  OVERLAY_DESIGN_WIDTH,
  OVERLAY_SCALE_DEFAULT,
  OVERLAY_MAX_OPACITY,
  OVERLAY_MIN_OPACITY,
  OVERLAY_OVERSCALE_DEFAULT,
  OVERLAY_OVERSCALE_MAX,
  OVERLAY_OVERSCALE_MIN,
  OVERLAY_SCALE_MAX,
  OVERLAY_SCALE_MIN,
  OVERLAY_SIDEBAR_ANIM_MS,
  OVERLAY_SIDEBAR_COLLAPSED_WIDTH
} from '@shared/types'
import { clamp } from '@shared/format'
import { DEMO_HEROES, normalizeEnemySelection } from '@shared/counterItems'
import { getSettings, getSettingsFilePath, initStore, resetSettings, updateSettings } from './store'
import { counterDataPath, getCounterData, initCounterData, stopCounterData } from './counters'
import { cacheInfo, clearApiCache, initApiCache } from './api'
import {
  findConsoleLog,
  readCurrentBridge,
  recheckConsoleLog,
  searchedConsoleLogPaths,
  watchedConsoleLogPath
} from './gameLog'
import {
  getHeroDetail,
  getHeroGame,
  getHeroStats,
  getHeroTrends,
  getHeroes,
  getItemDetail,
  getItemStats,
  getLatestPatch,
  getMatchDetail,
  getPatchImpact,
  getPlayerHeroInsights,
  getPlayerLaning,
  getPlayerPerformance,
  getPlayerProfile,
  getPlayerSocial,
  getSteamProfiles,
  resolvePlayer,
  searchPlayers
} from './atlas'
import { LiveService, primeProfile } from './live'
import { ensureDebugRoot, ScoreboardService } from './scoreboard/service'

let mainWindow: BrowserWindow | null = null
let overlayWindow: BrowserWindow | null = null
let tray: Tray | null = null
let live: LiveService
let scoreboard: ScoreboardService
let quitting = false
let hotkeyErrors: string[] = []
/** Overlay was explicitly shown by the user while no match is running. */
let forceShown = false
/** Overlay was hidden by the user while a match is running. */
let hiddenByUser = false
/** Natural (100% scale) height of the overlay content, reported by the renderer. */
let overlayNaturalHeight = OVERLAY_DEFAULT_HEIGHT
/** Picks saved before the demo roster replaced them; restored when the demo ends. */
let demoPrevHeroes: string[] | null = null
/** The main window was hidden by the "hide during matches" setting. */
let hiddenForMatch = false
/** The next main window show is skipped because "start minimised" is on. */
let hideOnFirstShow = false
const UPDATE_REPO = 'vroh5/deadlock-atlas'

// Keep unpackaged dev sessions isolated from an installed build's lock and cache.
if (!app.isPackaged) {
  app.setPath('userData', join(app.getPath('appData'), `${app.getName()}-dev`))
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => showMainWindow())
}

function resourcesIconPath(): string {
  if (app.isPackaged) {
    const p = join(process.resourcesPath, 'icon.png')
    if (existsSync(p)) return p
  }
  const dev = join(__dirname, '../../build/icon.png')
  return dev
}

function rendererDevUrl(): string | null {
  return process.env['ELECTRON_RENDERER_URL'] || null
}

function loadRenderer(win: BrowserWindow, hash?: string): void {
  const devUrl = rendererDevUrl()
  if (devUrl) {
    void win.loadURL(hash ? `${devUrl}#${hash}` : devUrl)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'), hash ? { hash } : undefined)
  }
}

function sendToAll(channel: string, payload: unknown): void {
  for (const win of [mainWindow, overlayWindow]) {
    if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
  }
}

function overlayScale(): number {
  return clamp(Number(getSettings().overlay.scale) || OVERLAY_SCALE_DEFAULT, OVERLAY_SCALE_MIN, OVERLAY_SCALE_MAX)
}

function appZoom(): number {
  return clamp(Number(getSettings().appZoom) || APP_ZOOM_DEFAULT, APP_ZOOM_MIN, APP_ZOOM_MAX)
}

/** In-game popup overscaling (separate from the app overscaling). */
function overlayOverscale(): number {
  return clamp(
    Number(getSettings().overlay.overscale) || OVERLAY_OVERSCALE_DEFAULT,
    OVERLAY_OVERSCALE_MIN,
    OVERLAY_OVERSCALE_MAX
  )
}

/** Total zoom of the overlay window: base panel scale times the popup overscaling. */
function overlayTotalScale(): number {
  return overlayScale() * overlayOverscale()
}

function overlayConfig(): OverlayConfig {
  const s = getSettings()
  return {
    opacity: s.overlay.opacity,
    enabled: s.overlay.enabled,
    demo: live ? live.isDemo() : false,
    forceShown,
    scale: s.overlay.scale
  }
}

/** Panel width in design px: the full sidebar or the narrow collapsed rail. */
function overlayDesignWidth(): number {
  return getSettings().overlay.collapsed ? OVERLAY_SIDEBAR_COLLAPSED_WIDTH : OVERLAY_DESIGN_WIDTH
}

/** Window size for the current scale and the last reported content height. */
function overlaySize(): { width: number; height: number } {
  const scale = overlayTotalScale()
  return {
    width: Math.max(1, Math.round(overlayDesignWidth() * scale)),
    height: Math.max(1, Math.round(overlayNaturalHeight * scale))
  }
}

function overlayBounds(): { x: number; y: number; width: number; height: number } {
  const s = getSettings()
  const { width, height } = overlaySize()
  if (s.overlay.position) {
    const p = s.overlay.position
    const onSomeDisplay = screen.getAllDisplays().some((d) => {
      const wa = d.workArea
      return p.x + 80 > wa.x && p.x + 80 < wa.x + wa.width && p.y + 40 > wa.y && p.y + 40 < wa.y + wa.height
    })
    if (onSomeDisplay) return { x: p.x, y: p.y, width, height }
  }
  const wa = screen.getPrimaryDisplay().workArea
  return {
    x: Math.round(wa.x + (wa.width - width) / 2),
    y: Math.round(wa.y + 72),
    width,
    height
  }
}

function clampToWorkArea(
  x: number,
  y: number,
  width: number,
  height: number
): { x: number; y: number } {
  const display = screen.getDisplayNearestPoint({ x: Math.round(x + width / 2), y: Math.round(y + height / 2) })
  const wa = display.workArea
  return {
    x: Math.round(clamp(x, wa.x, Math.max(wa.x, wa.x + wa.width - width))),
    y: Math.round(clamp(y, wa.y, Math.max(wa.y, wa.y + wa.height - height)))
  }
}

let overlayWidthTimer: NodeJS.Timeout | null = null
/** True while the overlay is collapsing: clicks go through the window to the game. */
let overlayPassThrough = false

/** Let mouse clicks pass through the overlay window to the game. */
function setOverlayPassThrough(on: boolean): void {
  if (!overlayWindow || overlayWindow.isDestroyed()) return
  overlayPassThrough = on
  if (on) overlayWindow.setIgnoreMouseEvents(true, { forward: true })
  else overlayWindow.setIgnoreMouseEvents(false)
}

/**
 * Slide the overlay window width between the full panel and the narrow rail.
 * While the drawer closes, the window ignores mouse clicks so the transparent
 * area outside the rail does not block clicks to the game.
 */
function animateOverlayWidth(): void {
  if (!overlayWindow || overlayWindow.isDestroyed()) return
  if (overlayWidthTimer) {
    clearInterval(overlayWidthTimer)
    overlayWidthTimer = null
  }
  const start = overlayWindow.getBounds()
  const target = overlaySize()
  if (start.width === target.width) {
    setOverlayPassThrough(false)
    applyOverlayGeometry()
    return
  }
  // Closing: ignore mouse clicks for the whole slide. Expanding: accept clicks at once.
  setOverlayPassThrough(target.width < start.width)
  const startedAt = Date.now()
  const duration = Math.max(1, OVERLAY_SIDEBAR_ANIM_MS)
  overlayWidthTimer = setInterval(() => {
    if (!overlayWindow || overlayWindow.isDestroyed()) {
      if (overlayWidthTimer) clearInterval(overlayWidthTimer)
      overlayWidthTimer = null
      return
    }
    const t = Math.min(1, (Date.now() - startedAt) / duration)
    const eased = 1 - Math.pow(1 - t, 3)
    const desired = overlaySize()
    const width = t >= 1 ? desired.width : Math.round(start.width + (desired.width - start.width) * eased)
    const height = t >= 1 ? desired.height : Math.round(start.height + (desired.height - start.height) * eased)
    const x = start.x
    const y = start.y
    const pos = clampToWorkArea(x, y, width, height)
    overlayWindow.setBounds({ x: pos.x, y: pos.y, width, height })
    if (t >= 1) {
      if (overlayWidthTimer) clearInterval(overlayWidthTimer)
      overlayWidthTimer = null
      setOverlayPassThrough(false)
      applyOverlayGeometry()
    }
  }, 16)
}

/** Apply the current scale (page zoom) and content size to the overlay window. */
function applyOverlayGeometry(animateWidth = false): void {
  if (!overlayWindow || overlayWindow.isDestroyed()) return
  const scale = overlayTotalScale()
  try {
    overlayWindow.webContents.setZoomFactor(scale)
  } catch {
    /* zoom is unavailable before the page loads; webPreferences sets it too */
  }
  if (overlayWidthTimer) return // an animation is running and applies the final bounds itself
  if (animateWidth) {
    animateOverlayWidth()
    return
  }
  const { width, height } = overlaySize()
  const b = overlayWindow.getBounds()
  const pos = clampToWorkArea(b.x, b.y, width, height)
  if (b.x !== pos.x || b.y !== pos.y || b.width !== width || b.height !== height) {
    overlayWindow.setBounds({ x: pos.x, y: pos.y, width, height })
  }
}

let overlaySaveTimer: NodeJS.Timeout | null = null

/** Persist the overlay's top-left corner after a move (debounced). */
function scheduleOverlayPositionSave(): void {
  if (overlaySaveTimer) clearTimeout(overlaySaveTimer)
  overlaySaveTimer = setTimeout(() => {
    overlaySaveTimer = null
    if (!overlayWindow || overlayWindow.isDestroyed()) return
    const b = overlayWindow.getBounds()
    const current = getSettings().overlay.position
    if (current && current.x === b.x && current.y === b.y) return
    const next = updateSettings({ overlay: { position: { x: b.x, y: b.y } } })
    sendToAll('settings:changed', next)
  }, 160)
}

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 1060,
    minHeight: 700,
    show: false,
    frame: false,
    backgroundColor: '#070a10',
    title: 'Deadlock Atlas',
    icon: resourcesIconPath(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      // App text and control size from Settings. The overlay has its own scale.
      zoomFactor: appZoom()
    }
  })
  mainWindow.setMenu(null)
  mainWindow.once('ready-to-show', () => {
    if (hideOnFirstShow) {
      hideOnFirstShow = false
      return
    }
    mainWindow?.show()
  })
  mainWindow.on('close', (e) => {
    if (quitting) return
    if (getSettings().minimizeToTray) {
      e.preventDefault()
      mainWindow?.hide()
    } else {
      quitting = true
      app.quit()
    }
  })
  mainWindow.on('closed', () => {
    mainWindow = null
  })
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  loadRenderer(mainWindow)
}

function createOverlayWindow(): void {
  const bounds = overlayBounds()
  overlayWindow = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: true,
    hasShadow: false,
    roundedCorners: false,
    title: 'Deadlock Atlas Overlay',
    icon: resourcesIconPath(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      // Own session so Chromium zoom stays separate from the main window zoom.
      partition: 'atlas-overlay',
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      zoomFactor: overlayTotalScale()
    }
  })
  overlayWindow.setAlwaysOnTop(true, 'screen-saver')
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  overlayPassThrough = false
  overlayWindow.setIgnoreMouseEvents(false)
  overlayWindow.on('moved', scheduleOverlayPositionSave)
  overlayWindow.on('close', (e) => {
    if (!quitting) {
      e.preventDefault()
      overlayWindow?.hide()
    }
  })
  overlayWindow.webContents.on('did-finish-load', () => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.webContents.send('live:state', live.getState())
      overlayWindow.webContents.send('overlay:config', overlayConfig())
      if (scoreboard) overlayWindow.webContents.send('scoreboard:state', scoreboard.getState())
    }
  })
  loadRenderer(overlayWindow, 'overlay')
}

function shouldShowOverlay(): boolean {
  if (live.isDemo()) return true
  const s = getSettings()
  if (!s.overlay.enabled) return false
  const state = live.getState()
  if (state.phase === 'inMatch' || state.phase === 'searching') {
    // When auto-show is off, the overlay only appears through the hotkey or test button.
    if (!s.overlay.autoShow) return forceShown
    return !hiddenByUser
  }
  if (state.phase === 'paused') return false
  return forceShown
}

// ------------------------------------------------------------ notifications

function notify(title: string, body: string): boolean {
  try {
    if (!Notification.isSupported()) return false
    const n = new Notification({ title, body })
    n.on('click', () => showMainWindow())
    n.show()
    return true
  } catch (err) {
    console.warn('[notify] failed:', err)
    return false
  }
}

// --------------------------------------------------------------- diagnostics

function connectionStatus(): ConnectionStatus {
  recheckConsoleLog()
  const found = findConsoleLog(Date.now())
  let bridgeDetected = false
  try {
    bridgeDetected = readCurrentBridge() !== null
  } catch {
    bridgeDetected = false
  }
  const state = live.getState()
  return {
    logPath: found ?? watchedConsoleLogPath(),
    logState: state.gameLog,
    searchedPaths: searchedConsoleLogPaths(),
    bridgeDetected,
    phase: state.phase,
    demo: state.demo,
    trackedName: state.tracked?.name ?? null,
    activeMatchId: state.match?.matchId ?? null,
    activeHero: state.match?.myHeroName ?? null,
    polledAt: state.polledAt,
    fetchedAt: state.fetchedAt,
    error: state.error,
    checkedAt: Date.now()
  }
}

async function memoryInfo(): Promise<MemoryInfo> {
  const cache = cacheInfo()
  try {
    const metrics = app.getAppMetrics()
    let working = 0
    let priv = 0
    for (const m of metrics) {
      working += m.memory.workingSetSize
      priv += m.memory.privateBytes ?? 0
    }
    return {
      workingSetMB: Math.round((working / 1024) * 10) / 10,
      privateMB: Math.round((priv / 1024) * 10) / 10,
      processCount: metrics.length,
      cacheBytes: cache.bytes,
      cacheFiles: cache.files,
      sampledAt: Date.now()
    }
  } catch {
    return {
      workingSetMB: 0,
      privateMB: 0,
      processCount: 0,
      cacheBytes: cache.bytes,
      cacheFiles: cache.files,
      sampledAt: Date.now()
    }
  }
}

function versionParts(v: string): number[] {
  return v.replace(/^v/i, '').split(/[.-]/).map((p) => Number.parseInt(p, 10) || 0)
}

function isNewer(latest: string, current: string): boolean {
  const a = versionParts(latest)
  const b = versionParts(current)
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0)
    if (d !== 0) return d > 0
  }
  return false
}

async function checkUpdates(): Promise<UpdateInfo> {
  const current = app.getVersion()
  const base = { current, latest: null, url: `https://github.com/${UPDATE_REPO}/releases`, publishedAt: null, hasUpdate: false }
  try {
    const res = await fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': `DeadlockAtlasDesktop/${current}` },
      signal: AbortSignal.timeout(8000)
    })
    if (res.status === 404) {
      return { ...base, error: 'No published release found yet.', checkedAt: Date.now() }
    }
    if (!res.ok) {
      return { ...base, error: `Update check failed (GitHub returned ${res.status}).`, checkedAt: Date.now() }
    }
    const json = (await res.json()) as { tag_name?: string; html_url?: string; published_at?: string; draft?: boolean; prerelease?: boolean }
    const latest = typeof json.tag_name === 'string' ? json.tag_name.replace(/^v/i, '') : null
    if (!latest) return { ...base, error: 'The latest release has no version tag.', checkedAt: Date.now() }
    const published = json.published_at ? Math.floor(new Date(json.published_at).getTime() / 1000) : null
    return {
      current,
      latest,
      url: typeof json.html_url === 'string' ? json.html_url : base.url,
      publishedAt: Number.isFinite(published as number) ? published : null,
      hasUpdate: !json.draft && !json.prerelease && isNewer(latest, current),
      error: null,
      checkedAt: Date.now()
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { ...base, error: `Update check failed: ${msg}`, checkedAt: Date.now() }
  }
}

function buildDiagnostics(info: ConnectionStatus, mem: MemoryInfo): string {
  const lines: string[] = []
  const add = (k: string, v: unknown): void => {
    lines.push(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
  }
  lines.push('Deadlock Atlas diagnostics')
  lines.push('==========================')
  add('Created', new Date().toISOString())
  add('App version', app.getVersion())
  add('Electron', process.versions.electron)
  add('Chrome', process.versions.chrome)
  add('Node', process.versions.node)
  add('Platform', `${process.platform} ${process.arch}`)
  add('Packaged', app.isPackaged)
  add('Settings file', getSettingsFilePath())
  lines.push('')
  lines.push('Connection')
  add('Phase', info.phase)
  add('Demo', info.demo)
  add('Tracked player', info.trackedName)
  add('Active match', info.activeMatchId)
  add('Active hero', info.activeHero)
  add('Log file', info.logPath ?? 'not found')
  add('Log state', info.logState)
  add('Scoreboard bridge lines', info.bridgeDetected)
  add('Last poll (unix ms)', info.polledAt)
  add('Last error', info.error)
  add('Searched log paths', info.searchedPaths)
  lines.push('')
  lines.push('Memory')
  add('Working set (MB)', mem.workingSetMB)
  add('Private bytes (MB)', mem.privateMB)
  add('Processes', mem.processCount)
  add('API cache (bytes)', mem.cacheBytes)
  add('API cache files', mem.cacheFiles)
  lines.push('')
  lines.push('Shortcut errors')
  add('Hotkeys', hotkeyErrors)
  lines.push('')
  lines.push('Settings (JSON)')
  lines.push(JSON.stringify(getSettings(), null, 2))
  lines.push('')
  return lines.join('\n')
}

async function exportDiagnostics(targetPath?: string): Promise<DiagnosticsResult> {
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)
  const opts = {
    title: 'Export Deadlock Atlas logs',
    defaultPath: join(app.getPath('documents'), `deadlock-atlas-logs-${stamp}.txt`),
    filters: [{ name: 'Text file', extensions: ['txt'] }]
  }
  try {
    let filePath = typeof targetPath === 'string' && targetPath.trim() ? targetPath.trim() : ''
    if (!filePath) {
      const res = mainWindow && !mainWindow.isDestroyed() ? await dialog.showSaveDialog(mainWindow, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false }
      filePath = res.filePath
    }
    const info = connectionStatus()
    const mem = await memoryInfo()
    writeFileSync(filePath, buildDiagnostics(info, mem), 'utf8')
    return { saved: true, path: filePath }
  } catch (err) {
    return { saved: false, error: err instanceof Error ? err.message : String(err) }
  }
}

function syncOverlay(): void {
  if (!overlayWindow) return
  if (shouldShowOverlay()) applyOverlayGeometry()
  const show = shouldShowOverlay()
  const cfg = overlayConfig()
  if (show) {
    if (!overlayWindow.isVisible()) overlayWindow.showInactive()
    overlayWindow.webContents.send('overlay:config', cfg)
  } else if (overlayWindow.isVisible()) {
    overlayWindow.hide()
  } else {
    overlayWindow.webContents.send('overlay:config', cfg)
  }
  updateTray()
}

function applyOverlayInteraction(): void {
  if (!overlayWindow) return
  const s = getSettings()
  if (overlayPassThrough) overlayWindow.setIgnoreMouseEvents(true, { forward: true })
  else overlayWindow.setIgnoreMouseEvents(false)
  try {
    overlayWindow.setOpacity(clamp(s.overlay.opacity, OVERLAY_MIN_OPACITY, OVERLAY_MAX_OPACITY))
  } catch {
    /* opacity unsupported on some Linux WMs */
  }
  overlayWindow.webContents.send('overlay:config', overlayConfig())
}

function showMainWindow(): void {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function updateTray(): void {
  if (!tray) return
  const s = getSettings()
  const state = live.getState()
  let status = 'No account tracked'
  if (live.isDemo()) status = 'Demo overlay running'
  else if (state.phase === 'paused') status = 'Tracking paused'
  else if (state.phase === 'inMatch' && state.match) {
    const lead = state.match.lead
    const sign = lead >= 0 ? '+' : '−'
    status = `● In match: ${state.match.myHeroName} · ${state.match.modeLabel} · ${sign}${Math.abs(Math.round(lead / 100) / 10)}k souls`
  } else if (state.tracked) status = `Standby — waiting for ${state.tracked.name ?? 'your'} match`
  tray.setToolTip(`Deadlock Atlas — ${status}`)
  const template: Electron.MenuItemConstructorOptions[] = [
    { label: status, enabled: false },
    { type: 'separator' },
    { label: 'Open Deadlock Atlas', click: () => showMainWindow() },
    { label: 'Toggle overlay', accelerator: undefined, click: () => onToggleHotkey() },
    {
      label: s.paused ? 'Resume live tracking' : 'Pause live tracking',
      click: () => {
        const next = updateSettings({ paused: !getSettings().paused })
        broadcastSettings(next)
        void live.refreshNow('tray-toggle-pause')
      }
    },
    { type: 'separator' },
    {
      label: 'Launch at login',
      type: 'checkbox',
      checked: s.launchAtLogin,
      click: (item) => {
        const next = updateSettings({ launchAtLogin: item.checked })
        applyLoginItem(next)
        broadcastSettings(next)
        updateTray()
      }
    },
    { type: 'separator' },
    {
      label: 'Quit Deadlock Atlas',
      click: () => {
        quitting = true
        app.quit()
      }
    }
  ]
  tray.setContextMenu(Menu.buildFromTemplate(template))
}

function applyLoginItem(s: Settings): void {
  if (!app.isPackaged) return
  try {
    app.setLoginItemSettings({ openAtLogin: s.launchAtLogin, path: process.execPath, args: [] })
  } catch (err) {
    console.warn('[login-item] failed:', err)
  }
}

function createTray(): void {
  const iconPath = resourcesIconPath()
  let img = nativeImage.createFromPath(iconPath)
  if (img.isEmpty()) {
    img = nativeImage.createEmpty()
  } else {
    img = img.resize({ width: 16, height: 16 })
  }
  tray = new Tray(img)
  tray.on('click', () => showMainWindow())
  tray.on('double-click', () => showMainWindow())
  updateTray()
}

function broadcastSettings(settings: Settings = getSettings()): void {
  sendToAll('settings:changed', settings)
}

/** Apply the side effects of a settings change in the main process. */
function applySettingsChange(prev: Settings, next: Settings): void {
  if (next.launchAtLogin !== prev.launchAtLogin) applyLoginItem(next)
  if (next.hotkeys.toggle !== prev.hotkeys.toggle) {
    registerHotkeys()
  }
  if (next.scoreboard.enabled !== prev.scoreboard.enabled) {
    scoreboard?.syncWatcher()
  }
  // A manual pick change drops the scoreboard "?" markers.
  if (next.overlay.panel.selectedHeroes.join('|') !== prev.overlay.panel.selectedHeroes.join('|')) {
    scoreboard?.clearMarkers()
  }
  const sidebarChanged = next.overlay.collapsed !== prev.overlay.collapsed
  if (next.paused !== prev.paused || next.pollIntervalMs !== prev.pollIntervalMs || next.accountId !== prev.accountId) {
    void live.refreshNow('settings')
  }
  if (Math.abs(next.appZoom - prev.appZoom) > 0.0001 && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.setZoomFactor(next.appZoom)
  }
  if (hiddenForMatch && !next.hideMainInMatch) {
    hiddenForMatch = false
    showMainWindow()
  }
  broadcastSettings(next)
  applyOverlayGeometry(sidebarChanged)
  applyOverlayInteraction()
  syncOverlay()
}

/** Toggle between the full overlay sidebar and the narrow enemy-icon rail. */
function onSidebarHotkey(): void {
  const prev = getSettings()
  const next = updateSettings({ overlay: { collapsed: !prev.overlay.collapsed } })
  applySettingsChange(prev, next)
}

// ------------------------------------------------------------------ hotkeys

function onToggleHotkey(): void {
  if (live.isDemo()) {
    void stopDemoOverlay()
    return
  }
  const state = live.getState()
  if (state.phase === 'inMatch' || state.phase === 'searching') {
    if (!getSettings().overlay.autoShow) {
      forceShown = !forceShown
    } else {
      hiddenByUser = !hiddenByUser
      forceShown = false
    }
  } else if (forceShown) {
    forceShown = false
  } else {
    forceShown = true
    hiddenByUser = false
  }
  syncOverlay()
}

// ------------------------------------------------------------------ demo mode

/** Start the demo match and show the sample roster from the design (Calico, Mina, Yamato). */
async function startDemoOverlay(): Promise<void> {
  forceShown = false
  hiddenByUser = false
  if (demoPrevHeroes === null) demoPrevHeroes = getSettings().overlay.panel.selectedHeroes
  const next = updateSettings({
    overlay: { panel: { selectedHeroes: normalizeEnemySelection(DEMO_HEROES) } }
  })
  broadcastSettings(next)
  await live.startDemo()
  applyOverlayGeometry()
  if (overlayWindow && !overlayWindow.isVisible()) overlayWindow.showInactive()
  applyOverlayInteraction()
}

async function stopDemoOverlay(): Promise<void> {
  await live.stopDemo()
  restoreDemoHeroes()
}

function restoreDemoHeroes(): void {
  if (demoPrevHeroes === null) return
  const prev = demoPrevHeroes
  demoPrevHeroes = null
  const next = updateSettings({ overlay: { panel: { selectedHeroes: prev } } })
  broadcastSettings(next)
}

function registerHotkeys(): string[] {
  globalShortcut.unregisterAll()
  errorsCache = []
  const s = getSettings()
  const bind = (accel: string, cb: () => void) => {
    if (!accel) return
    try {
      const ok = globalShortcut.register(accel, cb)
      if (!ok) errorsCache.push(accel)
    } catch {
      errorsCache.push(accel)
    }
  }
  bind(s.hotkeys.toggle, onToggleHotkey)
  bind(s.hotkeys.sidebar, onSidebarHotkey)
  hotkeyErrors = [...errorsCache]
  return hotkeyErrors
}

let errorsCache: string[] = []

let previousLivePhase: LiveState['phase'] = 'standby'

function onLiveState(state: LiveState): void {
  const prevPhase = previousLivePhase
  if (state.phase !== previousLivePhase) {
    if (state.phase === 'searching' || state.phase === 'inMatch') {
      hiddenByUser = false
      forceShown = false
    } else {
      hiddenByUser = false
      if (state.phase === 'paused') forceShown = false
    }
    previousLivePhase = state.phase
  }
  const s = getSettings()
  if (state.phase === 'inMatch' && prevPhase !== 'inMatch') {
    if (s.hideMainInMatch && !state.demo && mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
      hiddenForMatch = true
      mainWindow.hide()
    }
    if (s.notifications && !state.demo && state.match) {
      notify('Match started', `${state.match.myHeroName} - ${state.match.modeLabel}. The counter overlay is ready.`)
    }
  } else if (state.phase !== 'inMatch' && prevPhase === 'inMatch') {
    if (hiddenForMatch) {
      hiddenForMatch = false
      showMainWindow()
    }
    if (s.notifications && !state.demo) {
      notify('Match ended', 'Deadlock Atlas is back on standby.')
    }
  }
  // The demo may end from its own timer or from the toggle; restore picks here.
  if (!state.demo) restoreDemoHeroes()
  // New match or match end: clear the scoreboard result and the auto-filled picks.
  scoreboard?.noteMatch(state.phase === 'inMatch' ? (state.match?.matchId ?? null) : null, state.phase)
  sendToAll('live:state', state)
  syncOverlay()
}

// ---------------------------------------------------------------------- IPC

function ok<T>(data: T): ApiResult<T> {
  return { ok: true, data }
}

function fail(err: unknown): ApiResult<never> {
  const raw = err instanceof Error ? err.message : String(err)
  const cleaned = raw
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^Error:\s*/i, '')
  return { ok: false, error: cleaned || 'Something went wrong' }
}

async function safeData<T>(fn: () => Promise<T>): Promise<ApiResult<T>> {
  try {
    return ok(await fn())
  } catch (err) {
    return fail(err)
  }
}

function registerIpc(): void {
  ipcMain.handle('app:bootstrap', (): Bootstrap => {
    return {
      settings: getSettings(),
      live: live.getState(),
      version: app.getVersion(),
      platform: process.platform,
      packaged: app.isPackaged,
      hotkeyErrors
    }
  })

  ipcMain.handle('settings:update', (_e, patch: SettingsPatch) => {
    const prev = getSettings()
    const next = updateSettings(patch ?? {})
    applySettingsChange(prev, next)
    return { settings: next, hotkeyErrors }
  })

  ipcMain.handle('settings:reset', () => {
    const prev = getSettings()
    const next = resetSettings()
    applySettingsChange(prev, next)
    return { settings: next, hotkeyErrors }
  })

  // ---- settings support (connection, performance, data, about) ----------

  ipcMain.handle('connection:status', () => connectionStatus())
  ipcMain.handle('connection:revealLog', () => {
    recheckConsoleLog()
    const p = findConsoleLog(Date.now())
    if (p) shell.showItemInFolder(p)
    return { ok: Boolean(p), path: p }
  })
  ipcMain.handle('perf:memory', () => memoryInfo())
  ipcMain.handle('data:cacheInfo', (): CacheInfo => cacheInfo())
  ipcMain.handle('data:clearCache', () => clearApiCache())
  ipcMain.handle('app:checkUpdates', () => checkUpdates())
  ipcMain.handle('app:exportLogs', (_e, payload?: { path?: string }) => exportDiagnostics(payload?.path))
  ipcMain.handle('notifications:test', () => {
    const shown = notify('Deadlock Atlas test', 'Notifications work. Atlas will tell you when a match starts.')
    return { ok: shown }
  })

  ipcMain.handle('account:set', async (_e, payload: { accountId: number }) => {
    const accountId = Number(payload?.accountId)
    if (!Number.isInteger(accountId) || accountId <= 0) return { ok: false, error: 'Invalid account id' }
    const profile = await primeProfile(accountId)
    const next = updateSettings({
      accountId,
      accountName: profile?.name ?? `Player ${accountId}`,
      accountAvatar: profile?.avatar ?? ''
    })
    broadcastSettings(next)
    void live.refreshNow('account-set')
    updateTray()
    return { ok: true, settings: next }
  })

  ipcMain.handle('account:clear', () => {
    const next = updateSettings({ accountId: null, accountName: null, accountAvatar: null })
    broadcastSettings(next)
    forceShown = false
    void live.refreshNow('account-clear')
    return { ok: true, settings: next }
  })

  ipcMain.handle('live:get', () => live.getState())
  ipcMain.handle('live:refresh', async () => await live.refreshNow('manual'))

  ipcMain.handle('overlay:toggle', () => {
    onToggleHotkey()
    return overlayConfig()
  })
  ipcMain.handle('overlay:test', async () => {
    await startDemoOverlay()
    return { ok: true }
  })
  ipcMain.handle('overlay:stopDemo', async () => {
    await stopDemoOverlay()
    return { ok: true }
  })
  ipcMain.handle('overlay:resetPosition', () => {
    if (!overlayWindow) return { ok: true }
    updateSettings({ overlay: { position: null } })
    const centered = overlayBounds()
    overlayWindow.setBounds(centered)
    broadcastSettings()
    return { ok: true }
  })
  ipcMain.handle('overlay:setContentHeight', (_e, height: number) => {
    const natural = clamp(Math.round(Number(height) || 0), 120, 1600)
    if (Math.abs(natural - overlayNaturalHeight) < 0.5) return { ok: true }
    overlayNaturalHeight = natural
    applyOverlayGeometry()
    return { ok: true }
  })
  ipcMain.handle('overlay:getConfig', () => overlayConfig())

  // ---- editable counter sheet ---------------------------------------------

  // ---- scoreboard enemy detection -----------------------------------------

  ipcMain.handle('scoreboard:get', () => (scoreboard ? scoreboard.getState() : null))
  ipcMain.handle('scoreboard:manual', () => {
    scoreboard?.clearMarkers()
    return { ok: true }
  })
  ipcMain.handle('scoreboard:openDebug', async () => {
    const dir = ensureDebugRoot()
    const error = await shell.openPath(dir)
    return { ok: !error, path: dir, error: error || null }
  })

  ipcMain.handle('counters:getData', () => ok(getCounterData()))
  ipcMain.handle('counters:reveal', () => {
    if (counterDataPath()) shell.showItemInFolder(counterDataPath())
    return { ok: true }
  })

  ipcMain.handle('window:minimize', (e) => {
    BrowserWindow.fromWebContents(e.sender)?.minimize()
  })
  ipcMain.handle('window:isMaximized', (e) => {
    return BrowserWindow.fromWebContents(e.sender)?.isMaximized() ?? false
  })
  ipcMain.handle('window:maximizeToggle', (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    if (!win) return false
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
    return win.isMaximized()
  })
  ipcMain.handle('window:close', (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    if (!win) return
    if (win === mainWindow) win.close()
    else win.hide()
  })
  ipcMain.handle('window:hideOverlay', () => {
    hiddenByUser = true
    forceShown = false
    if (live.isDemo()) void stopDemoOverlay()
    syncOverlay()
  })
  ipcMain.handle('shell:openExternal', (_e, url: string) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) void shell.openExternal(url)
  })
  ipcMain.handle('shell:openSteamProfile', (_e, accountId: number) => {
    if (Number.isInteger(accountId) && accountId > 0) {
      const steam64 = (BigInt(accountId) + 76561197960265728n).toString()
      void shell.openExternal(`https://steamcommunity.com/profiles/${steam64}`)
    }
  })

  // ---- data endpoints -----------------------------------------------------

  ipcMain.handle('data:heroes', () => safeData(() => getHeroes()))
  ipcMain.handle('data:home', (_e, mode: 'ranked' | 'unranked' | 'brawl') =>
    safeData(async () => {
      const payload = await getHeroStats(mode, mode === 'brawl' ? 20 : 300)
      const top = payload.list.slice(0, 6)
      const mostPicked = [...payload.list].sort((a, b) => b.pickRate - a.pickRate).slice(0, 8)
      return { mode, top, mostPicked, totalMatches: payload.totalMatches, updatedAt: payload.updatedAt }
    })
  )
  ipcMain.handle('data:heroStats', (_e, mode: 'ranked' | 'unranked' | 'brawl') =>
    safeData(() => getHeroStats(mode, mode === 'brawl' ? 20 : 50))
  )
  ipcMain.handle('data:heroTrends', (_e, mode: 'ranked' | 'unranked' | 'brawl') =>
    safeData(() => getHeroTrends(mode))
  )
  ipcMain.handle('data:latestPatch', () => safeData(() => getLatestPatch()))
  ipcMain.handle('data:patchImpact', (_e, mode: 'ranked' | 'unranked' | 'brawl') =>
    safeData(() => getPatchImpact(mode))
  )
  ipcMain.handle('data:heroDetail', (_e, payload: { heroId: number; mode: 'ranked' | 'unranked' | 'brawl' }) =>
    safeData(() => getHeroDetail(payload.heroId, payload.mode))
  )
  ipcMain.handle('data:heroGame', (_e, heroId: number) => safeData(() => getHeroGame(heroId)))
  ipcMain.handle('data:itemStats', (_e, mode: 'ranked' | 'unranked' | 'brawl') =>
    safeData(() => getItemStats(mode))
  )
  ipcMain.handle(
    'data:itemDetail',
    (_e, payload: { itemId: number; mode: 'ranked' | 'unranked' | 'brawl' }) =>
      safeData(() => getItemDetail(payload.itemId, payload.mode))
  )
  ipcMain.handle('data:searchPlayers', (_e, q: string) => safeData(() => searchPlayers(q)))
  ipcMain.handle('data:resolvePlayer', (_e, q: string) => safeData(() => resolvePlayer(q)))
  ipcMain.handle('data:playerProfile', (_e, accountId: number) => safeData(() => getPlayerProfile(accountId)))
  ipcMain.handle('data:playerPerformance', (_e, p: { accountId: number; mode: 'ranked' | 'unranked' | 'brawl' }) =>
    safeData(() => getPlayerPerformance(p.accountId, p.mode))
  )
  ipcMain.handle('data:playerLaning', (_e, p: { accountId: number; mode: 'ranked' | 'unranked' | 'brawl' }) =>
    safeData(() => getPlayerLaning(p.accountId, p.mode))
  )
  ipcMain.handle('data:playerHeroInsights', (_e, p: { accountId: number; heroId: number; mode: 'ranked' | 'unranked' | 'brawl' }) =>
    safeData(() => getPlayerHeroInsights(p.accountId, p.heroId, p.mode))
  )
  ipcMain.handle('data:playerSocial', (_e, p: { accountId: number; mode: 'ranked' | 'unranked' | 'brawl' }) =>
    safeData(() => getPlayerSocial(p.accountId, p.mode))
  )
  ipcMain.handle('data:matchDetail', (_e, matchId: number) => safeData(() => getMatchDetail(matchId)))
  ipcMain.handle('data:steamProfiles', (_e, accountIds: number[]) =>
    safeData(async () => {
      const map = await getSteamProfiles(accountIds)
      return [...map.values()].map((p) => ({
        accountId: p.account_id,
        name: p.personaname ?? `Player ${p.account_id}`,
        avatar: p.avatarfull || p.avatarmedium || p.avatar || ''
      }))
    })
  )
}

// ------------------------------------------------------------------- startup

if (gotLock) {
  app.whenReady().then(() => {
    app.setAppUserModelId(app.isPackaged ? 'com.deadlockatlas.desktop' : 'com.deadlockatlas.desktop.dev')
    initStore()
    initApiCache()
    initCounterData((data) => sendToAll('counters:changed', data))

    live = new LiveService(getSettings)
    live.on('state', onLiveState)

    scoreboard = new ScoreboardService({
      getSettings,
      onState: (state) => sendToAll('scoreboard:state', state),
      onHeroes: (names) => {
        const next = updateSettings({ overlay: { panel: { selectedHeroes: names } } })
        broadcastSettings(next)
      }
    })

    registerIpc()
    hideOnFirstShow = getSettings().startMinimized
    createMainWindow()
    createOverlayWindow()
    createTray()
    registerHotkeys()
    applyLoginItem(getSettings())
    applyOverlayInteraction()
    scoreboard.start()
    live.start()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow()
        createOverlayWindow()
      } else {
        showMainWindow()
      }
    })
  })
}

app.on('before-quit', () => {
  quitting = true
  if (demoPrevHeroes !== null) {
    updateSettings({ overlay: { panel: { selectedHeroes: demoPrevHeroes } } })
    demoPrevHeroes = null
  }
  stopCounterData()
  if (scoreboard) scoreboard.stop()
  if (live) live.stop()
  globalShortcut.unregisterAll()
})

app.on('window-all-closed', () => {
  // Keep running in the tray; explicit quit happens from tray / quitting flow.
  if (quitting) app.quit()
})

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
})

export type { LiveState }
