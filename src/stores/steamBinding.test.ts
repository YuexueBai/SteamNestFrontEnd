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
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

describe('useSteamBindingStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const auth = useAuthStore()
    auth.session = {
      accessToken: 'tok-steam', expiresAt: '2099-01-01T00:00:00Z', username: 'bob', email: null, emailVerifiedAt: null,
    }
    auth.sessionStatus = 'authenticated'
  })
  afterEach(() => vi.restoreAllMocks())

  it('网络或服务异常时停留在 error 态，绝不降级为 unbound', async () => {
    vi.spyOn(steamApi, 'fetchSteamBinding').mockRejectedValueOnce(new ApiError('服务器暂时不可用，请稍后重试。', 503))
    const store = useSteamBindingStore()
    await store.load()
    expect(store.status).toBe('error')
    expect(store.error).toContain('服务器暂时不可用')
    expect(store.account).toBeNull()
  })
  it('401 响应清空本地绑定状态回 idle', async () => {
    vi.spyOn(steamApi, 'fetchSteamBinding').mockRejectedValueOnce(new ApiError('登录状态已失效，请重新登录。', 401))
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
  it('会话校验中不发起 /steam/binding 请求且保持 idle', async () => {
    const auth = useAuthStore()
    auth.sessionStatus = 'validating'
    const spy = vi.spyOn(steamApi, 'fetchSteamBinding')
    const store = useSteamBindingStore()
    store.setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    await store.load(true)
    expect(spy).not.toHaveBeenCalled()
    expect(store.status).toBe('idle')
    expect(store.account).toBeNull()
  })
  it('setBound() 覆盖在途 load()：迟到的旧响应与错误都不能回写', async () => {
    const pending = deferred<SteamBindingResponse>()
    vi.spyOn(steamApi, 'fetchSteamBinding').mockReturnValueOnce(pending.promise)
    const store = useSteamBindingStore()
    const task = store.load(true)
    expect(store.status).toBe('loading')
    const newer = { steam_id: '76561198000000002', bound_at: '2026-12-01T00:00:00Z' }
    store.setBound(newer)
    pending.resolve({ bound: false, steam_account: null } as SteamBindingResponse)
    await task
    expect(store.status).toBe('bound')
    expect(store.account).toEqual(newer)
    expect(store.error).toBe('')
  })
  it('setUnbound() 覆盖在途 load()：迟到的 bound 响应不会复活旧绑定', async () => {
    const pending = deferred<SteamBindingResponse>()
    vi.spyOn(steamApi, 'fetchSteamBinding').mockReturnValueOnce(pending.promise)
    const store = useSteamBindingStore()
    const task = store.load(true)
    store.setUnbound()
    pending.resolve({
      bound: true,
      steam_account: { steam_id: '76561198000000003', bound_at: '2026-12-01T00:00:00Z' },
    } as SteamBindingResponse)
    await task
    expect(store.status).toBe('unbound')
    expect(store.account).toBeNull()
  })
  it('clear() 覆盖在途 load()：旧错误不覆盖 idle 状态', async () => {
    const pending = deferred<SteamBindingResponse>()
    vi.spyOn(steamApi, 'fetchSteamBinding').mockReturnValueOnce(pending.promise)
    const store = useSteamBindingStore()
    const task = store.load(true)
    store.clear()
    pending.reject(new ApiError('服务器暂时不可用，请稍后重试。', 503))
    await task
    expect(store.status).toBe('idle')
    expect(store.account).toBeNull()
    expect(store.error).toBe('')
  })
})
