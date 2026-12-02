import { apiRequest } from './http'

import type { AwardOffer, AwardOrder, AwardShowcase } from '@/types/awards'

/** 绑定读取已迁至 api/steam.ts；保留重导出，旧调用方不受影响。 */
export { fetchSteamBinding } from './steam'

/** 公开目录：不需要登录，也不应返回 reserved_points / target / obtained。 */
export function fetchAwardShowcase(): Promise<AwardShowcase> {
  return apiRequest<AwardShowcase>('/steam/awards/catalog')
}

export function fetchAwardOffer(token: string): Promise<AwardOffer> {
  return apiRequest<AwardOffer>('/steam/awards/offer', { token })
}

export function fetchAwardOrders(token: string): Promise<AwardOrder[]> {
  return apiRequest<AwardOrder[]>('/steam/awards/orders', { token })
}

export function fetchAwardOrder(token: string, orderId: number): Promise<AwardOrder> {
  return apiRequest<AwardOrder>(`/steam/awards/orders/${orderId}`, { token })
}

export function createAwardOrder(
  token: string,
  providerSteamId: string,
  reactionids: string[],
): Promise<AwardOrder> {
  return apiRequest<AwardOrder>('/steam/awards/orders', {
    method: 'POST',
    token,
    body: { provider_steam_id: providerSteamId, reactionids },
  })
}

export function payAwardOrder(token: string, orderId: number): Promise<AwardOrder> {
  return apiRequest<AwardOrder>(`/steam/awards/orders/${orderId}/pay`, {
    method: 'POST',
    token,
  })
}

export function cancelAwardOrder(token: string, orderId: number): Promise<AwardOrder> {
  return apiRequest<AwardOrder>(`/steam/awards/orders/${orderId}/cancel`, {
    method: 'POST',
    token,
  })
}

export function retryAwardOrder(token: string, orderId: number): Promise<AwardOrder> {
  return apiRequest<AwardOrder>(`/steam/awards/orders/${orderId}/retry`, {
    method: 'POST',
    token,
  })
}
