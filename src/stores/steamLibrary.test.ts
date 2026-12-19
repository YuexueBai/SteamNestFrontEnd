import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/http'
import * as steamApi from '@/api/steam'
import { useAuthStore } from '@/stores/auth'
import { useSteamBindingStore } from '@/stores/steamBinding'
import { useSteamLibraryStore } from '@/stores/steamLibrary'

describe('useSteamLibraryStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const auth = useAuthStore()
    auth.session = {
      accessToken: 'tok-lib', expiresAt: '2099-01-01T00:00:00Z', username: 'alice', email: null, emailVerifiedAt: null,
    }
    auth.sessionStatus = 'authenticated'
    useSteamBindingStore().setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
  })
  afterEach(() => vi.restoreAllMocks())

  it('每次访问加载一次公开游戏库存，force=true 时重新向后端实时拉取', async () => {
    const spy = vi.spyOn(steamApi, 'fetchSteamOwnedGames')
      .mockResolvedValueOnce({ steam_id: '76561198000000001', public: true, app_ids: [400, 620], checked_at: '2026-12-17T00:00:00Z', snapshot_id: 'snap-1' })
      .mockResolvedValueOnce({ steam_id: '76561198000000001', public: true, app_ids: [400, 620, 730], checked_at: '2026-12-17T00:01:00Z', snapshot_id: 'snap-2' })
    const store = useSteamLibraryStore()
    await store.load()
    await store.ensureLoaded()
    expect(spy).toHaveBeenCalledTimes(1)
    expect(store.status).toBe('ready')
    expect(store.isPublic).toBe(true)
    expect(store.snapshotId).toBe('snap-1')
    expect([...store.ownedAppIds]).toEqual([400, 620])
    await store.load(true)
    expect(spy).toHaveBeenCalledTimes(2)
    expect(store.ownedAppIds.has(730)).toBe(true)
    expect(store.snapshotId).toBe('snap-2')
    store.clear()
    expect(store.snapshotId).toBeNull()
  })

  it('私密库或拉取失败时绝不伪装成已公开且空库', async () => {
    vi.spyOn(steamApi, 'fetchSteamOwnedGames')
      .mockResolvedValueOnce({ steam_id: '76561198000000001', public: false, app_ids: [], checked_at: '2026-12-17T00:00:00Z', snapshot_id: 'snap-private' })
      .mockRejectedValueOnce(new ApiError('服务异常', 503))
    const store = useSteamLibraryStore()
    await store.load()
    expect(store.status).toBe('ready')
    expect(store.isPublic).toBe(false)
    expect(store.ownedAppIds.size).toBe(0)
    expect(store.snapshotId).toBe('snap-private')
    await store.load(true)
    expect(store.status).toBe('error')
    expect(store.isPublic).toBe(false)
    expect(store.snapshotId).toBeNull()
  })

  it('未登录或未绑定 Steam 时不请求接口并清空内存状态', async () => {
    const spy = vi.spyOn(steamApi, 'fetchSteamOwnedGames')
    useSteamBindingStore().setUnbound()
    const store = useSteamLibraryStore()
    await store.load()
    expect(spy).not.toHaveBeenCalled()
    expect(store.status).toBe('idle')
    expect(store.snapshotId).toBeNull()
  })
})
