import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, unwatchFile, watchFile, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  BUNDLED_COUNTER_ITEMS,
  normalizeCounterData,
  resolveCounterFileUpgrade,
  type CounterItemsData
} from '@shared/counterItems'

let filePath = ''
let current: CounterItemsData = BUNDLED_COUNTER_ITEMS
let onChange: ((data: CounterItemsData) => void) | null = null

/**
 * The counter sheet lives in the user's data folder so it can be edited
 * without a rebuild. It is seeded from the bundled copy on first run,
 * backed up and upgraded when a v1 file is found, then watched for edits.
 */
export function initCounterData(listener: (data: CounterItemsData) => void): void {
  filePath = join(app.getPath('userData'), 'counter-items.json')
  onChange = listener
  try {
    const raw = existsSync(filePath) ? readFileSync(filePath, 'utf8') : null
    const decision = resolveCounterFileUpgrade(raw, BUNDLED_COUNTER_ITEMS)
    if (decision.action === 'seed') {
      mkdirSync(dirname(filePath), { recursive: true })
      writeFileSync(filePath, `${JSON.stringify(decision.data, null, 2)}\n`, 'utf8')
      current = decision.data
    } else if (decision.action === 'upgrade') {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      const backupPath = join(dirname(filePath), `counter-items.v${decision.fromVersion}.${stamp}.backup.json`)
      writeFileSync(backupPath, decision.backupRaw, 'utf8')
      writeFileSync(filePath, `${JSON.stringify(decision.data, null, 2)}\n`, 'utf8')
      current = decision.data
    } else if (decision.action === 'load') {
      current = decision.data
    }
  } catch (err) {
    console.error('[counters] could not initialize the editable data file:', err)
  }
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
