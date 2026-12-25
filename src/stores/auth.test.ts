import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as authApi from '@/api/auth'
import type { UserResponse } from '@/api/auth'
import { ApiError } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { AuthSession } from '@/types/auth'

const KEYS = { token: 'steamnest.token', username: 'steamnest.username', expiresAt: 'steamnest.expiresAt' } as const
const FUTURE = '2099-01-01T00:00:00.000Z'

type StorageOp = { type: 'set'; key: string; value: string } | { type: 'remove'; key: string }
class MemoryStorage implements Storage {
  private data = new Map<string, string>()
  ops: StorageOp[] = []
  get length(): number { return this.data.size }
  clear(): void { this.seed({}) }
  getItem(key: string): string | null { return this.data.get(key) ?? null }
  key(index: number): string | null { return [...this.data.keys()][index] ?? null }
  removeItem(key: string): void {
    this.ops.push({ type: 'remove', key })
    this.data.delete(key)
  }
  setItem(key: string, value: string): void {
    this.ops.push({ type: 'set', key, value })
    this.data.set(key, value)
  }
  seed(entries: Record<string, string>): void {
    this.data = new Map(Object.entries(entries))
  }
  resetOps(): void { this.ops = [] }
}

class FakeWindow {
  localStorage = new MemoryStorage()
  sessionStorage = new MemoryStorage()
  private listeners: Array<(event: StorageEvent) => void> = []
  addEventListener(type: string, listener: (event: StorageEvent) => void): void {
    if (type === 'storage') this.listeners.push(listener)
  }
  removeEventListener(): void {}
  dispatchStorage(event: { key: string | null; newValue: string | null; storageArea?: Storage }): void {
    const full = { ...event, storageArea: event.storageArea ?? this.localStorage } as StorageEvent
    for (const listener of this.listeners) listener(full)
  }
}

let fakeWindow: FakeWindow
const sessionOf = (accessToken: string, username = 'alice'): AuthSession => ({ accessToken, username, expiresAt: FUTURE })
const userOf = (username: string, steamId: string | null = null): UserResponse => ({
  id: 1,
  username,
  email: null,
  email_verified_at: null,
  steam_account: steamId ? { steam_id: steamId, bound_at: '2026-01-01T00:00:00Z' } : null,
})
const seedSession = (storage: MemoryStorage, session: AuthSession): void => {
  storage.seed({
    [KEYS.token]: session.accessToken,
    [KEYS.username]: session.username,
    [KEYS.expiresAt]: session.expiresAt,
  })
}
const flush = async (): Promise<void> => {
  for (let i = 0; i < 6; i += 1) await Promise.resolve()
}
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

