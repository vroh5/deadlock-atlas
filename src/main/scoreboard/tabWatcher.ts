import { uIOhook, UiohookKey } from 'uiohook-napi'

export interface TabHoldWatcherOptions {
  /** Called once per Tab press, after the key stayed down for `delayMs`. */
  onHold: () => void
  /** Time the key must stay down before `onHold` fires (the scoreboard needs a moment). */
  delayMs: number
}

/**
 * Watch the Tab key with a global keyboard hook. A hook only observes keys:
 * it does not send input to any app or game, and it does not swallow Tab, so
 * the scoreboard still opens in the game while the key is held.
 */
export function startTabHoldWatcher({ onHold, delayMs }: TabHoldWatcherOptions): () => void {
  let held = false
  let timer: NodeJS.Timeout | null = null

  const clearTimer = (): void => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
  }

  const onKeyDown = (event: { keycode: number }): void => {
    if (event.keycode !== UiohookKey.Tab) return
    if (held) return // auto-repeat while the key stays down
    held = true
    clearTimer()
    timer = setTimeout(() => {
      timer = null
      if (held) onHold()
    }, Math.max(0, delayMs))
  }

  const onKeyUp = (event: { keycode: number }): void => {
    if (event.keycode !== UiohookKey.Tab) return
    clearTimer()
    held = false
  }

  uIOhook.on('keydown', onKeyDown)
  uIOhook.on('keyup', onKeyUp)
  uIOhook.start()

  return () => {
    clearTimer()
    uIOhook.off('keydown', onKeyDown)
    uIOhook.off('keyup', onKeyUp)
    try {
      uIOhook.stop()
    } catch {
      /* the hook was already stopped */
    }
  }
}
