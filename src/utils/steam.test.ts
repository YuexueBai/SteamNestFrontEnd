import { describe, expect, it } from 'vitest'

import { steamId64ToFriendCode } from './steam'

describe('steamId64ToFriendCode', () => {
  it('converts a valid SteamID64 after trimming surrounding whitespace', () => {
    expect(steamId64ToFriendCode(' 76561198000000000 ')).toBe('39734272')
  })

  it('returns null for the base account, malformed ids, and missing input', () => {
    expect(steamId64ToFriendCode('76561197960265728')).toBeNull()
    expect(steamId64ToFriendCode('invalid')).toBeNull()
    expect(steamId64ToFriendCode(null)).toBeNull()
    expect(steamId64ToFriendCode(undefined)).toBeNull()
  })
})
