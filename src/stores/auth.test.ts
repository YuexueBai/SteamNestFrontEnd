import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as authApi from '@/api/auth'
import { ApiError } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { AuthSession } from '@/types/auth'
import type { UserResponse } from '@/api/auth'

const KEYS = { token: 'steamnest.token', username: 'steamnest.username', expiresAt: 'steamnest.expiresAt' } as const

interface StorageOp { type: 'set' | 'remove'; key: string; value?: string }

class MemoryStorage implements Storage {
  private data = new Map<string, string>()
  ops: StorageOp[] = []
  get length(): number { return this.data.size }
  clear(): void {
    for (const key of [...this.data.keys()]) this.removeItem(key)
  }
  getItem(key: string): string | null { return this.data.has(key) ? (this.data.get(key) ?? null) : null }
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
    this.data.clear()
    for (const [key, value] of Object.entries(entries)) this.data.set(key, value)
  }
  resetOps(): void { this.ops = [] }
}

class FakeWindow {
  localStorage = new MemoryStorage()
  sessionStorage = new MemoryStorage()
  private listeners = new Map<string, Array<(event: StorageEvent) => void>>()
  addEventListener(type: string, listener: (event: StorageEvent) => void): void {
    const list = this.listeners.get(type) ?? []
    list.push(listener)
    this.listeners.set(type, list)
  }
  removeEventListener(): void {}
  dispatchStorage(event: Partial<StorageEvent> & { key: string | null; newValue: string | null }): void {
    const full = { ...event, storageArea: event.storageArea ?? this.localStorage } as StorageEvent
    for (const listener of this.listeners.get('storage') ?? []) listener(full)
  }
}

