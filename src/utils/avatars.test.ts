import { describe, expect, it } from 'vitest'

import { isAvatarEntryComplete, normalizeAvatarEntries } from './avatars'

describe('avatar manifest completeness', () => {
  it('requires both a visible name and a non-empty path', () => {
    expect(isAvatarEntryComplete({}, 'S1')).toBe(false)
    expect(isAvatarEntryComplete({ S1: { name: '只有名称', path: '' } }, 'S1')).toBe(false)
    expect(isAvatarEntryComplete({ S1: { name: null, path: 'users/S1.jpg' } }, 'S1')).toBe(false)
    expect(isAvatarEntryComplete({ S1: { name: '完整条目', path: 'users/S1.jpg' } }, 'S1')).toBe(true)
  })

  it('normalizes a legacy name-only manifest without treating it as complete', () => {
    const entries = normalizeAvatarEntries({ S1: { name: '只有名称' } })
    expect(entries.S1).toEqual({ name: '只有名称', path: '' })
    expect(isAvatarEntryComplete(entries, 'S1')).toBe(false)
  })
})
