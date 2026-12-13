import { defineStore } from 'pinia'
import { ref } from 'vue'

import { AWARD_IMAGE_BASE, AWARD_IMAGE_VERSION_FALLBACK } from '@/utils/awards'
import {
  AVATAR_BASE,
  avatarNameOf,
  avatarUrlOf,
  normalizeAvatarEntries,
  type AvatarEntries,
  type AvatarManifest,
} from '@/utils/avatars'

export interface AwardMediaManifest {
  icon_version?: string
  generated_at?: string
  count?: number
}

/**
 * 每个会话读取一次图标清单（`/awards-media/current.json`）与头像清单
 * （`/avatars/manifest.json`）。两者互相独立：任一失败都不阻塞另一种资源，
 * 组件在缺项时回落到远端 avatar_url，再回落到首字母。
 */
export const useAwardAssetsStore = defineStore('awardAssets', () => {
  const iconVersion = ref(AWARD_IMAGE_VERSION_FALLBACK)
  const providers = ref<AvatarEntries>({})
  const users = ref<AvatarEntries>({})
  const loaded = ref(false)
  const avatarsLoaded = ref(false)

  let loadPromise: Promise<void> | null = null
  let avatarsRefreshPromise: Promise<void> | null = null
  let mediaFetchedOk = false
  let avatarsFetchedOk = false
  let lastFailedAttemptAt = 0

  const RETRY_COOLDOWN_MS = 15_000

  async function fetchJson(url: string): Promise<unknown | null> {
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 3000)
    try {
      const response = await fetch(url, {
        cache: 'no-cache',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return (await response.json()) as unknown
    } catch {
      return null
    } finally {
      window.clearTimeout(timer)
    }
  }

  async function loadMedia(): Promise<void> {
    const data = (await fetchJson(`${AWARD_IMAGE_BASE}/current.json`)) as AwardMediaManifest | null
    if (data && typeof data === 'object') {
      iconVersion.value = data.icon_version || AWARD_IMAGE_VERSION_FALLBACK
      mediaFetchedOk = true
    }
    loaded.value = true
  }

  async function loadAvatars(): Promise<void> {
    const data = (await fetchJson(`${AVATAR_BASE}/manifest.json`)) as AvatarManifest | null
    if (data && typeof data === 'object') {
      providers.value = normalizeAvatarEntries(data.providers)
      users.value = normalizeAvatarEntries(data.users)
      avatarsFetchedOk = true
    }
    avatarsLoaded.value = true
  }

  function ensureLoaded(): Promise<void> {
    if (mediaFetchedOk && avatarsFetchedOk) return Promise.resolve()
    if (loadPromise) return loadPromise
    if (lastFailedAttemptAt > 0 && Date.now() - lastFailedAttemptAt < RETRY_COOLDOWN_MS) {
      return Promise.resolve()
    }
    const tasks: Promise<void>[] = []
    if (!mediaFetchedOk) tasks.push(loadMedia())
    if (!avatarsFetchedOk) tasks.push(loadAvatars())
    const task = Promise.all(tasks)
      .then(() => {
        if (!mediaFetchedOk || !avatarsFetchedOk) {
          lastFailedAttemptAt = Date.now()
        }
      })
      .finally(() => {
        if (loadPromise === task) loadPromise = null
      })
    loadPromise = task
    return task
  }

  /** 个人化 offer 到达后，后端会写入用户头像与名称；并发补拉自动合并为一次请求。 */
  function refreshAvatars(): Promise<void> {
    if (avatarsRefreshPromise) return avatarsRefreshPromise
    const task = loadAvatars()
    avatarsRefreshPromise = task
    void task.finally(() => {
      if (avatarsRefreshPromise === task) avatarsRefreshPromise = null
    })
    return task
  }

  function providerAvatar(steamId: string | null | undefined): string {
    return avatarUrlOf(providers.value, steamId)
  }

  function providerName(steamId: string | null | undefined): string {
    return avatarNameOf(providers.value, steamId)
  }

  function userAvatar(steamId: string | null | undefined): string {
    return avatarUrlOf(users.value, steamId)
  }

  function userName(steamId: string | null | undefined): string {
    return avatarNameOf(users.value, steamId)
  }

  return {
    iconVersion,
    providers,
    users,
    loaded,
    avatarsLoaded,
    ensureLoaded,
    refreshAvatars,
    providerAvatar,
    providerName,
    userAvatar,
    userName,
  }
})
