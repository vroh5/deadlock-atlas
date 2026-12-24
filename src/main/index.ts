import { app, BrowserWindow, globalShortcut, ipcMain, Menu, nativeImage, screen, shell, Tray } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type {
  ApiResult,
  Bootstrap,
  LiveState,
  OverlayConfig,
  PatchNote,
  Settings,
  SettingsPatch
} from '@shared/types'
import { clamp } from '@shared/format'
import { getSettings, initStore, updateSettings } from './store'
import { initApiCache } from './api'
import {
  getHeroCounters,
  getHeroDetail,
  getHeroStats,
  getHeroes,
  getItemStats,
  getMatchDetail,
  getPatches,
  getPatchImpact,
  getPlayerProfile,
  getSteamProfiles,
  resolvePlayer,
  searchPlayers
} from './atlas'
import { LiveService, primeProfile } from './live'

const OVERLAY_W = 500
const OVERLAY_H = 430

let mainWindow: BrowserWindow | null = null
let overlayWindow: BrowserWindow | null = null
let tray: Tray | null = null
let live: LiveService
let quitting = false
let hotkeyErrors: string[] = []
/** Overlay was explicitly shown by the user while no match is running (standby pill). */
let forceShown = false
/** Overlay was hidden by the user while a match is running. */
let hiddenByUser = false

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

function overlayConfig(): OverlayConfig {
  const s = getSettings()
  return {
    locked: s.overlay.locked,
    opacity: s.overlay.opacity,
    enabled: s.overlay.enabled,
    demo: live ? live.isDemo() : false,
    forceShown,
    bounds: s.overlay.bounds
  }
}

function overlayBounds(): { x: number; y: number; width: number; height: number } {
  const s = getSettings()
  if (s.overlay.bounds) {
    const b = s.overlay.bounds
    const onSomeDisplay = screen.getAllDisplays().some((d) => {
      const wa = d.workArea
      return b.x + 80 > wa.x && b.x + 80 < wa.x + wa.width && b.y + 40 > wa.y && b.y + 40 < wa.y + wa.height
    })
    if (onSomeDisplay) return { x: b.x, y: b.y, width: b.width || OVERLAY_W, height: b.height || OVERLAY_H }
  }
  const wa = screen.getPrimaryDisplay().workArea
  return {
    x: Math.round(wa.x + (wa.width - OVERLAY_W) / 2),
    y: Math.round(wa.y + 72),
    width: OVERLAY_W,
    height: OVERLAY_H
  }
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
      spellcheck: false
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
    focusable: false,
    hasShadow: false,
    roundedCorners: false,
    title: 'Deadlock Atlas Overlay',
    icon: resourcesIconPath(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false
    }
  })
  overlayWindow.setAlwaysOnTop(true, 'screen-saver')
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  overlayWindow.setIgnoreMouseEvents(true, { forward: true })
  overlayWindow.on('moved', () => {
    if (!overlayWindow) return
    const [x, y] = overlayWindow.getPosition()
    const [width, height] = overlayWindow.getSize()
    updateSettings({ overlay: { bounds: { x, y, width, height } } })
  })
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
  if (state.phase === 'inMatch') return !hiddenByUser
  return forceShown
}

function syncOverlay(): void {
  if (!overlayWindow) return
  const show = shouldShowOverlay()
  const cfg = overlayConfig()
  if (show) {
    if (!overlayWindow.isVisible()) overlayWindow.showInactive()
    overlayWindow.webContents.send('overlay:config', cfg)
  } else if (overlayWindow.isVisible()) {
    overlayWindow.hide()
  }
  updateTray()
}

function applyOverlayInteraction(): void {
  if (!overlayWindow) return
  const s = getSettings()
  if (s.overlay.locked) {
    overlayWindow.setIgnoreMouseEvents(true, { forward: true })
    overlayWindow.setFocusable(false)
  } else {
    overlayWindow.setIgnoreMouseEvents(false)
    overlayWindow.setFocusable(true)
  }
  try {
    overlayWindow.setOpacity(clamp(s.overlay.opacity, 0.5, 1))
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
    void live.stopDemo()
    return
  }
  const state = live.getState()
  if (state.phase === 'inMatch') {
    if (!hiddenByUser) {
      hiddenByUser = true
      forceShown = false
    } else {
      hiddenByUser = false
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

function setOverlayLocked(locked: boolean): void {
  const s = getSettings()
  if (s.overlay.locked === locked) return
  updateSettings({ overlay: { locked } })
  if (!locked) {
    // Unlocking always brings the overlay on screen so it can be dragged.
    if (live.getState().phase !== 'inMatch' && !live.isDemo()) forceShown = true
    syncOverlay()
    if (overlayWindow) {
      overlayWindow.show()
      overlayWindow.focus()
    }
  }
  applyOverlayInteraction()
  broadcastSettings()
  updateTray()
}

function onLockHotkey(): void {
  setOverlayLocked(!getSettings().overlay.locked)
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
  bind(s.hotkeys.lock, onLockHotkey)
  hotkeyErrors = [...errorsCache]
  return hotkeyErrors
}

let errorsCache: string[] = []

function onLiveState(state: LiveState): void {
  const prevMatch = currentMatchId
  const nextMatch = state.match?.matchId ?? null
  if (nextMatch !== null && nextMatch !== prevMatch) {
    hiddenByUser = false
    forceShown = false
  }
  if (nextMatch === null && prevMatch !== null) {
    forceShown = false
    hiddenByUser = false
  }
  currentMatchId = nextMatch
  sendToAll('live:state', state)
  syncOverlay()
}

let currentMatchId: number | null = null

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
    if (
      next.hotkeys.toggle !== prev.hotkeys.toggle ||
      next.hotkeys.lock !== prev.hotkeys.lock
    ) {
      registerHotkeys()
    }
    if (next.paused !== prev.paused || next.pollIntervalMs !== prev.pollIntervalMs || next.accountId !== prev.accountId) {
      void live.refreshNow('settings')
    }
    broadcastSettings(next)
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
  ipcMain.handle('overlay:setLocked', (_e, locked: boolean) => {
    setOverlayLocked(Boolean(locked))
    return overlayConfig()
  })
  ipcMain.handle('overlay:test', async () => {
    forceShown = false
    hiddenByUser = false
    await live.startDemo()
    if (overlayWindow && !overlayWindow.isVisible()) overlayWindow.showInactive()
    applyOverlayInteraction()
    return { ok: true }
  })
  ipcMain.handle('overlay:stopDemo', async () => {
    await live.stopDemo()
    return { ok: true }
  })
  ipcMain.handle('overlay:resetPosition', () => {
    if (!overlayWindow) return { ok: true }
    updateSettings({ overlay: { bounds: null } })
    const wa = screen.getPrimaryDisplay().workArea
    overlayWindow.setBounds({
      x: Math.round(wa.x + (wa.width - OVERLAY_W) / 2),
      y: Math.round(wa.y + 72),
      width: OVERLAY_W,
      height: OVERLAY_H
    })
    return { ok: true }
  })
  ipcMain.handle('overlay:getConfig', () => overlayConfig())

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
    if (live.isDemo()) void live.stopDemo()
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
  ipcMain.handle('data:patches', () => safeData(() => getPatches()))
  ipcMain.handle('data:patchImpact', (_e, patch: PatchNote) => safeData(() => getPatchImpact(patch)))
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

app.whenReady().then(() => {
  app.setAppUserModelId('com.deadlockatlas.desktop')
  initStore()
  initApiCache()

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

app.on('before-quit', () => {
  quitting = true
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
