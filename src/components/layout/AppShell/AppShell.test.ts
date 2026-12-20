import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('vue-router', () => ({ useRoute: () => ({ name: 'rewards' }) }))
vi.mock('vue', async () => {
  const actual = await vi.importActual<typeof import('vue')>('vue')
  return { ...actual, onMounted: () => {} }
})
vi.mock('@/composables/useIdentityGate', async () => {
  const actual = await vi.importActual<typeof import('@/composables/useIdentityGate')>('@/composables/useIdentityGate')
  return { ...actual, provideIdentityGate: vi.fn() }
})

import { useAwardAssetsStore } from '@/stores/awardAssets'
import { useAuthStore } from '@/stores/auth'
import { useSteamBindingStore } from '@/stores/steamBinding'

import { useAppShellLogic } from './AppShell'

const future = '2099-01-01T00:00:00.000Z'
const STEAM_ID = '76561198000000001'

describe('useAppShellLogic profile projection', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('manifest 条目只有名称没有路径时仍视为不完整并补拉清单', () => {
    const assets = useAwardAssetsStore()
    assets.users = { [STEAM_ID]: { name: '只有名称', path: '' } }
    const refresh = vi.spyOn(assets, 'refreshAvatars').mockResolvedValue()
    useSteamBindingStore().setBound({ steam_id: STEAM_ID, bound_at: '2026-01-01T00:00:00Z' })

    useAppShellLogic()
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('manifest 条目同时具备名称与路径时不重复补拉', () => {
    const assets = useAwardAssetsStore()
    assets.users = { [STEAM_ID]: { name: '完整昵称', path: `users/${STEAM_ID}.jpg` } }
    const refresh = vi.spyOn(assets, 'refreshAvatars').mockResolvedValue()
    useSteamBindingStore().setBound({ steam_id: STEAM_ID, bound_at: '2026-01-01T00:00:00Z' })

    useAppShellLogic()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('顶栏账号优先展示绑定接口返回的昵称与头像，再用清单回退', () => {
    const auth = useAuthStore()
    auth.session = { accessToken: 'tok', username: 'alice', expiresAt: future }
    auth.sessionStatus = 'authenticated'
    const assets = useAwardAssetsStore()
    assets.users = { [STEAM_ID]: { name: '清单昵称', path: `users/${STEAM_ID}.jpg` } }
    const binding = useSteamBindingStore()
    binding.setBound({
      steam_id: STEAM_ID, bound_at: '2026-01-01T00:00:00Z',
      personaname: '后端昵称', avatar_url: 'https://avatars.example/backend.png',
    })
    const logic = useAppShellLogic()
    expect(logic.mobileAccountAvatarSrc.value).toBe('https://avatars.example/backend.png')
    expect(logic.mobileAccountName.value).toBe('后端昵称')

    binding.setBound({ steam_id: STEAM_ID, bound_at: '2026-01-01T00:00:00Z', personaname: null, avatar_url: null })
    expect(logic.mobileAccountAvatarSrc.value).toBe(`/avatars/users/${STEAM_ID}.jpg`)
    expect(logic.mobileAccountName.value).toBe('清单昵称')
  })
})
