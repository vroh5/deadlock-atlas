export interface FavoritePlayer {
  accountId: number
  name: string
  avatar: string
}

const KEY = 'atlas.favoritePlayers'
const MAX = 12

export function readFavoritePlayers(): FavoritePlayer[] {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return []
    const list: unknown = JSON.parse(raw)
    if (!Array.isArray(list)) return []
    return list
      .filter(
        (item): item is FavoritePlayer =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as FavoritePlayer).accountId === 'number' &&
          typeof (item as FavoritePlayer).name === 'string'
      )
      .map((item) => ({
        accountId: item.accountId,
        name: item.name,
        avatar: typeof item.avatar === 'string' ? item.avatar : ''
      }))
      .slice(0, MAX)
  } catch {
    return []
  }
}

/** Add or remove a player from favorites. Returns the new list. */
export function toggleFavoritePlayer(player: FavoritePlayer): FavoritePlayer[] {
  const current = readFavoritePlayers()
  const exists = current.some((p) => p.accountId === player.accountId)
  const next = exists
    ? current.filter((p) => p.accountId !== player.accountId)
    : [{ accountId: player.accountId, name: player.name, avatar: player.avatar }, ...current].slice(0, MAX)
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* storage may be unavailable */
  }
  return next
}
