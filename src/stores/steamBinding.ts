import { defineStore } from 'pinia'
import { ref } from 'vue'

import { ApiError } from '@/api/http'
import { bindSteamAccount, fetchSteamBinding, unbindSteamAccount } from '@/api/steam'
import { useAuthStore } from '@/stores/auth'
import type { SteamAccount, SteamBindingStatus } from '@/types/steam'

const GENERIC_LOAD_ERROR = '读取绑定状态失败，请稍后重试。'
const SESSION_EXPIRED = '登录状态已失效，请重新登录。'
/**
 * 绑定状态的唯一事实来源；error 不会降级成 unbound，避免支付入口误开绑定流程。
 */
export const useSteamBindingStore = defineStore('steamBinding', () => {
  const status = ref<SteamBindingStatus>('idle')
  const account = ref<SteamAccount | null>(null)
  const error = ref('')
  const auth = useAuthStore()
  let loadPromise: Promise<void> | null = null
  let generation = 0
  function accessToken(): string | null { return auth.validatedSession?.accessToken ?? null }
  /** 任何新状态写入都以代次作废在途请求，旧响应不得覆盖更新的绑定事实。 */
  function invalidateInFlight(): number {
    generation += 1
    loadPromise = null
    return generation
  }
  function applyBound(next: SteamAccount): void {
    account.value = next
    status.value = 'bound'
    error.value = ''
  }
  function applyUnbound(): void {
    account.value = null
    status.value = 'unbound'
    error.value = ''
  }
  function setBound(next: SteamAccount): void {
    invalidateInFlight()
    applyBound(next)
  }
  function setUnbound(): void {
    invalidateInFlight()
    applyUnbound()
  }
  function clear(): void {
    invalidateInFlight()
    account.value = null
    status.value = 'idle'
    error.value = ''
  }
  async function runLoad(token: string, myGeneration: number): Promise<void> {
    status.value = 'loading'
    error.value = ''
    try {
      const data = await fetchSteamBinding(token)
      if (myGeneration !== generation) return
      account.value = data.bound ? data.steam_account : null
      status.value = data.bound ? 'bound' : 'unbound'
    } catch (caught) {
      if (myGeneration !== generation) return
      if (caught instanceof ApiError && caught.status === 401) return void (clear())
      // 保留旧 account；错误态由页面显示并重试，不当作未绑定。
      error.value = caught instanceof ApiError ? caught.message : GENERIC_LOAD_ERROR
      status.value = 'error'
    }
  }
  function load(force = false): Promise<void> {
    const token = accessToken()
    if (!token) {
      clear()
      return Promise.resolve()
    }
    if (loadPromise && !force) return loadPromise
    const myGeneration = invalidateInFlight()
    const task = runLoad(token, myGeneration)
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
    const myGeneration = invalidateInFlight()
    try {
      const next = await bindSteamAccount(token, steamId)
      if (myGeneration === generation) applyBound(next)
      return next
    } catch (caught) {
      if (myGeneration === generation) {
        if (caught instanceof ApiError && caught.status === 401) clear()
        else if (caught instanceof ApiError && caught.status === 409) {
          // 409「当前账号已绑定」时刷新真实状态，再把错误交给调用方。
          await load(true)
        }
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
    const myGeneration = invalidateInFlight()
    try {
      await unbindSteamAccount(token)
      if (myGeneration === generation) applyUnbound()
    } catch (caught) {
      if (myGeneration === generation && caught instanceof ApiError && caught.status === 401) clear()
      throw caught
    }
  }
  return { status, account, error, load, bind, unbind, setBound, setUnbound, clear }
})
