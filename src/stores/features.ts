import { defineStore } from 'pinia'

import { fetchFeatures, type FeatureFlags } from '@/api/features'
import { useAsyncResource, type ResourceStatus } from '@/framework'

export type FeatureKey = 'game_shop' | 'community_rewards'
export type FeatureStatus = ResourceStatus

const DEFAULT_FLAGS: FeatureFlags = {
  game_shop: false,
  community_rewards: false,
}

/**
 * 公开功能开关的唯一来源（基于框架层 `useAsyncResource`）。
 * 默认关闭、读取失败按关闭处理；load() 自动并发合并。
 */
export const useFeaturesStore = defineStore('features', () => {
  const resource = useAsyncResource<FeatureFlags>({
    initialValue: { ...DEFAULT_FLAGS },
    fallbackError: '读取功能开关失败，请稍后重试。',
    fetcher: async () => {
      const data = await fetchFeatures()
      const next = data?.features
      return {
        game_shop: next?.game_shop === true,
        community_rewards: next?.community_rewards === true,
      }
    },
    onError: () => {
      resource.data.value = { ...DEFAULT_FLAGS }
    },
  })

  function enabled(key: FeatureKey): boolean {
    return resource.data.value[key] === true
  }

  function load(force = false): Promise<void> {
    return resource.load({ force }).then(() => undefined)
  }

  return {
    status: resource.status,
    features: resource.data,
    error: resource.error,
    load,
    enabled,
  }
})
