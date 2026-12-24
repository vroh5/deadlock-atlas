import { describe, expect, it } from 'vitest'
import {
  accountIdToProfileUrl,
  accountIdToSteam64,
  isValidAccountId,
  parseSteamInput,
  STEAM64_BASE,
  steam64ToAccountId
} from '@shared/steam'

describe('steam id conversion', () => {
  it('converts account ids to SteamID64 and back', () => {
    const id = 91484677
    const steam64 = accountIdToSteam64(id)
    expect(steam64).toBe((STEAM64_BASE + BigInt(id)).toString())
    expect(steam64).toHaveLength(17)
    expect(steam64ToAccountId(steam64)).toBe(id)
  })

  it('round-trips a large but valid account id', () => {
    const id = 4294967295
    expect(steam64ToAccountId(accountIdToSteam64(id))).toBe(id)
  })

  it('rejects malformed or out-of-range SteamID64 values', () => {
    expect(steam64ToAccountId('12345')).toBeNull()
    expect(steam64ToAccountId('not-a-number')).toBeNull()
    expect(steam64ToAccountId('')).toBeNull()
    // Zero offset (base SteamID64) is not a Deadlock account.
    expect(steam64ToAccountId(STEAM64_BASE.toString())).toBeNull()
    expect(steam64ToAccountId('99999999999999999')).toBeNull()
  })

  it('builds a profile url from an account id', () => {
    const id = 91484677
    expect(accountIdToProfileUrl(id)).toBe(`https://steamcommunity.com/profiles/${accountIdToSteam64(id)}`)
  })
})

describe('parseSteamInput', () => {
  it('recognises numeric account ids', () => {
    expect(parseSteamInput('91484677')).toEqual({ kind: 'accountId', accountId: 91484677 })
    expect(parseSteamInput('  91484677  ')).toEqual({ kind: 'accountId', accountId: 91484677 })
  })

  it('recognises raw SteamID64 values', () => {
    expect(parseSteamInput(accountIdToSteam64(91484677))).toEqual({ kind: 'steam64', accountId: 91484677 })
  })

  it('parses profile URLs with or without trailing paths', () => {
    const steam64 = accountIdToSteam64(91484677)
    expect(parseSteamInput(`https://steamcommunity.com/profiles/${steam64}`)).toEqual({
      kind: 'profileUrl',
      accountId: 91484677
    })
    expect(parseSteamInput(`steamcommunity.com/profiles/${steam64}/?xml=1`)).toEqual({
      kind: 'profileUrl',
      accountId: 91484677
    })
  })

  it('parses custom /id/ vanity URLs', () => {
    expect(parseSteamInput('https://steamcommunity.com/id/HazeMain/')).toEqual({
      kind: 'vanity',
      vanity: 'HazeMain'
    })
    expect(parseSteamInput('steamcommunity.com/id/some_user-1.2')).toEqual({
      kind: 'vanity',
      vanity: 'some_user-1.2'
    })
  })

  it('falls back to a plain name for everything else', () => {
    expect(parseSteamInput('  Haze Main  ')).toEqual({ kind: 'name', name: 'Haze Main' })
    expect(parseSteamInput('')).toEqual({ kind: 'name', name: '' })
    // Zero-offset SteamID64 is not a valid account, so it is not treated as an id.
    expect(parseSteamInput(STEAM64_BASE.toString())).toEqual({ kind: 'name', name: STEAM64_BASE.toString() })
  })

  it('validates account ids', () => {
    expect(isValidAccountId(1)).toBe(true)
    expect(isValidAccountId(0)).toBe(false)
    expect(isValidAccountId(-5)).toBe(false)
    expect(isValidAccountId(1.5)).toBe(false)
    expect(isValidAccountId('42')).toBe(false)
    expect(isValidAccountId(Number.NaN)).toBe(false)
    expect(isValidAccountId(4294967296)).toBe(false)
  })
})
