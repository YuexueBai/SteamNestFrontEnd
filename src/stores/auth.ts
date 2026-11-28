import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import {
  login as loginRequest,
  logout as logoutRequest,
  me as meRequest,
  register as registerRequest,
} from '@/api/auth'
import { ApiError } from '@/api/http'
import type { AuthSession } from '@/types/auth'

/** 沿用旧前端的键名，保证与 vanilla 版本互通。 */
const STORAGE_KEYS = {
  token: 'steamnest.token',
  username: 'steamnest.username',
  expiresAt: 'steamnest.expiresAt',
} as const

type StorageKind = 'local' | 'session'

function storageOf(kind: StorageKind): Storage {
  return kind === 'local' ? window.localStorage : window.sessionStorage
}

function readFrom(kind: StorageKind): AuthSession | null {
  const storage = storageOf(kind)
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
    for (const key of Object.values(STORAGE_KEYS)) {
      storage.removeItem(key)
    }
  }
}

function writeStoredSession(session: AuthSession, remember: boolean): void {
  // 先清掉另一种存储，避免下次启动读到旧 Token。
  clearStoredSession()
  const storage = storageOf(remember ? 'local' : 'session')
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

export const useAuthStore = defineStore('auth', () => {
  const session = ref<AuthSession | null>(null)
  /** 是否已完成启动恢复；false 时宿主不要下「未登录」结论。 */
  const restored = ref(false)
  const isAuthenticated = computed(() => session.value !== null)

  let restorePromise: Promise<void> | null = null

  async function login(username: string, password: string, remember: boolean): Promise<AuthSession> {
    const data = await loginRequest(username, password)
    const next: AuthSession = {
      accessToken: data.access_token,
      username,
      expiresAt: data.expires_at,
    }
    writeStoredSession(next, remember)
    session.value = next
    return next
  }

  async function register(username: string, password: string): Promise<void> {
    await registerRequest(username, password)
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
      restored.value = true
      return
    }

    try {
      const user = await meRequest(storedSession.accessToken)
      const next: AuthSession = { ...storedSession, username: user.username }
      writeStoredSession(next, kind === 'local')
      session.value = next
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        // Token 失效：清理并显示登录卡。
        clearStoredSession()
        session.value = null
      } else {
        // 网络错误等：保留 Token，不误判为未登录。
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

  /** 只清本地会话，不调用后端（用于其他接口返回 401）。 */
  function clearSession(): void {
    clearStoredSession()
    session.value = null
  }

  return { session, restored, isAuthenticated, login, register, restore, logout, clearSession }
})
