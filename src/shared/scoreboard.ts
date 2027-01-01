/**
 * Shared types and pure helpers for automatic enemy detection from the in-game
 * scoreboard (holding Tab). The main process captures the screen, matches the
 * crops with OpenCV and sends the result here; the overlay reads it and the
 * detected enemy names go into the same `selectedHeroes` input as manual picks.
 */

/** Wait after Tab goes down so the scoreboard is on screen before the capture. */
export const SCOREBOARD_TAB_HOLD_DELAY_MS = 200
/** A match below this score (0..1) is never used. The previous value stays, marked "?". */
export const SCOREBOARD_CONFIDENCE_DEFAULT = 0.8
export const SCOREBOARD_HERO_SLOTS = 6
export const SCOREBOARD_ITEM_SLOTS_PER_HERO = 6
/** How many runner-up scores are kept for the debug output. */
export const SCOREBOARD_TOP_CANDIDATES = 5

export interface ScoreboardSettings {
  /** Watch the Tab key and detect enemy heroes from the scoreboard. */
  enabled: boolean
  /** Save crops and match scores to the debug folder on every capture. */
  debug: boolean
}

export const DEFAULT_SCOREBOARD_SETTINGS: ScoreboardSettings = {
  enabled: true,
  debug: false
}

/** `match` = score at or above the threshold. `uncertain` = below it, shown as "?". */
export type ScoreboardSlotStatus = 'match' | 'uncertain'

export interface ScoreboardCandidate {
  name: string
  /** OpenCV correlation score, 0..1. */
  score: number
}

export interface ScoreboardItemHit {
  /** Zero-based item slot inside the enemy row. */
  slot: number
  /** Matched item name, or the previous value when the match was below the threshold. */
  name: string | null
  confidence: number
  status: ScoreboardSlotStatus
}

export interface ScoreboardHeroSlot {
  /** Zero-based enemy row. */
  slot: number
  /** Matched hero name, or the previous value when the match was below the threshold. */
  name: string | null
  confidence: number
  status: ScoreboardSlotStatus
  items: ScoreboardItemHit[]
}

export interface ScoreboardState {
  matchId: number | null
  /** Unix ms of the last capture, or null before the first capture. */
  capturedAt: number | null
  threshold: number
  /** True while the crop boxes are placeholders, not measured from a real scoreboard screenshot. */
  layoutPlaceholder: boolean
  /** False while the layout is a placeholder: the result is not written to the overlay. */
  applied: boolean
  heroes: ScoreboardHeroSlot[]
  /** Debug folder of the last capture, when debug mode is on. */
  debugDir: string | null
  error: string | null
}

/** Raw matcher output: one ranked candidate list per slot. */
export interface RawSlotMatch {
  candidates: ScoreboardCandidate[]
}

export interface RawScoreboardMatch {
  heroes: RawSlotMatch[]
  items: RawSlotMatch[][]
}

export function emptyScoreboardState(): ScoreboardState {
  return {
    matchId: null,
    capturedAt: null,
    threshold: SCOREBOARD_CONFIDENCE_DEFAULT,
    layoutPlaceholder: true,
    applied: false,
    heroes: [],
    debugDir: null,
    error: null
  }
}

/**
 * Decide one slot. At or above the threshold the match wins. Below it, the
 * previous value (if any) stays and the slot is marked uncertain ("?").
 * Nothing is guessed.
 */
export function decideSlot(
  candidates: readonly ScoreboardCandidate[],
  threshold: number,
  previousName: string | null
): { name: string | null; confidence: number; status: ScoreboardSlotStatus } {
  const ranked = [...candidates]
    .filter((c) => c && typeof c.name === 'string' && Number.isFinite(c.score))
    .sort((a, b) => b.score - a.score)
  const best = ranked[0]
  const confidence = best ? Math.max(0, Math.min(1, best.score)) : 0
  if (best && best.score >= threshold) {
    return { name: best.name, confidence, status: 'match' }
  }
  return { name: previousName ?? null, confidence, status: 'uncertain' }
}

/** Merge raw matcher output into the overlay slots, keeping previous values on low scores. */
export function mergeScoreboardMatch(
  previous: ScoreboardState | null,
  raw: RawScoreboardMatch,
  threshold: number
): ScoreboardHeroSlot[] {
  const prevHeroes = previous?.heroes ?? []
  const slots: ScoreboardHeroSlot[] = []
  for (let i = 0; i < raw.heroes.length; i++) {
    const prevHero = prevHeroes[i]
    const hero = decideSlot(raw.heroes[i]?.candidates ?? [], threshold, prevHero?.name ?? null)
    const prevItems = prevHero?.items ?? []
    const rawItems = raw.items[i] ?? []
    const items: ScoreboardItemHit[] = rawItems.map((itemMatch, itemSlot) => {
      const prevItem = prevItems.find((it) => it.slot === itemSlot)
      const item = decideSlot(itemMatch?.candidates ?? [], threshold, prevItem?.name ?? null)
      return { slot: itemSlot, ...item }
    })
    slots.push({
      slot: i,
      name: hero.name,
      confidence: hero.confidence,
      status: hero.status,
      items
    })
  }
  return slots
}

/** Enemy names to write into `selectedHeroes`: matched and kept values, in slot order. */
export function heroNamesFromSlots(slots: readonly ScoreboardHeroSlot[]): string[] {
  const out: string[] = []
  for (const slot of slots) {
    if (slot.name && !out.includes(slot.name)) out.push(slot.name)
  }
  return out
}
