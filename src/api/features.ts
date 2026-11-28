import { apiRequest } from './http'

/** 公开功能开关；读取失败时由 store 按关闭处理。 */
export interface FeatureFlags {
  game_shop: boolean
  community_rewards: boolean
}

export interface FeaturesResponse {
  features: FeatureFlags
}

export function fetchFeatures(): Promise<FeaturesResponse> {
  return apiRequest<FeaturesResponse>('/features')
}
