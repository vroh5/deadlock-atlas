export const STEAM64_BASE = 76561197960265728n

export type ParsedSteamInput =
  | { kind: 'accountId'; accountId: number }
  | { kind: 'steam64'; accountId: number }
  | { kind: 'profileUrl'; accountId: number }
  | { kind: 'vanity'; vanity: string }
  | { kind: 'name'; name: string }

/** Convert a SteamID64 string to a Deadlock account id (SteamID3). Returns null when invalid. */
export function steam64ToAccountId(input: string): number | null {
  const clean = input.trim()
  if (!/^\d{17}$/.test(clean)) return null
  const value = BigInt(clean) - STEAM64_BASE
  if (value <= 0n || value > 4294967295n) return null
  return Number(value)
}

/** Convert a Deadlock account id (SteamID3) to SteamID64. */
export function accountIdToSteam64(accountId: number): string {
  return (BigInt(Math.trunc(accountId)) + STEAM64_BASE).toString()
}

export function accountIdToProfileUrl(accountId: number): string {
  return `https://steamcommunity.com/profiles/${accountIdToSteam64(accountId)}`
}

/**
 * Interpret whatever the user pasted into the search box: SteamID64, SteamID3,
 * a Steam community profile link (profiles or vanity), or a display name.
 */
export function parseSteamInput(raw: string): ParsedSteamInput {
  const input = (raw ?? '').trim()
  if (!input) return { kind: 'name', name: '' }

  const profileMatch = input.match(/steamcommunity\.com\/profiles\/(\d{17})/i)
  if (profileMatch) {
    const accountId = steam64ToAccountId(profileMatch[1])
    if (accountId !== null) return { kind: 'profileUrl', accountId }
  }

  const vanityMatch = input.match(/steamcommunity\.com\/id\/([A-Za-z0-9_\-.]{2,64})/i)
  if (vanityMatch) return { kind: 'vanity', vanity: vanityMatch[1] }

  if (/^\d{17}$/.test(input)) {
    const accountId = steam64ToAccountId(input)
    if (accountId !== null) return { kind: 'steam64', accountId }
  }

  if (/^\d{1,10}$/.test(input)) {
    const n = Number(input)
    if (n > 0 && n <= 4294967295) return { kind: 'accountId', accountId: n }
  }

  return { kind: 'name', name: input }
}

export function isValidAccountId(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= 4294967295
}
