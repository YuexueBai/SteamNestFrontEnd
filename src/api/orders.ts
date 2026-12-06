import { toGameOptionBody } from './games'
import { apiRequest } from './http'

import type { CreateGameOrderPayload, GameOrder } from '@/types/orders'

export function fetchGameOrders(token: string): Promise<GameOrder[]> {
  return apiRequest<GameOrder[]>('/steam/orders', { token })
}

export function createGameOrder(
  token: string,
  payload: CreateGameOrderPayload,
): Promise<GameOrder> {
  const body = toGameOptionBody(payload, { requireNonNegativeAppId: true })
  if (payload.quoteId) body.quote_id = payload.quoteId

  return apiRequest<GameOrder>('/steam/orders', {
    method: 'POST',
    token,
    body,
  })
}

export function cancelGameOrder(token: string, orderId: number): Promise<GameOrder> {
  return apiRequest<GameOrder>(`/steam/orders/${orderId}/cancel`, { method: 'POST', token })
}

export function giftGameOrder(token: string, orderId: number): Promise<GameOrder> {
  return apiRequest<GameOrder>(`/steam/orders/${orderId}/gift`, { method: 'POST', token })
}
