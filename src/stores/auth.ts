import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { login as loginRequest, logout as logoutRequest, me as meRequest, register as registerRequest } from '@/api/auth'
import { ApiError } from '@/api/http'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { AuthSession } from '@/types/auth'
import type { SteamAccount } from '@/types/steam'

/** 沿用旧前端的键名，保证与 vanilla 版本互通。 */
const STORAGE_KEYS = { token: 'steamnest.token', username: 'steamnest.username', expiresAt: 'steamnest.expiresAt' } as const
const STORAGE_KEY_LIST = Object.values(STORAGE_KEYS)
type StorageKind = 'local' | 'session'
export type SessionStatus = 'anonymous' | 'validating' | 'authenticated'
function storageOf(kind: StorageKind): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return kind === 'local' ? window.localStorage : window.sessionStorage
  } catch {
    return null
  }
}
function readFrom(kind: StorageKind): AuthSession | null {
  const storage = storageOf(kind)
  if (!storage) return null
  const accessToken = storage.getItem(STORAGE_KEYS.token)
  if (!accessToken) return null
  return {
    accessToken, username: storage.getItem(STORAGE_KEYS.username) ?? '',
    expiresAt: storage.getItem(STORAGE_KEYS.expiresAt) ?? '',
  }
}
function readStoredSession(): { session: AuthSession; kind: StorageKind } | null {
  // 启动恢复顺序：sessionStorage → localStorage。
  const fromSession = readFrom('session')
  if (fromSession) return { session: fromSession, kind: 'session' }
  const fromLocal = readFrom('local')
  return fromLocal ? { session: fromLocal, kind: 'local' } : null
}
function removeIfPresent(storage: Storage, key: string): void {
  // 只在键确实存在时 removeItem，避免制造无意义的跨标签 StorageEvent。
  if (storage.getItem(key) !== null) storage.removeItem(key)
}
function setIfDifferent(storage: Storage, key: string, value: string): void {
  if (storage.getItem(key) !== value) storage.setItem(key, value)
}
function clearScope(kind: StorageKind): void {
  const storage = storageOf(kind)
  if (!storage) return
  for (const key of STORAGE_KEY_LIST) removeIfPresent(storage, key)
}
function clearStoredSession(): void {
  clearScope('local')
  clearScope('session')
}
function writeStoredSession(session: AuthSession, remember: boolean): void {
  const targetKind: StorageKind = remember ? 'local' : 'session'
  // 只清另一种存储域，绝不先清再写目标域——那样会向其他标签页广播一次伪登出。
  clearScope(remember ? 'session' : 'local')
  const storage = storageOf(targetKind)
  if (!storage) return
  // 附属字段先写、token 最后写：其他标签页只监听 token 键，事件到达时 username / expiresAt 已是最终值。
  setIfDifferent(storage, STORAGE_KEYS.username, session.username)
  if (session.expiresAt) setIfDifferent(storage, STORAGE_KEYS.expiresAt, session.expiresAt)
  else removeIfPresent(storage, STORAGE_KEYS.expiresAt)
  setIfDifferent(storage, STORAGE_KEYS.token, session.accessToken)
}
function isExpired(expiresAt: string): boolean {
  if (!expiresAt) return false
  const timestamp = Date.parse(expiresAt)
  return Number.isFinite(timestamp) && timestamp <= Date.now()
}
/** 同步水合：本地有未过期 Token 时按已登录渲染占位，但必须等 GET /auth/me 校验后才能发受保护请求。 */
function hydrateSession(): AuthSession | null {
  const stored = readStoredSession()
  if (!stored) return null
  if (isExpired(stored.session.expiresAt)) {
    clearStoredSession()
    return null
  }
  return stored.session
}
function syncBindingFromUser(user: { steam_account?: SteamAccount | null }): void {
  if (!('steam_account' in user)) return
  const steamBinding = useSteamBindingStore()
  if (user.steam_account) steamBinding.setBound(user.steam_account)
  else steamBinding.setUnbound()
}
export const useAuthStore = defineStore('auth', () => {
  const hydrated = hydrateSession()
  const session = ref<AuthSession | null>(hydrated)
  const sessionStatus = ref<SessionStatus>(hydrated ? 'validating' : 'anonymous')
  const restored = ref(hydrated === null)
  const unauthorizedSignal = ref(0)
  const sessionEpoch = ref(0)
  const isAuthenticated = computed(() => session.value !== null)
  /** 只有通过登录或 GET /auth/me 校验的会话才可用于受保护接口与账号级状态加载。 */
  const validatedSession = computed(() => (sessionStatus.value === 'authenticated' ? session.value : null))
  const sessionKey = computed(() => validatedSession.value?.accessToken ?? null)
  let epoch = 0
  let restorePromise: Promise<void> | null = null
  let crossTabBound = false
  function advanceEpoch(): number {
    epoch += 1
    sessionEpoch.value = epoch
    return epoch
  }
  function resetBindingState(): void {
    useSteamBindingStore().clear()
  }
  function dropToAnonymous(options: { clearStorage: boolean }): void {
    advanceEpoch()
    restorePromise = null
    if (options.clearStorage) clearStoredSession()
    session.value = null
    sessionStatus.value = 'anonymous'
    restored.value = true
    resetBindingState()
  }
  function trackRestore(task: Promise<void>): Promise<void> {
    restorePromise = task
    void task.finally(() => {
      if (restorePromise === task) restorePromise = null
    })
    return task
  }
  async function validateSession(myEpoch: number, target: AuthSession, kind: StorageKind): Promise<void> {
    if (session.value?.accessToken !== target.accessToken || sessionStatus.value === 'anonymous') {
      session.value = target
      sessionStatus.value = 'validating'
    }
    try {
      const user = await meRequest(target.accessToken)
      if (myEpoch !== epoch) return
      if (session.value?.accessToken !== target.accessToken) return
      const next: AuthSession = { ...target, username: user.username, email: user.email ?? null, emailVerifiedAt: user.email_verified_at ?? null }
      // 校验结果未变化时 writeStoredSession 不发任何写操作，桌面多标签页不会互相触发事件。
      writeStoredSession(next, kind === 'local')
      session.value = next
      syncBindingFromUser(user)
      sessionStatus.value = 'authenticated'
    } catch (error) {
      if (myEpoch !== epoch) return
      if (session.value?.accessToken !== target.accessToken) return
      if (error instanceof ApiError && error.status === 401) {
        clearStoredSession()
        session.value = null
        sessionStatus.value = 'anonymous'
        resetBindingState()
      } else {
        // 服务暂时不可用不代表凭证已失效：保留本地会话，后续若真被吊销由统一 401 钩子清理。
        session.value = target
        sessionStatus.value = 'authenticated'
      }
    } finally {
      if (myEpoch === epoch) restored.value = true
    }
  }
  async function runRestore(myEpoch: number): Promise<void> {
    const stored = readStoredSession()
    if (!stored) {
      if (myEpoch === epoch) {
        session.value = null
        sessionStatus.value = 'anonymous'
        restored.value = true
        resetBindingState()
      }
      return
    }
    const { session: storedSession, kind } = stored
    if (isExpired(storedSession.expiresAt)) {
      if (myEpoch === epoch) {
        clearStoredSession()
        session.value = null
        sessionStatus.value = 'anonymous'
        restored.value = true
        resetBindingState()
      }
      return
    }
    await validateSession(myEpoch, storedSession, kind)
  }
  function adoptExternalSession(next: AuthSession): void {
    advanceEpoch()
    restorePromise = null
    resetBindingState()
    session.value = next
    sessionStatus.value = 'validating'
    restored.value = false
    const myEpoch = epoch
    // 跨标签写入的 token 直接交给 /auth/me 裁决，避免本地时钟/写入顺序造成误清除。
    void trackRestore(validateSession(myEpoch, next, 'local'))
  }
  function syncMetadataFrom(stored: AuthSession): void {
    const current = session.value
    if (!current || current.accessToken !== stored.accessToken) return
    if (current.username === stored.username && current.expiresAt === stored.expiresAt) return
    session.value = { ...current, username: stored.username, expiresAt: stored.expiresAt }
  }
  async function login(username: string, password: string, remember: boolean): Promise<AuthSession> {
    const data = await loginRequest(username, password)
    const next: AuthSession = { accessToken: data.access_token, username, expiresAt: data.expires_at }
    advanceEpoch()
    restorePromise = null
    // 切换账号时先清掉上一位用户的绑定状态，防止残留 UI/门控沿用旧结果。
    resetBindingState()
    writeStoredSession(next, remember)
    session.value = next
    sessionStatus.value = 'validating'
    restored.value = false
    const myEpoch = epoch
    try {
      // 等待 /auth/me 同步 email 与 steam_account，避免与 AppShell 的 /steam/binding 重复请求竞态。
      const user = await meRequest(next.accessToken)
      if (myEpoch !== epoch) throw new ApiError('登录状态已变更，请重新登录。', 401)
      const merged: AuthSession = { ...next, username: user.username, email: user.email ?? null, emailVerifiedAt: user.email_verified_at ?? null }
      writeStoredSession(merged, remember)
      session.value = merged
      syncBindingFromUser(user)
      sessionStatus.value = 'authenticated'
      restored.value = true
      return merged
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        if (session.value?.accessToken === next.accessToken) handleUnauthorizedSession(next.accessToken)
        throw error
      }
      if (myEpoch !== epoch) throw error
      // 顺带同步失败不代表登录失败：保留刚签发的 token，绑定状态交给 AppShell 兜底加载。
      session.value = next
      sessionStatus.value = 'authenticated'
      restored.value = true
      return next
    }
  }
  async function register(username: string, password: string, options?: { email?: string; verificationCode?: string }): Promise<void> {
    await registerRequest({ username, password, email: options?.email, verification_code: options?.verificationCode })
  }
  function restore(): Promise<void> {
    if (restored.value) return Promise.resolve()
    if (restorePromise) return restorePromise
    const myEpoch = epoch
    return trackRestore(runRestore(myEpoch))
  }
  async function logout(): Promise<void> {
    const token = session.value?.accessToken ?? readStoredSession()?.session.accessToken ?? null
    // 先失效本地会话与在途恢复任务，再通知后端；后端失败也不影响本地登出。
    dropToAnonymous({ clearStorage: true })
    try {
      if (token) await logoutRequest(token)
    } catch {
      // 后端失败也要清本地。
    }
  }
  function clearSession(): void {
    dropToAnonymous({ clearStorage: true })
  }
  /** 全局 401 处理：清本地凭证并在启动校验完成后通知 AppShell 弹出重新登录框。 */
  function handleUnauthorizedSession(staleToken?: string): void {
    // 不带 token 的直接调用视为当前会话；携带 token 时可丢弃切换账号后迟到的旧请求 401。
    if (staleToken !== undefined && session.value?.accessToken !== staleToken) return
    if (session.value === null && sessionStatus.value === 'anonymous') return
    const shouldSignal = sessionStatus.value === 'authenticated' && restored.value
    dropToAnonymous({ clearStorage: true })
    if (shouldSignal) unauthorizedSignal.value += 1
  }
  function handleStorageEvent(event: StorageEvent): void {
    if (typeof window === 'undefined' || event.storageArea !== window.localStorage) return
    if (event.key !== null && !STORAGE_KEY_LIST.includes(event.key as (typeof STORAGE_KEY_LIST)[number])) return
    // 当前标签页使用 sessionStorage 登录时不因 localStorage 变化而登出或切换。
    if (readFrom('session')) return
    // 以当前存储快照为准：legacy 先 removeItem 再 setItem 时，事件处理时快照里往往已是最终值。
    const stored = readFrom('local')
    const eventToken = event.key === STORAGE_KEYS.token ? event.newValue : null
    const accessToken = stored?.accessToken ?? eventToken
    if (!accessToken) {
      if (session.value !== null || sessionStatus.value !== 'anonymous') dropToAnonymous({ clearStorage: false })
      return
    }
    if (stored && isExpired(stored.expiresAt)) {
      // 非 token 键事件（含 clear）以快照为准直接清理；token 键沿用 /auth/me 裁决，避免 legacy 先写 token 后写 expiresAt 的瞬态误删新会话。
      if (accessToken === session.value?.accessToken || event.key !== STORAGE_KEYS.token) {
        if (session.value !== null || sessionStatus.value !== 'anonymous') dropToAnonymous({ clearStorage: true })
        else clearStoredSession()
        return
      }
    }
    if (stored && accessToken === session.value?.accessToken) {
      syncMetadataFrom(stored)
      return
    }
    if (!stored && accessToken === session.value?.accessToken && sessionStatus.value !== 'anonymous') return
    const next: AuthSession = stored ?? { accessToken, username: '', expiresAt: '' }
    adoptExternalSession(next)
  }
  /** 监听其他同源标签页的登出 / 切换账号事件，即时同步当前页会话。 */
  function setupCrossTabSync(): void {
    if (crossTabBound || typeof window === 'undefined') return
    crossTabBound = true
    window.addEventListener('storage', (event) => {
      handleStorageEvent(event)
    })
  }
  return {
    session, restored, sessionStatus, sessionEpoch, unauthorizedSignal, isAuthenticated, validatedSession, sessionKey,
    login, register, restore, logout, clearSession, handleUnauthorizedSession, setupCrossTabSync,
  }
})
