import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useAwardAssetsStore } from '@/stores/awardAssets'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
const jsonResponse = (payload: unknown): Response => ({
  ok: true,
  status: 200,
  json: async () => payload,
} as Response)

describe('useAwardAssetsStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('coalesces concurrent current.json and manifest.json hydration across ensureLoaded and refreshAvatars', async () => {
    const pendingManifest = deferred<Response>()
    let manifestCalls = 0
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

    const tasks = [store.ensureLoaded(), store.refreshAvatars(), store.refreshAvatars()]
    expect(manifestCalls).toBe(1)
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/current.json'))).toHaveLength(1)

    pendingManifest.resolve(jsonResponse({
      users: { u1: { path: 'users/u1-a.png', name: 'Alice' } },
      providers: { p1: { path: 'providers/p1-a.png', name: 'Shop' } },
    }))
    await Promise.all(tasks)
    expect(store.loaded).toBe(true)
    expect(store.avatarsLoaded).toBe(true)
    expect(store.providerName('p1')).toBe('Shop')
    expect(store.userAvatar('u1')).toBe('/avatars/users/u1-a.png')

    await store.refreshAvatars()
    expect(manifestCalls).toBe(2)
  })

  it('serves subsequent ensureLoaded calls from memory without extra requests', async () => {
    const fetchMock = vi.fn((input: string | URL) => Promise.resolve(jsonResponse(
      String(input).endsWith('/manifest.json') ? { users: {}, providers: {} } : { icon_version: 'v3' },
    )))
    vi.stubGlobal('fetch', fetchMock)
    const store = useAwardAssetsStore()

    await Promise.all([store.ensureLoaded(), store.ensureLoaded(), store.ensureLoaded()])
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await store.ensureLoaded()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
