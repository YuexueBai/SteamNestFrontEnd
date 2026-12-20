import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('vue', async () => {
  const actual = await vi.importActual<typeof import('vue')>('vue')
  return { ...actual, onMounted: () => {}, useTemplateRef: () => ({ value: null }) }
})

import { useAwardAssetsStore } from '@/stores/awardAssets'
import { useAuthStore } from '@/stores/auth'

import { useAwardsTargetBarLogic, type AwardsTargetBarProps } from './AwardsTargetBar'

const baseProps = (overrides: Partial<AwardsTargetBarProps> = {}): Required<AwardsTargetBarProps> => ({
  mode: 'ready', loading: false, error: '', target: null, profileUrl: '', avatarTo: '',
  ...overrides,
})
const emitStub = vi.fn() as never

describe('useAwardsTargetBarLogic', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('只从 target 与头像清单解析绑定资料', () => {
    const assets = useAwardAssetsStore()
    assets.users = {
      S2: { name: '清单昵称', path: 'users/S2.jpg' },
    }
    const direct = useAwardsTargetBarLogic(baseProps({
      target: { steam_id: 'S1', personaname: '目标昵称', avatar_url: 'https://avatars.example/s1.png', profile_public: true },
    }), emitStub)
    expect(direct.steamId.value).toBe('S1')
    expect(direct.displayName.value).toBe('目标昵称')
    expect(direct.avatarSrc.value).toBe('https://avatars.example/s1.png')

    const fallback = useAwardsTargetBarLogic(baseProps({
      target: { steam_id: 'S2', personaname: null, avatar_url: null, profile_public: true },
    }), emitStub)
    expect(fallback.steamId.value).toBe('S2')
    expect(fallback.displayName.value).toBe('清单昵称')
    expect(fallback.avatarSrc.value).toBe('/avatars/users/S2.jpg')
  })

  it('未绑定或错误态使用登录用户名占位', () => {
    const auth = useAuthStore()
    auth.session = { accessToken: 'tok', username: 'alice', expiresAt: '2099-01-01T00:00:00.000Z' }
    const unbound = useAwardsTargetBarLogic(baseProps({ mode: 'unbound' }), emitStub)
    expect(unbound.steamId.value).toBe('')
    expect(unbound.displayName.value).toBe('alice')
    const error = useAwardsTargetBarLogic(baseProps({ mode: 'error' }), emitStub)
    expect(error.displayName.value).toBe('alice')
  })
})
