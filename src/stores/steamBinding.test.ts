import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/http'
import * as steamApi from '@/api/steam'
import { useAuthStore } from '@/stores/auth'
import type { SteamBindingResponse } from '@/types/steam'
import { useSteamBindingStore } from './steamBinding'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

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
    auth.sessionStatus = 'authenticated'
    auth.restored = true
  })

  afterEach(() => vi.restoreAllMocks())

  it('stays in error state instead of downgrading a failed load to unbound', async () => {
    vi.spyOn(steamApi, 'fetchSteamBinding').mockRejectedValueOnce(new ApiError('服务器暂时不可用，请稍后重试。', 503))
    const store = useSteamBindingStore()
    const previous = { steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' }
    store.setBound(previous)

    await store.load(true)
    expect(store.status).toBe('error')
    expect(store.error).toContain('服务器暂时不可用')
    expect(store.account).toEqual(previous)
  })

  it('clears local binding state on 401 and skips loading while the session is unvalidated', async () => {
    const store = useSteamBindingStore()
    store.setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    const fetchSpy = vi.spyOn(steamApi, 'fetchSteamBinding').mockRejectedValueOnce(new ApiError('登录状态已失效，请重新登录。', 401))

    await store.load(true)
    expect(store.status).toBe('idle')
    expect(store.account).toBeNull()

    store.setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    useAuthStore().sessionStatus = 'validating'
    fetchSpy.mockClear()
    await store.load(true)
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(store.status).toBe('idle')
  })

  it('uses a successful bind as the new authoritative account', async () => {
    const expected = { steam_id: '76561198000000099', bound_at: '2026-12-13T00:00:00Z' }
    vi.spyOn(steamApi, 'bindSteamAccount').mockResolvedValueOnce(expected)
    const store = useSteamBindingStore()

    await expect(store.bind(expected.steam_id)).resolves.toEqual(expected)
    expect(store.status).toBe('bound')
    expect(store.account).toEqual(expected)
  })

  it('rejects stale load responses after setBound, setUnbound, or clear', async () => {
    const pendingBound = deferred<SteamBindingResponse>()
    const fetchSpy = vi.spyOn(steamApi, 'fetchSteamBinding').mockReturnValueOnce(pendingBound.promise)
    const boundStore = useSteamBindingStore()
    const boundTask = boundStore.load(true)
    const newer = { steam_id: '76561198000000002', bound_at: '2026-12-01T00:00:00Z' }
    boundStore.setBound(newer)
    pendingBound.resolve({ bound: false, steam_account: null })
    await boundTask
    expect(boundStore.status).toBe('bound')
    expect(boundStore.account).toEqual(newer)

    setActivePinia(createPinia())
    const auth = useAuthStore()
    auth.session = { accessToken: 'tok-steam', expiresAt: '2099-01-01T00:00:00Z', username: 'bob' }
    auth.sessionStatus = 'authenticated'
    const pendingUnbound = deferred<SteamBindingResponse>()
    fetchSpy.mockReturnValueOnce(pendingUnbound.promise)
    const unboundStore = useSteamBindingStore()
    const unboundTask = unboundStore.load(true)
    unboundStore.setUnbound()
    pendingUnbound.resolve({
      bound: true,
      steam_account: { steam_id: '76561198000000003', bound_at: '2026-12-01T00:00:00Z' },
    })
    await unboundTask
    expect(unboundStore.status).toBe('unbound')
    expect(unboundStore.account).toBeNull()

    setActivePinia(createPinia())
    const nextAuth = useAuthStore()
    nextAuth.session = { accessToken: 'tok-steam', expiresAt: '2099-01-01T00:00:00Z', username: 'bob' }
    nextAuth.sessionStatus = 'authenticated'
    const pendingClear = deferred<SteamBindingResponse>()
    fetchSpy.mockReturnValueOnce(pendingClear.promise)
    const clearedStore = useSteamBindingStore()
    const clearTask = clearedStore.load(true)
    clearedStore.clear()
    pendingClear.reject(new ApiError('服务器暂时不可用，请稍后重试。', 503))
    await clearTask
    expect(clearedStore.status).toBe('idle')
    expect(clearedStore.error).toBe('')
  })
})
