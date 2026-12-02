import { apiRequest } from './http'

import type { GameOrder } from '@/types/orders'

export function fetchGameOrders(token: string): Promise<GameOrder[]> {
  return apiRequest<GameOrder[]>('/steam/orders', { token })
}

export function createGameOrder(
  token: string,
  payload: { appId: number; message?: string; providerSteamId?: string | null },
): Promise<GameOrder> {
  return apiRequest<GameOrder>('/steam/orders', {
    method: 'POST',
    token,
    body: {
      app_id: payload.appId,
      ...(payload.providerSteamId
        ? { provider_steam_id: payload.providerSteamId }
        : {}),
      ...(payload.message ? { message: payload.message } : {}),
    },
  })
}

export function payGameOrder(token: string, orderId: number): Promise<GameOrder> {
  return apiRequest<GameOrder>(`/steam/orders/${orderId}/pay`, { method: 'POST', token })
}

export function cancelGameOrder(token: string, orderId: number): Promise<GameOrder> {
  return apiRequest<GameOrder>(`/steam/orders/${orderId}/cancel`, { method: 'POST', token })
}

export function giftGameOrder(token: string, orderId: number): Promise<GameOrder> {
  return apiRequest<GameOrder>(`/steam/orders/${orderId}/gift`, { method: 'POST', token })
}
