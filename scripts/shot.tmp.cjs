/* Temporary visual-check harness for the field-atlas pages. Deleted after use. */
const { app, BrowserWindow, ipcMain } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const os = require('node:os')

app.disableHardwareAcceleration()
app.on('window-all-closed', () => {})
try {
  require('node:fs').rmSync(path.join(os.tmpdir(), 'atlas-shot-profile'), { recursive: true, force: true })
  app.setPath('userData', path.join(os.tmpdir(), 'atlas-shot-profile'))
} catch { /* ignore */ }

const ROOT = path.join(__dirname, '..')
const OUT = process.env.SHOT_OUT || path.join(os.tmpdir(), 'atlas-shots')
fs.mkdirSync(OUT, { recursive: true })

const shots = JSON.parse(process.env.SHOT_LIST || '[]')
let theme = 'dark'

const SETTINGS = {
  accountId: 1850778099,
  accountName: 'vroh831',
  accountAvatar: null,
  hasOnboarded: true,
  theme: 'dark',
  overlay: { enabled: true, opacity: 1, locked: true, bounds: null },
  hotkeys: { toggle: 'CommandOrControl+Shift+O', lock: 'CommandOrControl+Shift+L' },
  launchAtLogin: false,
  minimizeToTray: true,
  pollIntervalMs: 30000,
  paused: false
}

const LIVE = {
  phase: 'standby',
  match: null,
  tracked: null,
  fetchedAt: null,
  polledAt: 0,
  error: null,
  demo: false,
  lastEndedAt: null,
  gameLog: 'missing'
}

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

