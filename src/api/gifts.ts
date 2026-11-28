import { apiRequest } from './http'

import type { GiftInventoryItem, SteamGift } from '@/types/gifts'

interface RawInventory {
  gifts?: GiftInventoryItem[]
}

/** 库存接口约定为 { gifts: [...] }；同时兼容直接返回数组。 */
export async function fetchGiftInventory(token: string): Promise<GiftInventoryItem[]> {
  const data = await apiRequest<RawInventory | GiftInventoryItem[]>('/steam/gifts/inventory', {
    token,
  })
  if (Array.isArray(data)) return data
  return Array.isArray(data.gifts) ? data.gifts : []
}

export async function fetchSteamGifts(token: string): Promise<SteamGift[]> {
  const data = await apiRequest<SteamGift[] | { gifts?: SteamGift[] }>('/steam/gifts', { token })
  if (Array.isArray(data)) return data
  return Array.isArray(data.gifts) ? data.gifts : []
}

export function sendSteamGift(
  token: string,
  payload: { giftId: string; recipientSteamId: string; message?: string },
): Promise<SteamGift> {
  return apiRequest<SteamGift>('/steam/gifts', {
    method: 'POST',
    token,
    body: {
      gift_id: payload.giftId,
      recipient_steam_id: payload.recipientSteamId,
      ...(payload.message ? { message: payload.message } : {}),
    },
  })
}
