import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useAwardAssetsStore } from '@/stores/awardAssets'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}
function jsonResponse(payload: unknown): Response {
  return { ok: true, status: 200, json: async () => payload } as Response
}

describe('useAwardAssetsStore', () => {
  let manifestCalls = 0
  beforeEach(() => {
    setActivePinia(createPinia())
    manifestCalls = 0
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
    })
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('ensureLoaded 与 refreshAvatars 并发时合并为同一次 manifest 请求', async () => {
    const pendingManifest = deferred<Response>()
    const fetchMock = vi.fn((input: string | URL) => {
      const url = String(input)
      if (url.endsWith('/manifest.json')) {
        manifestCalls += 1
        return manifestCalls === 1
          ? pendingManifest.promise
          : Promise.resolve(jsonResponse({ users: { u1: { path: 'users/u1-a.png', name: 'Alice' } } }))
      }
      return Promise.resolve(jsonResponse({ icon_version: 'v2' }))
    })
    vi.stubGlobal('fetch', fetchMock)
    const store = useAwardAssetsStore()
    const first = store.ensureLoaded()
    const second = store.refreshAvatars()
    const third = store.refreshAvatars()
    expect(manifestCalls).toBe(1)
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/current.json'))).toHaveLength(1)
    pendingManifest.resolve(jsonResponse({
      users: { u1: { path: 'users/u1-a.png', name: 'Alice' } },
      providers: { p1: { path: 'providers/p1-a.png', name: 'Shop' } },
    }))
    await Promise.all([first, second, third])
    expect(store.loaded).toBe(true)
    expect(store.avatarsLoaded).toBe(true)
    expect(store.providerName('p1')).toBe('Shop')
    expect(store.userAvatar('u1')).toBe('/avatars/users/u1-a.png')

    await store.refreshAvatars()
    expect(manifestCalls).toBe(2)
  })

  it('并发 ensureLoaded 只请求一次 current.json 与 manifest.json', async () => {
    const manifestCallsBefore = manifestCalls
    const fetchMock = vi.fn((input: string | URL) => {
      const url = String(input)
      if (url.endsWith('/manifest.json')) manifestCalls += 1
      return Promise.resolve(jsonResponse(url.endsWith('/manifest.json') ? { users: {}, providers: {} } : { icon_version: 'v3' }))
    })
    vi.stubGlobal('fetch', fetchMock)
    const store = useAwardAssetsStore()
    await Promise.all([store.ensureLoaded(), store.ensureLoaded(), store.ensureLoaded()])
    expect(manifestCalls - manifestCallsBefore).toBe(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await store.ensureLoaded()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
