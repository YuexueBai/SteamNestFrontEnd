import { defineStore } from 'pinia'
import { ref } from 'vue'

import {
  AWARD_IMAGE_BASE,
  AWARD_IMAGE_VERSION_FALLBACK,
} from '@/utils/awards'

export interface AwardMediaManifest {
  icon_version?: string
  avatar_version?: string
  generated_at?: string
  count?: number
  providers?: Record<string, string>
}

/**
 * 每个会话读取一次 `/awards-media/current.json`。
 * 失败时保留构建期 `VITE_AWARD_IMAGE_VERSION`；服务账号没有构建期映射，
 * 由组件回退到 `provider.avatar_url` 再回退首字母。
 */
export const useAwardAssetsStore = defineStore('awardAssets', () => {
  const iconVersion = ref(AWARD_IMAGE_VERSION_FALLBACK)
  const avatarVersion = ref('')
  const generatedAt = ref('')
  const providers = ref<Record<string, string>>({})
  const loaded = ref(false)
  const failed = ref(false)

  let loadPromise: Promise<void> | null = null

  function sanitizeProviders(value: unknown): Record<string, string> {
    if (!value || typeof value !== 'object') return {}
    const next: Record<string, string> = {}
    for (const [steamId, path] of Object.entries(value as Record<string, unknown>)) {
      if (
        typeof path === 'string' &&
        /^avatars\/providers\/[A-Za-z0-9._-]+$/.test(path)
      ) {
        next[steamId] = path
      }
    }
    return next
  }

  async function runLoad(): Promise<void> {
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 3000)
    try {
      const response = await fetch(`${AWARD_IMAGE_BASE}/current.json`, {
        cache: 'no-cache',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const data = (await response.json()) as AwardMediaManifest
      iconVersion.value = data.icon_version || AWARD_IMAGE_VERSION_FALLBACK
      avatarVersion.value = data.avatar_version || ''
      generatedAt.value = data.generated_at || ''
      providers.value = sanitizeProviders(data.providers)
    } catch {
      // 构建期版本号已是 iconVersion 的初始值；头像回退由组件负责。
      failed.value = true
    } finally {
      window.clearTimeout(timer)
      loaded.value = true
    }
  }

  function ensureLoaded(): Promise<void> {
    if (!loadPromise) {
      loadPromise = runLoad()
    }
    return loadPromise
  }

  return {
    iconVersion,
    avatarVersion,
    generatedAt,
    providers,
    loaded,
    failed,
    ensureLoaded,
  }
})
