import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import {
  login as loginRequest,
  logout as logoutRequest,
  me as meRequest,
  register as registerRequest,
} from '@/api/auth'
import { ApiError } from '@/api/http'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { AuthSession } from '@/types/auth'

/** 沿用旧前端的键名，保证与 vanilla 版本互通。 */
const STORAGE_KEYS = {
  token: 'steamnest.token',
  username: 'steamnest.username',
  expiresAt: 'steamnest.expiresAt',
} as const

type StorageKind = 'local' | 'session'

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
    accessToken,
    username: storage.getItem(STORAGE_KEYS.username) ?? '',
    expiresAt: storage.getItem(STORAGE_KEYS.expiresAt) ?? '',
  }
}

function readStoredSession(): { session: AuthSession; kind: StorageKind } | null {
  // 启动恢复顺序：sessionStorage → localStorage。
  const fromSession = readFrom('session')
  if (fromSession) return { session: fromSession, kind: 'session' }
  const fromLocal = readFrom('local')
  if (fromLocal) return { session: fromLocal, kind: 'local' }
  return null
}

function clearStoredSession(): void {
  for (const kind of ['local', 'session'] as const) {
    const storage = storageOf(kind)
    if (!storage) continue
    for (const key of Object.values(STORAGE_KEYS)) {
      storage.removeItem(key)
    }
  }
}

function writeStoredSession(session: AuthSession, remember: boolean): void {
  // 先清掉另一种存储，避免下次启动读到旧 Token。
  clearStoredSession()
  const storage = storageOf(remember ? 'local' : 'session')
  if (!storage) return
  storage.setItem(STORAGE_KEYS.token, session.accessToken)
  storage.setItem(STORAGE_KEYS.username, session.username)
  if (session.expiresAt) {
    storage.setItem(STORAGE_KEYS.expiresAt, session.expiresAt)
  }
}

function isExpired(expiresAt: string): boolean {
  if (!expiresAt) return false
  const timestamp = Date.parse(expiresAt)
  return Number.isFinite(timestamp) && timestamp <= Date.now()
}

/** 同步水合：本地有未过期 Token 时立即按已登录渲染，随后由 GET /auth/me 校验。 */
function hydrateSession(): AuthSession | null {
  const stored = readStoredSession()
  if (!stored) return null
  if (isExpired(stored.session.expiresAt)) {
    clearStoredSession()
    return null
  }
  return stored.session
}

export const useAuthStore = defineStore('auth', () => {
  const session = ref<AuthSession | null>(hydrateSession())
  /** 是否已完成启动校验；无本地会话时启动即完成。 */
  const restored = ref(session.value === null)
  /** 递增信号：运行中已认证请求收到 401 时触发，由 AppShell 统一拉起重新登录弹窗。 */
  const unauthorizedSignal = ref(0)
  const isAuthenticated = computed(() => session.value !== null)

  let restorePromise: Promise<void> | null = null
  let crossTabBound = false

  async function login(username: string, password: string, remember: boolean): Promise<AuthSession> {
    const data = await loginRequest(username, password)
    const next: AuthSession = {
      accessToken: data.access_token,
      username,
      expiresAt: data.expires_at,
    }
    writeStoredSession(next, remember)
    session.value = next
    restored.value = true
    // 登录后后台补拉一次 /auth/me 同步 email 与 steam_account，不阻塞登录弹窗关闭。
    void meRequest(next.accessToken)
      .then((user) => {
        if (session.value?.accessToken !== next.accessToken) return
        session.value = {
          ...session.value,
          username: user.username,
          email: user.email ?? null,
          emailVerifiedAt: user.email_verified_at ?? null,
        }
        if ('steam_account' in user) {
          const steamBinding = useSteamBindingStore()
          if (user.steam_account) steamBinding.setBound(user.steam_account)
          else steamBinding.setUnbound()
        }
      })
      .catch(() => {
        // 忽略登录后的顺带同步失败，常规接口会兜底加载。
      })
    return next
  }

  async function register(
    username: string,
    password: string,
    options?: { email?: string; verificationCode?: string },
  ): Promise<void> {
    await registerRequest({
      username,
      password,
      email: options?.email,
      verification_code: options?.verificationCode,
    })
  }

  async function runRestore(): Promise<void> {
    const stored = readStoredSession()
    if (!stored) {
      restored.value = true
      return
    }

    const { session: storedSession, kind } = stored
    if (isExpired(storedSession.expiresAt)) {
      clearStoredSession()
      session.value = null
      restored.value = true
      return
    }

    session.value = session.value ?? storedSession

    try {
      const user = await meRequest(storedSession.accessToken)
      if (session.value && session.value.accessToken !== storedSession.accessToken) return
      const next: AuthSession = {
        ...storedSession,
        username: user.username,
        email: user.email ?? null,
        emailVerifiedAt: user.email_verified_at ?? null,
      }
      writeStoredSession(next, kind === 'local')
      session.value = next
      if ('steam_account' in user) {
        const steamBinding = useSteamBindingStore()
        if (user.steam_account) steamBinding.setBound(user.steam_account)
        else steamBinding.setUnbound()
      }
    } catch (error) {
      if (session.value && session.value.accessToken !== storedSession.accessToken) return
      if (error instanceof ApiError && error.status === 401) {
        clearStoredSession()
        session.value = null
      } else {
        session.value = storedSession
      }
    } finally {
      restored.value = true
    }
  }

  function restore(): Promise<void> {
    restorePromise ??= runRestore()
    return restorePromise
  }

  async function logout(): Promise<void> {
    const token = session.value?.accessToken ?? readStoredSession()?.session.accessToken ?? null
    try {
      if (token) {
        await logoutRequest(token)
      }
    } catch {
      // 后端失败也要清本地。
    } finally {
      clearStoredSession()
      session.value = null
    }
  }

  /** 只清本地会话，不弹登录框。 */
  function clearSession(): void {
    clearStoredSession()
    session.value = null
  }

  /** 全局 401 处理：清本地凭证并在启动校验完成后通知 AppShell 弹出重新登录框。 */
  function handleUnauthorizedSession(): void {
    const wasAuthenticated = session.value !== null
    clearStoredSession()
    session.value = null
    if (wasAuthenticated && restored.value) {
      unauthorizedSignal.value += 1
    }
  }

  /** 监听其他同源标签页的登出 / 切换账号事件，即时同步当前页会话。 */
  function setupCrossTabSync(): void {
    if (crossTabBound || typeof window === 'undefined') return
    crossTabBound = true
    window.addEventListener('storage', (event: StorageEvent) => {
      if (event.storageArea !== window.localStorage) return
      if (event.key !== null && event.key !== STORAGE_KEYS.token) return
      // 当前标签页使用 sessionStorage 登录时不因 localStorage 清空而登出。
      if (readFrom('session')) return
      const next = readFrom('local')
      if (!next || isExpired(next.expiresAt)) {
        session.value = null
        return
      }
      if (next.accessToken !== session.value?.accessToken) {
        session.value = next
        restorePromise = null
        void restore()
      }
    })
  }

  return {
    session,
    restored,
    unauthorizedSignal,
    isAuthenticated,
    login,
    register,
    restore,
    logout,
    clearSession,
    handleUnauthorizedSession,
    setupCrossTabSync,
  }
})
