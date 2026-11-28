import { defineStore } from 'pinia'
import { ref } from 'vue'

import { fetchFeatures, type FeatureFlags } from '@/api/features'
import { ApiError } from '@/api/http'

export type FeatureKey = 'game_shop' | 'community_rewards'
export type FeatureStatus = 'idle' | 'loading' | 'ready' | 'error'

const DEFAULT_FLAGS: FeatureFlags = {
  game_shop: false,
  community_rewards: false,
}

/**
 * 公开功能开关的唯一来源。
 * 默认关闭、读取失败按关闭处理；load() 并发合并，force 忽略进行中的请求。
 */
export const useFeaturesStore = defineStore('features', () => {
  const status = ref<FeatureStatus>('idle')
  const features = ref<FeatureFlags>({ ...DEFAULT_FLAGS })
  const error = ref('')

  let loadPromise: Promise<void> | null = null
  let generation = 0

  function enabled(key: FeatureKey): boolean {
    return features.value[key] === true
  }

  async function run(myGeneration: number): Promise<void> {
    status.value = 'loading'
    error.value = ''

    try {
      const data = await fetchFeatures()
      if (myGeneration !== generation) return
      const next = data?.features
      features.value = {
        game_shop: next?.game_shop === true,
        community_rewards: next?.community_rewards === true,
      }
      status.value = 'ready'
    } catch (caught) {
      if (myGeneration !== generation) return
      // 读取失败按关闭处理，保留「重新检查」入口。
      features.value = { ...DEFAULT_FLAGS }
      error.value =
        caught instanceof ApiError ? caught.message : '读取功能开关失败，请稍后重试。'
      status.value = 'error'
    }
  }

  function load(force = false): Promise<void> {
    if (loadPromise && !force) return loadPromise

    const myGeneration = ++generation
    const task = run(myGeneration)
    loadPromise = task
    void task.finally(() => {
      if (loadPromise === task) loadPromise = null
    })
    return task
  }

  return { status, features, error, load, enabled }
})
