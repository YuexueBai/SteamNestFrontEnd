import { defineStore } from 'pinia'
import { ref, watch } from 'vue'

import { ApiError } from '@/api/http'
import { fetchSteamFriends } from '@/api/steam'
import { useAuthStore } from '@/stores/auth'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { SteamFriend } from '@/types/steam'

export type SteamFriendsStatus = 'idle' | 'loading' | 'ready' | 'error'

const GENERIC_ERROR = '读取 Steam 好友列表失败，请稍后重试。'

/**
 * 好友缓存的唯一来源：库存礼物的收礼人选择与后续好友页共用。
 * 401 交由调用方（gate.handleUnauthorized）处理，本 store 只抛出。
 */
export const useSteamFriendsStore = defineStore('steamFriends', () => {
  const items = ref<SteamFriend[]>([])
  const syncedAt = ref<string | null>(null)
  const source = ref<'steam' | 'cache'>('cache')
  const status = ref<SteamFriendsStatus>('idle')
  const error = ref('')

  const auth = useAuthStore()
  const binding = useSteamBindingStore()

  let loadPromise: Promise<void> | null = null
  let generation = 0

  function clear(): void {
    generation += 1
    loadPromise = null
    items.value = []
    syncedAt.value = null
    source.value = 'cache'
    status.value = 'idle'
    error.value = ''
  }

  async function run(myGeneration: number, refresh: boolean): Promise<void> {
    const token = auth.session?.accessToken
    if (!token) {
      clear()
      return
    }

    status.value = 'loading'
    error.value = ''

    try {
      const data = await fetchSteamFriends(token, refresh)
      if (myGeneration !== generation) return
      items.value = data.friends
      source.value = data.source
      syncedAt.value = data.syncedAt ?? new Date().toISOString()
      status.value = 'ready'
    } catch (caught) {
      if (myGeneration !== generation) return
      if (caught instanceof ApiError && caught.status === 401) {
        // 让调用方走 gate.handleUnauthorized()；这里只清空自己的缓存。
        items.value = []
        syncedAt.value = null
        status.value = 'idle'
        throw caught
      }
      error.value = caught instanceof ApiError ? caught.message : GENERIC_ERROR
      status.value = 'error'
    }
  }

  function load(refresh = false): Promise<void> {
    if (!auth.isAuthenticated) {
      clear()
      return Promise.resolve()
    }
    if (loadPromise && !refresh) return loadPromise

    const myGeneration = ++generation
    const task = run(myGeneration, refresh)
    loadPromise = task
    void task.finally(() => {
      if (loadPromise === task) loadPromise = null
    })
    return task
  }

  function refresh(): Promise<void> {
    return load(true)
  }

  // 退出登录、解绑时清空好友缓存；解绑由后端一并清除服务端缓存。
  watch(
    () => auth.isAuthenticated,
    (authenticated) => {
      if (!authenticated) clear()
    },
  )
  watch(
    () => binding.status,
    (value) => {
      if (value === 'unbound' || value === 'idle') clear()
    },
  )

  return { items, syncedAt, source, status, error, load, refresh, clear }
})
