import { app } from 'electron'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  emptyScoreboardState,
  heroNamesFromSlots,
  mergeScoreboardMatch,
  SCOREBOARD_CONFIDENCE_DEFAULT,
  SCOREBOARD_TAB_HOLD_DELAY_MS,
  SCOREBOARD_TOP_CANDIDATES,
  type RawScoreboardMatch,
  type ScoreboardState
} from '@shared/scoreboard'
import type { Settings } from '@shared/types'
import { capturePrimaryScreen, rawToPng } from './capture'
import { cropBox, detectScoreboard } from './detect'
import { iconDebugDir, loadScoreboardIconLibrary } from './icons'
import type { RawImage } from './image'
import { SCOREBOARD_LAYOUT, type ScoreboardLayout } from './layout'
import { disposeIcons, loadOpenCv, prepareIcon, type Cv, type PreparedIcon } from './matcher'
import { startTabHoldWatcher } from './tabWatcher'

export interface ScoreboardServiceDeps {
  getSettings: () => Settings
  /** Push the new state to the overlay (and main window). */
  onState: (state: ScoreboardState) => void
  /** Write detected enemy hero names into `selectedHeroes` (the shared counter input). */
  onHeroes: (names: string[]) => void
}

/**
 * Automatic enemy detection from the in-game scoreboard.
 *
 * Flow: Tab held 200 ms → screen capture → crop 6 enemy portraits and their
 * items → OpenCV template match against deadlock-api.com icons → high scores
 * fill the enemy heroes (the same input as manual picks), low scores keep the
 * previous value and show "?".
 */
export class ScoreboardService {
  private state: ScoreboardState = emptyScoreboardState()
  private stopWatcher: (() => void) | null = null
  private stopped = false
  private capturing = false
  private pending = false
  private cv: Cv | null = null
  private icons: { heroes: PreparedIcon[]; items: PreparedIcon[] } | null = null
  private iconsLoading: Promise<void> | null = null
  private matchId: number | null = null
  private threshold = SCOREBOARD_CONFIDENCE_DEFAULT
  private layout: ScoreboardLayout = SCOREBOARD_LAYOUT

  constructor(private readonly deps: ScoreboardServiceDeps) {}

  getState(): ScoreboardState {
    return structuredClone(this.state)
  }

  /** Start (or re-sync) the Tab watcher according to the current settings. */
  start(): void {
    this.stopped = false
    this.syncWatcher()
  }

  stop(): void {
    this.stopped = true
    this.detachWatcher()
    if (this.icons) {
      disposeIcons(this.icons.heroes)
      disposeIcons(this.icons.items)
      this.icons = null
    }
  }

  private detachWatcher(): void {
    if (this.stopWatcher) {
      try {
        this.stopWatcher()
      } catch {
        /* already stopped */
      }
      this.stopWatcher = null
    }
  }

  syncWatcher(): void {
    const on = !this.stopped && this.deps.getSettings().scoreboard.enabled
    if (on && !this.stopWatcher) {
      try {
        this.stopWatcher = startTabHoldWatcher({
          onHold: () => void this.onTabHeld(),
          delayMs: SCOREBOARD_TAB_HOLD_DELAY_MS
        })
      } catch (err) {
        this.setError(`Tab key watcher could not start: ${errorText(err)}`)
      }
    } else if (!on && this.stopWatcher) {
      this.detachWatcher()
    }
  }

  private setError(message: string): void {
    this.state = { ...this.state, error: message }
    this.deps.onState(this.getState())
  }

  /** Called once per Tab press after the scoreboard had time to appear. */
  async onTabHeld(): Promise<void> {
    if (this.stopped || !this.deps.getSettings().scoreboard.enabled) return
    if (this.capturing) {
      this.pending = true
      return
    }
    this.capturing = true
    try {
      const capture = await capturePrimaryScreen()
      await this.processImage(capture.raw, capture.png)
    } catch (err) {
      this.setError(`Screen capture failed: ${errorText(err)}`)
    } finally {
      this.capturing = false
      if (this.pending && !this.stopped) {
        this.pending = false
        void this.onTabHeld()
      }
    }
  }

  /**
   * Run detection on one captured frame. Split from the capture so a still
   * image (for example a scoreboard screenshot) can be fed in directly.
   */
  async processImage(raw: RawImage, png?: Buffer, layout: ScoreboardLayout = this.layout): Promise<ScoreboardState> {
    const debugOn = this.deps.getSettings().scoreboard.debug
    const debugDir = debugOn ? this.newDebugDir() : null
    try {
      if (!this.cv) this.cv = await loadOpenCv()
      await this.ensureIcons()
      if (!this.icons) throw new Error('Icon library is empty; check the deadlock-api.com connection')
      const rawMatch = detectScoreboard(this.cv, raw, layout, this.icons.heroes, this.icons.items)
      const heroes = mergeScoreboardMatch(this.state, rawMatch, this.threshold)
      const layoutPlaceholder = !layout.ready
      const next: ScoreboardState = {
        matchId: this.matchId,
        capturedAt: Date.now(),
        threshold: this.threshold,
        layoutPlaceholder,
        applied: !layoutPlaceholder,
        heroes,
        debugDir,
        error: null
      }
      if (debugDir) {
        try {
          this.writeDebug(debugDir, raw, png, layout, rawMatch, next)
        } catch {
          /* debug output must not break detection */
        }
      }
      this.state = next
      this.deps.onState(this.getState())
      if (next.applied) this.deps.onHeroes(heroNamesFromSlots(heroes))
      return this.getState()
    } catch (err) {
      const message = `Detection failed: ${errorText(err)}`
      this.state = { ...this.state, capturedAt: Date.now(), debugDir, error: message }
      this.deps.onState(this.getState())
      return this.getState()
    }
  }

