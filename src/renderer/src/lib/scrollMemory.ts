/**
 * Remembers one scroll position across a route change, so a list page can
 * come back to where the user left it after opening a detail page.
 */
let pending: { key: string; y: number } | null = null

export function rememberScroll(key: string, y: number): void {
  pending = { key, y }
}

export function forgetScroll(): void {
  pending = null
}

/** True when the next screen for this route must keep the current scroll position. */
export function hasPendingScroll(key: string): boolean {
  return pending !== null && pending.key === key
}

export function consumePendingScroll(key: string): number | null {
  if (pending && pending.key === key) {
    const y = pending.y
    pending = null
    return y
  }
  return null
}

export function scrollContainer(): HTMLElement | null {
  return document.getElementById('atlas-scroll')
}
