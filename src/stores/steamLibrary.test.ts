import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/http'
import * as steamApi from '@/api/steam'
import { useAuthStore } from '@/stores/auth'
import { useSteamBindingStore } from '@/stores/steamBinding'
import { useSteamLibraryStore } from '@/stores/steamLibrary'

const STEAM_ID = '76561198000000001'

function authenticate(bound = true): void {
  const auth = useAuthStore()
  auth.session = {
    accessToken: 'tok-lib',
    username: 'alice',
    expiresAt: '2099-01-01T00:00:00Z',
    email: null,
    emailVerifiedAt: null,
  }
  auth.sessionStatus = 'authenticated'
  auth.restored = true
  const binding = useSteamBindingStore()
  if (bound) binding.setBound({ steam_id: STEAM_ID, bound_at: '2026-01-01T00:00:00Z' })
  else binding.setUnbound()
}

describe('useSteamLibraryStore', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => vi.restoreAllMocks())

  it('loads once per access period, refreshes on force, and clears memory explicitly', async () => {
    authenticate()
    const spy = vi.spyOn(steamApi, 'fetchSteamOwnedGames')
      .mockResolvedValueOnce({ steam_id: STEAM_ID, public: true, app_ids: [400, 620], checked_at: '', snapshot_id: 'snap-1' })
      .mockResolvedValueOnce({ steam_id: STEAM_ID, public: true, app_ids: [400, 620, 730], checked_at: '', snapshot_id: 'snap-2' })
    const store = useSteamLibraryStore()

    await store.load()
    await store.ensureLoaded()
    expect(spy).toHaveBeenCalledTimes(1)
    expect(store.status).toBe('ready')
    expect(store.isPublic).toBe(true)
    expect([...store.ownedAppIds]).toEqual([400, 620])
    expect(store.snapshotId).toBe('snap-1')

    await store.load(true)
    expect(spy).toHaveBeenCalledTimes(2)
    expect(store.ownedAppIds.has(730)).toBe(true)
    expect(store.snapshotId).toBe('snap-2')
    store.clear()
    expect(store.status).toBe('idle')
    expect(store.snapshotId).toBeNull()
  })

  it('keeps private libraries distinct from public-empty and surfaces fetch failures', async () => {
    authenticate()
    vi.spyOn(steamApi, 'fetchSteamOwnedGames')
      .mockResolvedValueOnce({ steam_id: STEAM_ID, public: false, app_ids: [], checked_at: '', snapshot_id: 'snap-private' })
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

  it('does not request the endpoint when the session is unvalidated or Steam is unbound', async () => {
    const spy = vi.spyOn(steamApi, 'fetchSteamOwnedGames')
    authenticate(false)
    const store = useSteamLibraryStore()
    await store.load()
    expect(spy).not.toHaveBeenCalled()
    expect(store.status).toBe('idle')

    authenticate(true)
    useAuthStore().sessionStatus = 'validating'
    await store.load()
    expect(spy).not.toHaveBeenCalled()
  })
})
