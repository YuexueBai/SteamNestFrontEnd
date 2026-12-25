import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('vue', async () => {
  const actual = await vi.importActual<typeof import('vue')>('vue')
  return { ...actual, onMounted: () => {}, useTemplateRef: () => ({ value: null }) }
})

import { useAwardAssetsStore } from '@/stores/awardAssets'
import { useAuthStore } from '@/stores/auth'

import { useAwardsTargetBarLogic, type AwardsTargetBarProps } from './AwardsTargetBar'

const propsOf = (overrides: Partial<AwardsTargetBarProps> = {}): Required<AwardsTargetBarProps> => ({
  mode: 'ready', loading: false, error: '', target: null, profileUrl: '', avatarTo: '', ...overrides,
})
const emit = vi.fn() as never

describe('useAwardsTargetBarLogic', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('resolves the target from explicit fields and falls back to the avatar manifest', () => {
    const assets = useAwardAssetsStore()
    assets.users = { S2: { name: '清单昵称', path: 'users/S2.jpg' } }
    const direct = useAwardsTargetBarLogic(propsOf({
      target: { steam_id: 'S1', personaname: '目标昵称', avatar_url: 'https://avatars.example/s1.png', profile_public: true },
    }), emit)
    expect(direct).toMatchObject({
      steamId: expect.objectContaining({ value: 'S1' }),
      displayName: expect.objectContaining({ value: '目标昵称' }),
      avatarSrc: expect.objectContaining({ value: 'https://avatars.example/s1.png' }),
    })

    const fallback = useAwardsTargetBarLogic(propsOf({
      target: { steam_id: 'S2', personaname: null, avatar_url: null, profile_public: true },
    }), emit)
    expect(fallback.steamId.value).toBe('S2')
    expect(fallback.displayName.value).toBe('清单昵称')
    expect(fallback.avatarSrc.value).toBe('/avatars/users/S2.jpg')
  })

  it('uses the logged-in username for unbound or error states', () => {
    const auth = useAuthStore()
    auth.session = { accessToken: 'tok', username: 'alice', expiresAt: '2099-01-01T00:00:00.000Z' }
    const unbound = useAwardsTargetBarLogic(propsOf({ mode: 'unbound' }), emit)
    expect(unbound.steamId.value).toBe('')
    expect(unbound.displayName.value).toBe('alice')
    const error = useAwardsTargetBarLogic(propsOf({ mode: 'error' }), emit)
    expect(error.displayName.value).toBe('alice')
    expect(error.errorMessage.value).toBe('读取绑定状态失败，请稍后重试。')
  })
})