describe('useAuthStore', () => {
  beforeEach(() => {
    fakeWindow = new FakeWindow()
    vi.stubGlobal('window', fakeWindow)
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('restores through /auth/me without rewriting unchanged storage and syncs the binding', async () => {
    seedSession(fakeWindow.localStorage, sessionOf('tok-a'))
    fakeWindow.localStorage.resetOps()
    const meSpy = vi.spyOn(authApi, 'me').mockResolvedValue(userOf('alice', '76561198000000001'))
    const auth = useAuthStore()

    expect(auth.sessionStatus).toBe('validating')
    expect(auth.validatedSession).toBeNull()
    expect(auth.sessionKey).toBeNull()
    await auth.restore()
    expect(meSpy).toHaveBeenCalledWith('tok-a')
    expect(auth.sessionStatus).toBe('authenticated')
    expect(auth.validatedSession?.accessToken).toBe('tok-a')
    expect(auth.restored).toBe(true)
    expect(fakeWindow.localStorage.ops).toEqual([])
    expect(fakeWindow.sessionStorage.ops).toEqual([])
    expect(useSteamBindingStore().account?.steam_id).toBe('76561198000000001')
  })

  it('prefers sessionStorage and removes expired sessions during hydration', () => {
    fakeWindow.sessionStorage.seed({
      [KEYS.token]: 'tok-session',
      [KEYS.username]: 'carol',
      [KEYS.expiresAt]: FUTURE,
    })
    seedSession(fakeWindow.localStorage, sessionOf('tok-local', 'dave'))
    expect(useAuthStore().session?.accessToken).toBe('tok-session')

    setActivePinia(createPinia())
    fakeWindow.sessionStorage.seed({})
    fakeWindow.localStorage.seed({
      [KEYS.token]: 'tok-expired',
      [KEYS.username]: 'old',
      [KEYS.expiresAt]: '2000-01-01T00:00:00.000Z',
    })
    const expired = useAuthStore()
    expect(expired.session).toBeNull()
    expect(expired.sessionStatus).toBe('anonymous')
    expect(expired.restored).toBe(true)
    expect(fakeWindow.localStorage.getItem(KEYS.token)).toBeNull()
  })

  it('writes metadata before the token and keeps login validating until /auth/me succeeds', async () => {
    fakeWindow.sessionStorage.seed({ [KEYS.token]: 'stale-session' })
    vi.spyOn(authApi, 'login').mockResolvedValue({
      access_token: 'tok-b',
      token_type: 'bearer',
      expires_at: FUTURE,
    })
    const me = deferred<UserResponse>()
    vi.spyOn(authApi, 'me').mockReturnValueOnce(me.promise)
    const auth = useAuthStore()

    const loginTask = auth.login('bob', 'secret', true)
    await flush()
    expect(auth.session?.accessToken).toBe('tok-b')
    expect(auth.sessionStatus).toBe('validating')
    expect(auth.validatedSession).toBeNull()
    expect(fakeWindow.sessionStorage.ops.some((op) => op.type === 'remove' && op.key === KEYS.token)).toBe(true)
    expect(fakeWindow.localStorage.ops.some((op) => op.type === 'remove' && op.key === KEYS.token)).toBe(false)
    expect(fakeWindow.localStorage.ops.at(-1)).toEqual({ type: 'set', key: KEYS.token, value: 'tok-b' })

    me.resolve(userOf('bob', '76561198000000002'))
    await loginTask
    expect(auth.sessionStatus).toBe('authenticated')
    expect(auth.sessionKey).toBe('tok-b')
    expect(useSteamBindingStore().account?.steam_id).toBe('76561198000000002')
  })

  it('deduplicates legacy cross-tab token churn and validates the new account once', async () => {
    seedSession(fakeWindow.localStorage, sessionOf('tok-a'))
    const meSpy = vi.spyOn(authApi, 'me').mockImplementation(async (token: string) =>
      token === 'tok-a' ? userOf('alice', '76561198000000001') : userOf('bob', '76561198000000002'))
    const auth = useAuthStore()
    auth.setupCrossTabSync()
    await auth.restore()
    fakeWindow.localStorage.resetOps()
    meSpy.mockClear()

    fakeWindow.dispatchStorage({ key: KEYS.token, newValue: 'tok-a' })
    await flush()
    expect(meSpy).not.toHaveBeenCalled()
    expect(fakeWindow.localStorage.ops).toEqual([])

    seedSession(fakeWindow.localStorage, sessionOf('tok-b', 'bob'))
    fakeWindow.localStorage.resetOps()
    const pendingMe = deferred<UserResponse>()
    meSpy.mockReturnValueOnce(pendingMe.promise)
    fakeWindow.dispatchStorage({ key: KEYS.token, newValue: null })
    fakeWindow.dispatchStorage({ key: KEYS.token, newValue: 'tok-b' })
    await flush()
    expect(auth.sessionStatus).toBe('validating')
    expect(auth.sessionKey).toBeNull()
    expect(useSteamBindingStore().status).toBe('idle')

    pendingMe.resolve(userOf('bob', '76561198000000002'))
    await flush()
    expect(meSpy).toHaveBeenCalledTimes(1)
    expect(auth.sessionKey).toBe('tok-b')
    expect(useSteamBindingStore().account?.steam_id).toBe('76561198000000002')
    expect(fakeWindow.localStorage.ops).toEqual([])

    fakeWindow.dispatchStorage({ key: KEYS.token, newValue: 'tok-b' })
    await flush()
    expect(meSpy).toHaveBeenCalledTimes(1)
  })

  it('synchronizes cross-tab logout/login while isolating sessionStorage tabs', async () => {
    seedSession(fakeWindow.localStorage, sessionOf('tok-a'))
    const meSpy = vi.spyOn(authApi, 'me').mockResolvedValue(userOf('alice', '76561198000000001'))
    const auth = useAuthStore()
    auth.setupCrossTabSync()
    await auth.restore()

    fakeWindow.localStorage.seed({})
    fakeWindow.localStorage.resetOps()
    fakeWindow.dispatchStorage({ key: null, newValue: null })
    await flush()
    expect(auth.sessionStatus).toBe('anonymous')
    expect(useSteamBindingStore().status).toBe('idle')
    expect(fakeWindow.localStorage.ops).toEqual([])

    seedSession(fakeWindow.localStorage, sessionOf('tok-b', 'bob'))
    meSpy.mockClear()
    meSpy.mockResolvedValue(userOf('bob', '76561198000000002'))
    fakeWindow.dispatchStorage({ key: KEYS.token, newValue: 'tok-b' })
    await flush()
    expect(meSpy).toHaveBeenCalledTimes(1)
    expect(auth.sessionKey).toBe('tok-b')

    setActivePinia(createPinia())
    fakeWindow.sessionStorage.seed({
      [KEYS.token]: 'tok-session',
      [KEYS.username]: 'carol',
      [KEYS.expiresAt]: FUTURE,
    })
    seedSession(fakeWindow.localStorage, sessionOf('tok-c', 'dave'))
    meSpy.mockClear()
    meSpy.mockResolvedValue(userOf('carol'))
    const sessionTab = useAuthStore()
    sessionTab.setupCrossTabSync()
    await sessionTab.restore()
    meSpy.mockClear()
    fakeWindow.dispatchStorage({ key: KEYS.token, newValue: 'tok-c' })
    await flush()
    expect(meSpy).not.toHaveBeenCalled()
    expect(sessionTab.sessionKey).toBe('tok-session')
  })

  it('ignores unrelated storage events and clears expired credentials without calling /auth/me', async () => {
    seedSession(fakeWindow.localStorage, sessionOf('tok-a'))
    const meSpy = vi.spyOn(authApi, 'me').mockResolvedValue(userOf('alice'))
    const auth = useAuthStore()
    auth.setupCrossTabSync()
    await auth.restore()
    meSpy.mockClear()

    fakeWindow.dispatchStorage({ key: KEYS.token, newValue: 'tok-other', storageArea: fakeWindow.sessionStorage })
    fakeWindow.dispatchStorage({ key: 'steamnest.unrelated', newValue: '1' })
    await flush()
    expect(auth.sessionKey).toBe('tok-a')
    expect(meSpy).not.toHaveBeenCalled()

    fakeWindow.localStorage.seed({
      [KEYS.token]: 'tok-a',
      [KEYS.username]: 'alice',
      [KEYS.expiresAt]: '2000-01-01T00:00:00.000Z',
    })
    fakeWindow.dispatchStorage({ key: KEYS.token, newValue: 'tok-a' })
    await flush()
    expect(auth.sessionStatus).toBe('anonymous')
    expect(meSpy).not.toHaveBeenCalled()
    expect(fakeWindow.localStorage.getItem(KEYS.token)).toBeNull()
  })

  it('fences late restore responses after clearSession, logout, and a newer login', async () => {
    seedSession(fakeWindow.localStorage, sessionOf('tok-a'))
    const staleClear = deferred<UserResponse>()
    vi.spyOn(authApi, 'me').mockReturnValueOnce(staleClear.promise)
    const auth = useAuthStore()
    const restoreAfterClear = auth.restore()
    auth.clearSession()
    staleClear.resolve(userOf('alice'))
    await restoreAfterClear
    expect(auth.sessionStatus).toBe('anonymous')

    setActivePinia(createPinia())
    seedSession(fakeWindow.localStorage, sessionOf('tok-a'))
    const staleLogout = deferred<UserResponse>()
    vi.spyOn(authApi, 'me').mockReturnValueOnce(staleLogout.promise)
    vi.spyOn(authApi, 'logout').mockResolvedValue(undefined)
    const loggedOut = useAuthStore()
    const restoreAfterLogout = loggedOut.restore()
    await loggedOut.logout()
    staleLogout.resolve(userOf('alice'))
    await restoreAfterLogout
    expect(loggedOut.sessionStatus).toBe('anonymous')
    expect(fakeWindow.localStorage.getItem(KEYS.token)).toBeNull()

    setActivePinia(createPinia())
    seedSession(fakeWindow.localStorage, sessionOf('tok-a'))
    const meA = deferred<UserResponse>()
    const meB = deferred<UserResponse>()
    vi.spyOn(authApi, 'login').mockResolvedValue({ access_token: 'tok-b', token_type: 'bearer', expires_at: FUTURE })
    vi.spyOn(authApi, 'me').mockImplementation((token: string) => (token === 'tok-a' ? meA.promise : meB.promise))
    const switched = useAuthStore()
    const oldRestore = switched.restore()
    const loginTask = switched.login('bob', 'secret', true)
    await flush()
    meA.resolve(userOf('alice', '76561198000000001'))
    await flush()
    expect(switched.session?.accessToken).toBe('tok-b')
    expect(switched.sessionStatus).toBe('validating')
    meB.resolve(userOf('bob', '76561198000000002'))
    await loginTask
    await oldRestore
    expect(switched.sessionStatus).toBe('authenticated')
    expect(switched.sessionKey).toBe('tok-b')
    expect(useSteamBindingStore().account?.steam_id).toBe('76561198000000002')
  })

  it('rejects stale unauthorized signals and restore 401s without affecting a newer account', async () => {
    seedSession(fakeWindow.localStorage, sessionOf('tok-a'))
    const meSpy = vi.spyOn(authApi, 'me').mockResolvedValue(userOf('alice'))
    const auth = useAuthStore()
    await auth.restore()
    auth.handleUnauthorizedSession('tok-old')
    expect(auth.sessionKey).toBe('tok-a')
    expect(auth.unauthorizedSignal).toBe(0)
    auth.handleUnauthorizedSession('tok-a')
    auth.handleUnauthorizedSession('tok-a')
    expect(auth.sessionKey).toBeNull()
    expect(auth.unauthorizedSignal).toBe(1)

    setActivePinia(createPinia())
    seedSession(fakeWindow.localStorage, sessionOf('tok-b'))
    meSpy.mockRejectedValueOnce(new ApiError('登录状态已失效，请重新登录。', 401))
    const rejected = useAuthStore()
    await rejected.restore()
    expect(rejected.sessionStatus).toBe('anonymous')
    expect(rejected.restored).toBe(true)
    expect(fakeWindow.localStorage.getItem(KEYS.token)).toBeNull()

    setActivePinia(createPinia())
    seedSession(fakeWindow.localStorage, sessionOf('tok-c'))
    meSpy.mockResolvedValueOnce(userOf('carol'))
    const newer = useAuthStore()
    await newer.restore()
    newer.handleUnauthorizedSession('tok-b')
    expect(newer.sessionKey).toBe('tok-c')
  })
})
