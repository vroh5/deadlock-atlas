import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, unwatchFile, watchFile, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  BUNDLED_COUNTER_ITEMS,
  normalizeCounterData,
  type CounterItemsData
} from '@shared/counterItems'

let filePath = ''
let current: CounterItemsData = BUNDLED_COUNTER_ITEMS
let onChange: ((data: CounterItemsData) => void) | null = null

/**
 * The counter sheet lives in the user's data folder so it can be edited
 * without a rebuild. It is seeded from the bundled copy on first run, then
 * watched and reloaded on every valid change.
 */
export function initCounterData(listener: (data: CounterItemsData) => void): void {
  filePath = join(app.getPath('userData'), 'counter-items.json')
  onChange = listener
  try {
    if (!existsSync(filePath)) {
      mkdirSync(dirname(filePath), { recursive: true })
      writeFileSync(filePath, `${JSON.stringify(BUNDLED_COUNTER_ITEMS, null, 2)}\n`, 'utf8')
    }
  } catch (err) {
    console.error('[counters] could not write the editable data file:', err)
  }
  reloadCounterData()
  if (filePath) {
    watchFile(filePath, { persistent: false, interval: 700 }, (curr, prev) => {
      if (curr.mtimeMs !== prev.mtimeMs || curr.size !== prev.size) reloadCounterData()
    })
  }
}

function reloadCounterData(): void {
  if (!filePath) return
  try {
    if (!existsSync(filePath)) return
    const parsed: unknown = JSON.parse(readFileSync(filePath, 'utf8'))
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      console.warn('[counters] counter-items.json must be a JSON object; keeping the last good data')
      return
    }
    const next = normalizeCounterData(parsed, BUNDLED_COUNTER_ITEMS)
    const changed = JSON.stringify(next) !== JSON.stringify(current)
    current = next
    if (changed) onChange?.(current)
  } catch (err) {
    console.warn('[counters] could not read counter-items.json; keeping the last good data:', err)
  }
}

export function getCounterData(): CounterItemsData {
  return current
}

export function counterDataPath(): string {
  return filePath
}

export function stopCounterData(): void {
  if (filePath) unwatchFile(filePath)
  onChange = null
}