  private async ensureIcons(): Promise<void> {
    if (this.icons) return
    if (!this.iconsLoading) {
      this.iconsLoading = (async () => {
        const cv = await loadOpenCv()
        const library = await loadScoreboardIconLibrary()
        this.icons = {
          heroes: library.heroes.map((icon) => prepareIcon(cv, icon.name, icon.raw)),
          items: library.items.map((icon) => prepareIcon(cv, icon.name, icon.raw))
        }
      })().finally(() => {
        this.iconsLoading = null
      })
    }
    await this.iconsLoading
  }

  /** Root folder for debug captures. */
  debugRoot(): string {
    return iconDebugDir()
  }

  private newDebugDir(): string {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const dir = join(iconDebugDir(), stamp)
    mkdirSync(dir, { recursive: true })
    return dir
  }

  private writeDebug(
    dir: string,
    raw: RawImage,
    png: Buffer | undefined,
    layout: ScoreboardLayout,
    rawMatch: RawScoreboardMatch,
    state: ScoreboardState
  ): void {
    const screenshot = png ?? rawToPng(raw)
    writeFileSync(join(dir, 'screenshot.png'), screenshot)
    layout.heroSlots.forEach((box, i) => {
      const crop = cropBox(raw, box)
      if (crop) writeFileSync(join(dir, `hero-${i + 1}.png`), rawToPng(crop))
    })
    layout.itemSlots.forEach((row, i) => {
      row.forEach((box, j) => {
        const crop = cropBox(raw, box)
        if (crop) writeFileSync(join(dir, `item-${i + 1}-${j + 1}.png`), rawToPng(crop))
      })
    })
    const report = {
      capturedAt: new Date(state.capturedAt ?? Date.now()).toISOString(),
      imageSize: { width: raw.width, height: raw.height },
      threshold: state.threshold,
      layout: { ready: layout.ready, label: layout.label },
      applied: state.applied,
      topCandidates: SCOREBOARD_TOP_CANDIDATES,
      heroes: rawMatch.heroes.map((match, slot) => ({
        slot: slot + 1,
        candidates: match.candidates,
        chosen: state.heroes[slot]?.name ?? null,
        confidence: state.heroes[slot]?.confidence ?? 0,
        status: state.heroes[slot]?.status ?? 'uncertain',
        items: (rawMatch.items[slot] ?? []).map((itemMatch, itemSlot) => ({
          slot: itemSlot + 1,
          candidates: itemMatch.candidates,
          chosen: state.heroes[slot]?.items.find((it) => it.slot === itemSlot)?.name ?? null,
          status: state.heroes[slot]?.items.find((it) => it.slot === itemSlot)?.status ?? 'uncertain'
        }))
      }))
    }
    writeFileSync(join(dir, 'scores.json'), JSON.stringify(report, null, 2), 'utf8')
  }

  private clearState(): void {
    const layoutPlaceholder = !this.layout.ready
    this.state = {
      ...emptyScoreboardState(),
      matchId: this.matchId,
      threshold: this.threshold,
      layoutPlaceholder,
      applied: false
    }
  }

  /** Clear the result and, when the overlay was auto-filled, the enemy picks too. */
  reset(): void {
    const clearHeroes = this.state.applied && this.state.heroes.some((slot) => slot.name)
    this.clearState()
    this.deps.onState(this.getState())
    if (clearHeroes) this.deps.onHeroes([])
  }

  /** The user edited the enemy picks (or the demo changed them): drop the "?" markers. */
  clearMarkers(): void {
    if (this.state.heroes.length === 0 && this.state.capturedAt === null && !this.state.error) return
    this.clearState()
    this.deps.onState(this.getState())
  }

  /** Reset on a new match. `matchId` is null outside a match. */
  noteMatch(matchId: number | null, phase: string): void {
    if (phase !== 'inMatch' || matchId === null) {
      if (this.matchId !== null || this.state.heroes.length > 0 || this.state.capturedAt !== null) {
        this.matchId = null
        this.reset()
      }
      return
    }
    if (matchId !== this.matchId) {
      this.matchId = matchId
      if (this.state.heroes.length > 0 || this.state.capturedAt !== null || this.state.error) {
        this.reset()
      }
      // A match that starts after the last capture also drops old auto-filled heroes.
      else if (this.state.applied) {
        this.deps.onHeroes([])
      }
    }
  }
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/** Debug folder exists check for the "open debug folder" action. */
export function ensureDebugRoot(): string {
  const dir = join(app.getPath('userData'), 'scoreboard-debug')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return dir
}