app.whenReady().then(async () => {
  const { createJiti } = require('jiti')
  const jiti = createJiti(path.join(ROOT, 'scripts', 'shot.tmp.cjs'), {
    alias: { '@shared': path.join(ROOT, 'src', 'shared') },
    interopDefault: true
  })
  const api = await jiti.import(path.join(ROOT, 'src', 'main', 'api.ts'))
  try {
    api.initApiCache()
  } catch (e) {
    console.error('cache off:', String(e))
  }
  const atlas = await jiti.import(path.join(ROOT, 'src', 'main', 'atlas.ts'))

  ipcMain.handle('app:bootstrap', () => ({
    settings: { ...SETTINGS, theme },
    live: LIVE,
    version: '1.0.0',
    platform: process.platform,
    hotkeyErrors: []
  }))
  ipcMain.handle('overlay:getConfig', () => ({ locked: true, opacity: 1, enabled: true, demo: false, forceShown: false, bounds: null }))
  ipcMain.handle('settings:update', () => ({ settings: { ...SETTINGS, theme }, hotkeyErrors: [] }))
  ipcMain.handle('live:get', () => LIVE)
  ipcMain.handle('live:refresh', () => LIVE)
  ipcMain.handle('window:isMaximized', () => false)
  ipcMain.handle('shell:openExternal', () => undefined)
  ipcMain.handle('overlay:setLocked', () => ({ locked: true, opacity: 1, enabled: true, demo: false, forceShown: false, bounds: null }))

  const safe = async (fn) => {
    try {
      return { ok: true, data: await fn() }
    } catch (e) {
      console.error('DATA ERR:', e && e.message ? e.message : e)
      return { ok: false, error: e && e.message ? e.message : String(e) }
    }
  }
  ipcMain.handle('data:heroes', () => safe(() => atlas.getHeroes()))
  ipcMain.handle('data:home', (_e, mode) =>
    safe(async () => {
      const payload = await atlas.getHeroStats(mode, mode === 'brawl' ? 20 : 300)
      return {
        mode,
        top: payload.list.slice(0, 6),
        mostPicked: [...payload.list].sort((a, b) => b.pickRate - a.pickRate).slice(0, 8),
        totalMatches: payload.totalMatches,
        updatedAt: payload.updatedAt
      }
    })
  )
  ipcMain.handle('data:heroStats', (_e, mode) => safe(() => atlas.getHeroStats(mode, mode === 'brawl' ? 20 : 50)))
  ipcMain.handle('data:heroDetail', (_e, payload) => safe(() => atlas.getHeroDetail(payload.heroId, payload.mode)))
  ipcMain.handle('data:itemStats', (_e, mode) => safe(() => atlas.getItemStats(mode)))
  ipcMain.handle('data:heroCounters', () => safe(() => atlas.getHeroCounters()))
  ipcMain.handle('data:patches', () => safe(() => atlas.getPatches()))
  ipcMain.handle('data:patchImpact', (_e, patch) => safe(() => atlas.getPatchImpact(patch)))
  ipcMain.handle('data:searchPlayers', (_e, q) => safe(() => atlas.searchPlayers(q)))
  ipcMain.handle('data:resolvePlayer', (_e, q) => safe(() => atlas.resolvePlayer(q)))
  ipcMain.handle('data:steamProfiles', () => safe(() => []))

  const preload = path.join(ROOT, 'out', 'preload', 'index.js')
  const indexHtml = path.join(ROOT, 'out', 'renderer', 'index.html')

  for (const shot of shots) {
    theme = shot.theme || 'dark'
    const win = new BrowserWindow({
      show: false,
      width: shot.w,
      height: shot.h,
      useContentSize: true,
      backgroundColor: theme === 'light' ? '#f4efe2' : '#0e100f',
      webPreferences: {
        preload,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
        sandbox: false
      }
    })
    const url = 'file:///' + indexHtml.replace(/\\/g, '/') + '#' + shot.route
    let loaded = false
    for (let attempt = 0; attempt < 3 && !loaded; attempt++) {
      try {
        await win.loadURL(url)
        loaded = true
      } catch (e) {
        console.error('load retry', shot.name, String(e))
        await delay(800)
      }
    }
    if (!loaded) {
      console.log(JSON.stringify({ name: shot.name, error: 'load failed' }))
      win.destroy()
      continue
    }
    // wait for async data
    const started = Date.now()
    let ready = false
    while (Date.now() - started < 45000) {
      await delay(500)
      if (Date.now() - started < 1800) continue
      try {
        const ok = await win.webContents.executeJavaScript(
          `(() => { const b = document.querySelectorAll('[aria-busy="true"]').length; const el = document.querySelector('#atlas-scroll'); const txt = (el ? el.innerText : document.body.innerText) || ''; return b === 0 && txt.length > 120 })()`
        )
        if (ok) {
          ready = true
          break
        }
      } catch {
        /* page still loading */
      }
    }
    await delay(1400)

    if (shot.full) {
      const h = await win.webContents.executeJavaScript(
        `Math.ceil(Math.max(document.documentElement.scrollHeight, (document.querySelector('#atlas-scroll')?.scrollHeight || 0)))`
      ).catch(() => shot.h)
      win.setContentSize(shot.w, Math.min(Math.max(h, shot.h), 5200))
      await delay(900)
    }

    const metrics = await win.webContents.executeJavaScript(
      `(() => { const d = document.documentElement; const s = document.querySelector('#atlas-scroll'); const w = s ? s.clientWidth : d.clientWidth; const sw = s ? s.scrollWidth : d.scrollWidth; return { docW: d.clientWidth, docSW: d.scrollWidth, scrollerW: w, scrollerSW: sw, overflow: Math.max(d.scrollWidth - d.clientWidth, sw - w), text: (s ? s.innerText : d.body.innerText).slice(0, 160).replace(/\\n/g, ' | ') } })()`
    ).catch((e) => ({ error: String(e) }))

    await win.webContents.capturePage()
    await delay(400)
    const img = await win.webContents.capturePage()
    const file = path.join(OUT, shot.name + '.png')
    fs.writeFileSync(file, img.toPNG())
    console.log(JSON.stringify({ name: shot.name, ready, file, size: img.getSize(), ...metrics }))
    win.destroy()
  }
  app.quit()
})
