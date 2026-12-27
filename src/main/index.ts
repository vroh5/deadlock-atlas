import { app, BrowserWindow, globalShortcut, ipcMain, Menu, nativeImage, screen, shell, Tray } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type {
  ApiResult,
  Bootstrap,
  LiveState,
  OverlayConfig,
  Settings,
  SettingsPatch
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
  OVERLAY_SCALE_MIN
} from '@shared/types'
import { clamp } from '@shared/format'
import { DEMO_HEROES, normalizeEnemySelection } from '@shared/counterItems'
import { getSettings, initStore, updateSettings } from './store'
import { counterDataPath, getCounterData, initCounterData, stopCounterData } from './counters'
import { initApiCache } from './api'
import {
  getHeroCounters,
  getHeroDetail,
  getHeroStats,
  getHeroes,
  getItemStats,
  getMatchDetail,
  getPlayerProfile,
  getSteamProfiles,
  resolvePlayer,
  searchPlayers
} from './atlas'
import { LiveService, primeProfile } from './live'

let mainWindow: BrowserWindow | null = null
let overlayWindow: BrowserWindow | null = null
let tray: Tray | null = null
let live: LiveService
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

/** Window size for the current scale and the last reported content height. */
function overlaySize(): { width: number; height: number } {
  const scale = overlayTotalScale()
  return {
    width: Math.max(1, Math.round(OVERLAY_DESIGN_WIDTH * scale)),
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

/** Apply the current scale (page zoom) and content size to the overlay window. */
function applyOverlayGeometry(): void {
  if (!overlayWindow || overlayWindow.isDestroyed()) return
  const scale = overlayTotalScale()
  try {
    overlayWindow.webContents.setZoomFactor(scale)
  } catch {
    /* zoom is unavailable before the page loads; webPreferences sets it too */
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
  mainWindow.once('ready-to-show', () => mainWindow?.show())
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
    }
  })
  loadRenderer(overlayWindow, 'overlay')
}

function shouldShowOverlay(): boolean {
  if (live.isDemo()) return true
  const s = getSettings()
  if (!s.overlay.enabled) return false
  const state = live.getState()
  if (state.phase === 'inMatch' || state.phase === 'searching') return !hiddenByUser
  if (state.phase === 'paused') return false
  return forceShown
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
  overlayWindow.setIgnoreMouseEvents(false)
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

// ------------------------------------------------------------------ hotkeys

function onToggleHotkey(): void {
  if (live.isDemo()) {
    void stopDemoOverlay()
    return
  }
  const state = live.getState()
  if (state.phase === 'inMatch' || state.phase === 'searching') {
    hiddenByUser = !hiddenByUser
    forceShown = false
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
  hotkeyErrors = [...errorsCache]
  return hotkeyErrors
}

let errorsCache: string[] = []

let previousLivePhase: LiveState['phase'] = 'standby'

function onLiveState(state: LiveState): void {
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
  // The demo may end from its own timer or from the toggle; restore picks here.
  if (!state.demo) restoreDemoHeroes()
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
      hotkeyErrors
    }
  })

  ipcMain.handle('settings:update', (_e, patch: SettingsPatch) => {
    const prev = getSettings()
    const next = updateSettings(patch ?? {})
    if (next.launchAtLogin !== prev.launchAtLogin) applyLoginItem(next)
    if (next.hotkeys.toggle !== prev.hotkeys.toggle) {
      registerHotkeys()
    }
    if (next.paused !== prev.paused || next.pollIntervalMs !== prev.pollIntervalMs || next.accountId !== prev.accountId) {
      void live.refreshNow('settings')
    }
    if (Math.abs(next.appZoom - prev.appZoom) > 0.0001 && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.setZoomFactor(next.appZoom)
    }
    broadcastSettings(next)
    applyOverlayGeometry()
    applyOverlayInteraction()
    syncOverlay()
    return { settings: next, hotkeyErrors }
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
  ipcMain.handle('data:heroDetail', (_e, payload: { heroId: number; mode: 'ranked' | 'unranked' | 'brawl' }) =>
    safeData(() => getHeroDetail(payload.heroId, payload.mode))
  )
  ipcMain.handle('data:itemStats', (_e, mode: 'ranked' | 'unranked' | 'brawl') =>
    safeData(() => getItemStats(mode))
  )
  ipcMain.handle('data:heroCounters', () => safeData(() => getHeroCounters()))
  ipcMain.handle('data:searchPlayers', (_e, q: string) => safeData(() => searchPlayers(q)))
  ipcMain.handle('data:resolvePlayer', (_e, q: string) => safeData(() => resolvePlayer(q)))
  ipcMain.handle('data:playerProfile', (_e, accountId: number) => safeData(() => getPlayerProfile(accountId)))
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

    registerIpc()
    createMainWindow()
    createOverlayWindow()
    createTray()
    registerHotkeys()
    applyLoginItem(getSettings())
    applyOverlayInteraction()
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
