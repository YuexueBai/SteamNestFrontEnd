import { defineStore } from 'pinia'
import { ref } from 'vue'

import { ApiError } from '@/api/http'
import { bindSteamAccount, fetchSteamBinding, unbindSteamAccount } from '@/api/steam'
import { useAuthStore } from '@/stores/auth'
import type { SteamAccount, SteamBindingStatus } from '@/types/steam'

const GENERIC_LOAD_ERROR = '读取绑定状态失败，请稍后重试。'
const SESSION_EXPIRED = '登录状态已失效，请重新登录。'

/**
 * 绑定状态的唯一事实来源。
 * load() 并发合并；error 不会降级成 unbound，避免支付入口误开绑定流程。
 */
export const useSteamBindingStore = defineStore('steamBinding', () => {
  const status = ref<SteamBindingStatus>('idle')
  const account = ref<SteamAccount | null>(null)
  const error = ref('')
  /** 递增信号：任意绑定请求返回 401 时由宿主打开登录（clear 不重置它）。 */
  const authRequired = ref(0)

  const auth = useAuthStore()

  let loadPromise: Promise<void> | null = null
  let generation = 0

  function accessToken(): string | null {
    return auth.session?.accessToken ?? null
  }

  function setBound(next: SteamAccount): void {
    account.value = next
    status.value = 'bound'
    error.value = ''
  }

  function setUnbound(): void {
    account.value = null
    status.value = 'unbound'
    error.value = ''
  }

  function clear(): void {
    generation += 1
    loadPromise = null
    account.value = null
    status.value = 'idle'
    error.value = ''
  }

  function markAuthRequired(): void {
    authRequired.value += 1
  }

  async function runLoad(myGeneration: number): Promise<void> {
    const token = accessToken()
    if (!token) {
      clear()
      return
    }

    status.value = 'loading'
    error.value = ''

    try {
      const data = await fetchSteamBinding(token)
      if (myGeneration !== generation) return
      account.value = data.bound ? data.steam_account : null
      status.value = data.bound ? 'bound' : 'unbound'
    } catch (caught) {
      if (myGeneration !== generation) return
      if (caught instanceof ApiError && caught.status === 401) {
        auth.clearSession()
        clear()
        markAuthRequired()
        return
      }
      // 保留旧 account；错误态由页面显示并重试，不当作未绑定。
      error.value = caught instanceof ApiError ? caught.message : GENERIC_LOAD_ERROR
      status.value = 'error'
    }
  }

  function load(force = false): Promise<void> {
    if (loadPromise && !force) return loadPromise

    const myGeneration = ++generation
    const task = runLoad(myGeneration)
    loadPromise = task
    void task.finally(() => {
      if (loadPromise === task) loadPromise = null
    })
    return task
  }

  async function bind(steamId: string): Promise<SteamAccount> {
    const token = accessToken()
    if (!token) {
      clear()
      throw new ApiError(SESSION_EXPIRED, 401)
    }

    try {
      const next = await bindSteamAccount(token, steamId)
      setBound(next)
      return next
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        auth.clearSession()
        clear()
        markAuthRequired()
      } else if (caught instanceof ApiError && caught.status === 409) {
        // 409「当前账号已绑定」时刷新真实状态，再把错误交给调用方。
        await load(true)
      }
      throw caught
    }
  }

  async function unbind(): Promise<void> {
    const token = accessToken()
    if (!token) {
      clear()
      throw new ApiError(SESSION_EXPIRED, 401)
    }

    try {
      await unbindSteamAccount(token)
      setUnbound()
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        auth.clearSession()
        clear()
        markAuthRequired()
      }
      // 失败保留已绑定状态，由调用方就地展示错误。
      throw caught
    }
  }

  return {
    status,
    account,
    error,
    authRequired,
    load,
    bind,
    unbind,
    setBound,
    setUnbound,
    clear,
  }
})