let fakeWindow: FakeWindow
const future = '2099-01-01T00:00:00.000Z'
const sessionOf = (accessToken: string, username = 'alice'): AuthSession => ({ accessToken, username, expiresAt: future })
const userOf = (username: string, steamId: string | null = null): UserResponse => ({
  id: 1, username, email: null, email_verified_at: null,
  steam_account: steamId ? { steam_id: steamId, bound_at: '2026-01-01T00:00:00Z' } : null,
})
const flush = async (): Promise<void> => {
  for (let i = 0; i < 6; i += 1) await Promise.resolve()
}
function seedSession(storage: MemoryStorage, session: AuthSession): void {
  storage.seed({ [KEYS.token]: session.accessToken, [KEYS.username]: session.username, [KEYS.expiresAt]: session.expiresAt })
}
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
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

  it('restore() 在存储值已一致时不产生任何写操作，登录写回也不先删 token', async () => {
    const session = sessionOf('tok-a')
    seedSession(fakeWindow.localStorage, session)
    fakeWindow.localStorage.resetOps()
    const meSpy = vi.spyOn(authApi, 'me').mockResolvedValue(userOf('alice'))
    const auth = useAuthStore()
    await auth.restore()
    expect(meSpy).toHaveBeenCalledTimes(1)
    expect(auth.sessionStatus).toBe('authenticated')
    expect(fakeWindow.localStorage.ops).toEqual([])
    expect(fakeWindow.sessionStorage.ops).toEqual([])

    const loginSpy = vi.spyOn(authApi, 'login').mockResolvedValue({
      access_token: 'tok-b', token_type: 'bearer', expires_at: future,
    })
    meSpy.mockResolvedValue(userOf('bob'))
    await auth.login('bob', 'secret', true)
    expect(loginSpy).toHaveBeenCalledTimes(1)
    const localOps = fakeWindow.localStorage.ops
    expect(localOps.some((op) => op.type === 'remove' && op.key === KEYS.token)).toBe(false)
    expect(localOps.some((op) => op.type === 'set' && op.key === KEYS.token && op.value === 'tok-b')).toBe(true)
    // token 最后写入：其他标签页收到 token 事件时 username / expiresAt 已是新值。
    const last = localOps.at(-1)
    expect(last).toEqual({ type: 'set', key: KEYS.token, value: 'tok-b' })
    expect(fakeWindow.sessionStorage.ops).toEqual([])
  })

  it('跨标签 StorageEvent：同 token 无操作、legacy 先删后写只校验一次且清理旧绑定', async () => {
    seedSession(fakeWindow.localStorage, sessionOf('tok-a'))
    const meSpy = vi.spyOn(authApi, 'me').mockImplementation(async (token: string) =>
      token === 'tok-a' ? userOf('alice', '76561198000000001') : userOf('bob', '76561198000000002'))
    const auth = useAuthStore()
    auth.setupCrossTabSync()
    await auth.restore()
    const binding = useSteamBindingStore()
    expect(auth.sessionKey).toBe('tok-a')
    expect(binding.account?.steam_id).toBe('76561198000000001')
    fakeWindow.localStorage.resetOps()
    meSpy.mockClear()

    // 同 token 重复事件不重复 /auth/me，也不写存储。
    fakeWindow.dispatchStorage({ key: KEYS.token, newValue: 'tok-a' })
    await flush()
    expect(meSpy).not.toHaveBeenCalled()
    expect(auth.sessionStatus).toBe('authenticated')
    expect(fakeWindow.localStorage.ops).toEqual([])

    // 另一标签页先写入了 tok-b；legacy 的 removeItem 事件先到达、快照已是最新值。
    const sessionB = sessionOf('tok-b', 'bob')
    seedSession(fakeWindow.localStorage, sessionB)
    fakeWindow.localStorage.resetOps()
    const pendingMe = deferred<UserResponse>()
    meSpy.mockReturnValueOnce(pendingMe.promise)
    fakeWindow.dispatchStorage({ key: KEYS.token, newValue: null })
    fakeWindow.dispatchStorage({ key: KEYS.token, newValue: 'tok-b' })
    await flush()
    expect(auth.sessionStatus).toBe('validating')
    expect(auth.sessionKey).toBeNull()
    expect(binding.status).toBe('idle')
    pendingMe.resolve(userOf('bob', '76561198000000002'))
    await flush()
    expect(meSpy).toHaveBeenCalledTimes(1)
    expect(auth.sessionStatus).toBe('authenticated')
    expect(auth.sessionKey).toBe('tok-b')
    expect(binding.account?.steam_id).toBe('76561198000000002')
    expect(fakeWindow.localStorage.getItem(KEYS.token)).toBe('tok-b')
    expect(fakeWindow.localStorage.ops).toEqual([])

    // 后续重复事件（包含 setItem 那次）不再 ping-pong。
    fakeWindow.dispatchStorage({ key: KEYS.token, newValue: 'tok-b' })
    await flush()
    expect(meSpy).toHaveBeenCalledTimes(1)
    expect(auth.sessionStatus).toBe('authenticated')
  })

  it('跨标签登出 / clear / login 与隔离 sessionStorage 均同步正确', async () => {
    seedSession(fakeWindow.localStorage, sessionOf('tok-a'))
    const meSpy = vi.spyOn(authApi, 'me').mockResolvedValue(userOf('alice', '76561198000000001'))
    const auth = useAuthStore()
    auth.setupCrossTabSync()
    await auth.restore()
    const binding = useSteamBindingStore()

    // 另一标签页清空 localStorage：本页降级为匿名，不回写存储（避免事件风暴）。
    fakeWindow.localStorage.seed({})
    fakeWindow.localStorage.resetOps()
    fakeWindow.dispatchStorage({ key: null, newValue: null })
    await flush()
    expect(auth.session).toBeNull()
    expect(auth.sessionStatus).toBe('anonymous')
    expect(binding.status).toBe('idle')
    expect(fakeWindow.localStorage.ops).toEqual([])

    // 匿名标签页收到跨标签登录事件：仅一次 /auth/me 后进入已校验态。
    seedSession(fakeWindow.localStorage, sessionOf('tok-b', 'bob'))
    fakeWindow.localStorage.resetOps()
    meSpy.mockClear()
    meSpy.mockResolvedValue(userOf('bob', '76561198000000002'))
    fakeWindow.dispatchStorage({ key: KEYS.token, newValue: 'tok-b' })
    await flush()
    expect(meSpy).toHaveBeenCalledTimes(1)
    expect(auth.sessionStatus).toBe('authenticated')
    expect(auth.session?.accessToken).toBe('tok-b')
    expect(fakeWindow.localStorage.ops).toEqual([])

    // 当前标签页改用 sessionStorage 登录时，忽略 localStorage 事件。
    setActivePinia(createPinia())
    fakeWindow.sessionStorage.seed({ [KEYS.token]: 'tok-session', [KEYS.username]: 'carol', [KEYS.expiresAt]: future })
    seedSession(fakeWindow.localStorage, sessionOf('tok-c', 'dave'))
    meSpy.mockClear()
    meSpy.mockResolvedValue(userOf('carol'))
    const sessionTab = useAuthStore()
    sessionTab.setupCrossTabSync()
    await sessionTab.restore()
    expect(sessionTab.sessionKey).toBe('tok-session')
    meSpy.mockClear()
    fakeWindow.dispatchStorage({ key: KEYS.token, newValue: 'tok-c' })
    await flush()
    expect(meSpy).not.toHaveBeenCalled()
    expect(sessionTab.sessionKey).toBe('tok-session')
  })

  it('StorageEvent 过期清理与非法 storageArea / 无关 key 隔离', async () => {
    seedSession(fakeWindow.localStorage, sessionOf('tok-a'))
    const meSpy = vi.spyOn(authApi, 'me').mockResolvedValue(userOf('alice', '76561198000000001'))
    const auth = useAuthStore()
    auth.setupCrossTabSync()
    await auth.restore()
    meSpy.mockClear()

    // 其他存储域与非会话键事件直接忽略。
    fakeWindow.dispatchStorage({ key: KEYS.token, newValue: 'tok-other', storageArea: fakeWindow.sessionStorage })
    fakeWindow.dispatchStorage({ key: 'steamnest.unrelated', newValue: '1' })
    await flush()
    expect(auth.sessionKey).toBe('tok-a')
    expect(meSpy).not.toHaveBeenCalled()

    // 同 token 的过期凭证：不调用 /auth/me，直接降级并清掉本地存储。
    fakeWindow.localStorage.seed({ [KEYS.token]: 'tok-a', [KEYS.username]: 'alice', [KEYS.expiresAt]: '2000-01-01T00:00:00.000Z' })
    fakeWindow.dispatchStorage({ key: KEYS.token, newValue: 'tok-a' })
    await flush()
    expect(auth.sessionStatus).toBe('anonymous')
    expect(meSpy).not.toHaveBeenCalled()
    expect(fakeWindow.localStorage.getItem(KEYS.token)).toBeNull()
  })

  it('过期的本地会话在水合时直接清理为匿名', () => {
    fakeWindow.localStorage.seed({
      [KEYS.token]: 'tok-expired', [KEYS.username]: 'old', [KEYS.expiresAt]: '2000-01-01T00:00:00.000Z',
    })
    const auth = useAuthStore()
    expect(auth.session).toBeNull()
    expect(auth.sessionStatus).toBe('anonymous')
    expect(auth.restored).toBe(true)
    expect(fakeWindow.localStorage.getItem(KEYS.token)).toBeNull()
  })

  it('epoch 围栏：clearSession / logout 后迟到的 /auth/me 响应不复活旧会话', async () => {
    seedSession(fakeWindow.localStorage, sessionOf('tok-a'))
    const staleMe = deferred<UserResponse>()
    vi.spyOn(authApi, 'me').mockReturnValueOnce(staleMe.promise)
    const auth = useAuthStore()
    const restoreTask = auth.restore()
    expect(auth.sessionStatus).toBe('validating')
    auth.clearSession()
    expect(auth.sessionStatus).toBe('anonymous')
    staleMe.resolve(userOf('alice'))
    await restoreTask
    await flush()
    expect(auth.session).toBeNull()
    expect(auth.sessionStatus).toBe('anonymous')

    setActivePinia(createPinia())
    seedSession(fakeWindow.localStorage, sessionOf('tok-a'))
    const staleLogoutMe = deferred<UserResponse>()
    vi.spyOn(authApi, 'me').mockReturnValueOnce(staleLogoutMe.promise)
    vi.spyOn(authApi, 'logout').mockResolvedValue(undefined)
    const nextAuth = useAuthStore()
    const logoutRestore = nextAuth.restore()
    await nextAuth.logout()
    staleLogoutMe.resolve(userOf('alice'))
    await logoutRestore
    await flush()
    expect(nextAuth.session).toBeNull()
    expect(nextAuth.sessionStatus).toBe('anonymous')
    expect(fakeWindow.localStorage.getItem(KEYS.token)).toBeNull()
  })

  it('epoch 围栏：restore 进行中 login 新账号时，旧响应不覆盖新会话', async () => {
    seedSession(fakeWindow.localStorage, sessionOf('tok-a'))
    const meA = deferred<UserResponse>()
    const meB = deferred<UserResponse>()
    vi.spyOn(authApi, 'login').mockResolvedValue({ access_token: 'tok-b', token_type: 'bearer', expires_at: future })
    vi.spyOn(authApi, 'me').mockImplementation((token: string) => (token === 'tok-a' ? meA.promise : meB.promise))
    const auth = useAuthStore()
    const restoreTask = auth.restore()
    const loginTask = auth.login('bob', 'secret', true)
    await flush()
    expect(auth.session?.accessToken).toBe('tok-b')
    expect(auth.sessionStatus).toBe('validating')
    expect(auth.validatedSession).toBeNull()
    meA.resolve(userOf('alice', '76561198000000001'))
    await flush()
    expect(auth.session?.accessToken).toBe('tok-b')
    expect(auth.sessionStatus).toBe('validating')
    meB.resolve(userOf('bob', '76561198000000002'))
    const result = await loginTask
    await restoreTask
    expect(result.accessToken).toBe('tok-b')
    expect(auth.sessionStatus).toBe('authenticated')
    expect(auth.validatedSession?.accessToken).toBe('tok-b')
    expect(useSteamBindingStore().account?.steam_id).toBe('76561198000000002')
  })

  it('handleUnauthorizedSession 忽略陈旧 token，重复清理只触发一次信号', async () => {
    seedSession(fakeWindow.localStorage, sessionOf('tok-a'))
    vi.spyOn(authApi, 'me').mockResolvedValue(userOf('alice'))
    const auth = useAuthStore()
    await auth.restore()
    auth.handleUnauthorizedSession('tok-old')
    expect(auth.sessionStatus).toBe('authenticated')
    expect(auth.unauthorizedSignal).toBe(0)
    auth.handleUnauthorizedSession('tok-a')
    expect(auth.sessionStatus).toBe('anonymous')
    expect(auth.unauthorizedSignal).toBe(1)
    auth.handleUnauthorizedSession('tok-a')
    expect(auth.unauthorizedSignal).toBe(1)
    expect(fakeWindow.localStorage.getItem(KEYS.token)).toBeNull()
  })

  it('validating 期间 validatedSession 为 null，/auth/me 或 login 成功后才激活', async () => {
    seedSession(fakeWindow.localStorage, sessionOf('tok-a'))
    const meA = deferred<UserResponse>()
    vi.spyOn(authApi, 'me').mockReturnValueOnce(meA.promise)
    const auth = useAuthStore()
    expect(auth.sessionStatus).toBe('validating')
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.validatedSession).toBeNull()
    expect(auth.sessionKey).toBeNull()
    expect(auth.restored).toBe(false)
    const task = auth.restore()
    meA.resolve(userOf('alice'))
    await task
    expect(auth.sessionStatus).toBe('authenticated')
    expect(auth.validatedSession?.accessToken).toBe('tok-a')
    expect(auth.sessionKey).toBe('tok-a')
    expect(auth.restored).toBe(true)

    setActivePinia(createPinia())
    fakeWindow.localStorage.seed({})
    vi.spyOn(authApi, 'login').mockResolvedValue({ access_token: 'tok-new', token_type: 'bearer', expires_at: future })
    const meNew = deferred<UserResponse>()
    vi.spyOn(authApi, 'me').mockReturnValueOnce(meNew.promise)
    const fresh = useAuthStore()
    expect(fresh.sessionStatus).toBe('anonymous')
    const loginTask = fresh.login('bob', 'secret', true)
    await flush()
    expect(fresh.session?.accessToken).toBe('tok-new')
    expect(fresh.validatedSession).toBeNull()
    meNew.resolve(userOf('bob', '76561198000000002'))
    await loginTask
    expect(fresh.sessionStatus).toBe('authenticated')
    expect(fresh.validatedSession?.accessToken).toBe('tok-new')
  })

  it('校验期间 401 由 epoch/会话清理，迟到的旧 401 不影响新账号', async () => {
    seedSession(fakeWindow.localStorage, sessionOf('tok-a'))
    const meA = deferred<UserResponse>()
    vi.spyOn(authApi, 'me').mockReturnValueOnce(meA.promise)
    const auth = useAuthStore()
    const restoreTask = auth.restore()
    meA.reject(new ApiError('登录状态已失效，请重新登录。', 401))
    await restoreTask
    expect(auth.sessionStatus).toBe('anonymous')
    expect(auth.restored).toBe(true)
    expect(fakeWindow.localStorage.getItem(KEYS.token)).toBeNull()

    setActivePinia(createPinia())
    seedSession(fakeWindow.localStorage, sessionOf('tok-b'))
    vi.spyOn(authApi, 'me').mockResolvedValue(userOf('bob'))
    const nextAuth = useAuthStore()
    await nextAuth.restore()
    nextAuth.handleUnauthorizedSession('tok-a')
    expect(nextAuth.sessionStatus).toBe('authenticated')
    expect(nextAuth.sessionKey).toBe('tok-b')
  })
})
