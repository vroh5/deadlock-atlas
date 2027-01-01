export interface RecentPlayer {
  accountId: number
  name: string
  avatar: string
  at: number
}

const KEY = 'atlas.recentPlayers'
const MAX = 6

export function readRecentPlayers(): RecentPlayer[] {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return []
    const list: unknown = JSON.parse(raw)
    if (!Array.isArray(list)) return []
    return list
      .filter(
        (item): item is RecentPlayer =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as RecentPlayer).accountId === 'number' &&
          typeof (item as RecentPlayer).name === 'string'
      )
      .map((item) => ({
        accountId: item.accountId,
        name: item.name,
        avatar: typeof item.avatar === 'string' ? item.avatar : '',
        at: typeof item.at === 'number' ? item.at : 0
      }))
      .slice(0, MAX)
  } catch {
    return []
  }
}

export function addRecentPlayer(player: { accountId: number; name: string; avatar: string }): RecentPlayer[] {
  const next: RecentPlayer[] = [
    { ...player, at: Date.now() },
    ...readRecentPlayers().filter((p) => p.accountId !== player.accountId)
  ].slice(0, MAX)
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* storage may be unavailable */
  }
  return next
}

export function clearRecentPlayers(): void {
  try {
    window.localStorage.removeItem(KEY)
  } catch {
    /* storage may be unavailable */
  }
}
