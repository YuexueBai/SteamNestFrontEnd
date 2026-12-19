import { defineStore } from 'pinia'
import { ref } from 'vue'

import { ApiError, apiErrorCode } from '@/api/http'
import { fetchSteamOwnedGames } from '@/api/steam'
import { useAuthStore } from '@/stores/auth'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { ListStatus } from '@/types/games'

const GENERIC_LOAD_ERROR = '读取公开游戏库存失败，请稍后重试。'
const EMPTY_APP_IDS: ReadonlySet<number> = new Set()

/**
 * 当前访问周期内的用户公开 Steam 游戏库存（仅保留在内存，不落本地持久化缓存）。
 * public=false 时绝不推断“未拥有”，后续按需走单条 Steam 结账核验。
 */
export const useSteamLibraryStore = defineStore('steamLibrary', () => {
  const auth = useAuthStore()
  const binding = useSteamBindingStore()
  const status = ref<ListStatus>('idle')
  const steamId = ref<string | null>(null)
  const isPublic = ref(false)
  const ownedAppIds = ref<ReadonlySet<number>>(EMPTY_APP_IDS)
  const snapshotId = ref<string | null>(null)
  const error = ref('')
  let generation = 0
  let active: { key: string; promise: Promise<void> } | null = null

  function clear(): void {
    generation += 1
    active = null
    status.value = 'idle'
    steamId.value = null
    isPublic.value = false
    ownedAppIds.value = EMPTY_APP_IDS
    snapshotId.value = null
    error.value = ''
  }

  async function runLoad(token: string, targetSteamId: string, myGeneration: number, myEpoch: number): Promise<void> {
    status.value = 'loading'
    error.value = ''
    try {
      const data = await fetchSteamOwnedGames(token)
      if (myGeneration !== generation || myEpoch !== auth.sessionEpoch || binding.account?.steam_id !== targetSteamId) return
      steamId.value = data.steam_id
      isPublic.value = Boolean(data.public)
      ownedAppIds.value = data.public ? new Set(data.app_ids) : EMPTY_APP_IDS
      snapshotId.value = data.snapshot_id ?? null
      status.value = 'ready'
      error.value = ''
    } catch (caught) {
      if (myGeneration !== generation || myEpoch !== auth.sessionEpoch) return
      if (caught instanceof ApiError && caught.status === 401) {
        clear()
        auth.handleUnauthorizedSession(token)
        return
      }
      if (caught instanceof ApiError && caught.status === 409 && apiErrorCode(caught.payload) === 'steam_not_bound') {
        clear()
        return
      }
      steamId.value = targetSteamId
      isPublic.value = false
      ownedAppIds.value = EMPTY_APP_IDS
      snapshotId.value = null
      error.value = caught instanceof ApiError ? caught.message : GENERIC_LOAD_ERROR
      status.value = 'error'
    }
  }

  function load(force = false): Promise<void> {
    const token = auth.validatedSession?.accessToken ?? null
    const targetSteamId = binding.status === 'bound' ? (binding.account?.steam_id ?? null) : null
    if (!token || !targetSteamId) {
      clear()
      return Promise.resolve()
    }
    const key = `${auth.sessionEpoch}:${targetSteamId}`
    if (!force) {
      if (status.value === 'ready' && steamId.value === targetSteamId) return Promise.resolve()
      if (active && active.key === key) return active.promise
    }
    const myGeneration = ++generation
    const myEpoch = auth.sessionEpoch
    const promise = runLoad(token, targetSteamId, myGeneration, myEpoch)
    active = { key, promise }
    void promise.finally(() => {
      if (active?.promise === promise) active = null
    })
    return promise
  }

  function ensureLoaded(): Promise<void> {
    return load(false)
  }

  return { status, steamId, isPublic, ownedAppIds, snapshotId, error, load, ensureLoaded, clear }
})
