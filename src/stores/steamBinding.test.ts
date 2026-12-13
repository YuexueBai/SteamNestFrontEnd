import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/http'
import * as steamApi from '@/api/steam'
import { useAuthStore } from '@/stores/auth'

import { useSteamBindingStore } from './steamBinding'

describe('useSteamBindingStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const auth = useAuthStore()
    auth.session = {
      accessToken: 'tok-steam',
      expiresAt: '2099-01-01T00:00:00Z',
      username: 'bob',
      email: null,
      emailVerifiedAt: null,
    }
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('网络或服务异常时停留在 error 态，绝不降级为 unbound', async () => {
    vi.spyOn(steamApi, 'fetchSteamBinding').mockRejectedValueOnce(
      new ApiError('服务器暂时不可用，请稍后重试。', 503),
    )

    const store = useSteamBindingStore()
    await store.load()

    expect(store.status).toBe('error')
    expect(store.error).toContain('服务器暂时不可用')
    expect(store.account).toBeNull()
  })

  it('401 响应清空本地绑定状态回 idle', async () => {
    vi.spyOn(steamApi, 'fetchSteamBinding').mockRejectedValueOnce(
      new ApiError('登录状态已失效，请重新登录。', 401),
    )

    const store = useSteamBindingStore()
    store.setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    await store.load(true)

    expect(store.status).toBe('idle')
    expect(store.account).toBeNull()
  })

  it('bind() 写入成功后成为唯一事实来源并更新状态为 bound', async () => {
    const expected = { steam_id: '76561198000000099', bound_at: '2026-12-13T00:00:00Z' }
    vi.spyOn(steamApi, 'bindSteamAccount').mockResolvedValueOnce(expected)

    const store = useSteamBindingStore()
    const bound = await store.bind(expected.steam_id)

    expect(bound).toEqual(expected)
    expect(store.status).toBe('bound')
    expect(store.account).toEqual(expected)
  })
})
