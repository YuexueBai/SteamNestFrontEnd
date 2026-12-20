import { describe, expect, it } from 'vitest'

import { isAvatarEntryComplete, normalizeAvatarEntries } from './avatars'

describe('isAvatarEntryComplete', () => {
  it('只有同时具备 name 与 path 才算完整', () => {
    expect(isAvatarEntryComplete({}, 'S1')).toBe(false)
    expect(isAvatarEntryComplete({ S1: { name: '只有名称', path: '' } }, 'S1')).toBe(false)
    expect(isAvatarEntryComplete({ S1: { name: null, path: 'users/S1.jpg' } }, 'S1')).toBe(false)
    expect(isAvatarEntryComplete({ S1: { name: '完整条目', path: 'users/S1.jpg' } }, 'S1')).toBe(true)
  })

  it('manifest 只有 name 没有 path 时归一化后仍视为不完整', () => {
    const entries = normalizeAvatarEntries({ S1: { name: '只有名称' } })
    expect(entries.S1).toEqual({ name: '只有名称', path: '' })
    expect(isAvatarEntryComplete(entries, 'S1')).toBe(false)
  })
})
