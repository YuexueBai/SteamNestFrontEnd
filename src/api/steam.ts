import { ApiError, apiRequest } from './http'

import type {
  ServiceFriendRequest,
  SteamAccount,
  SteamBindPreview,
  SteamBindingResponse,
} from '@/types/steam'

/**
 * 404 的全局译文是「请检查绑定账号是否正确」，同时被荣誉页使用，
 * 不能覆盖 http.ts 的 key；绑定预览/写入场景在这里重映射为更贴切的文案。
 */
const PROFILE_NOT_FOUND_MESSAGE = '未找到该 Steam 资料，请检查账号或链接。'

function remapProfileNotFound(error: unknown): never {
  if (error instanceof ApiError && error.status === 404) {
    throw new ApiError(PROFILE_NOT_FOUND_MESSAGE, error.status, error.payload)
  }
  throw error
}

export function fetchSteamBinding(token: string): Promise<SteamBindingResponse> {
  return apiRequest<SteamBindingResponse>('/steam/binding', { token })
}

export async function previewSteamBinding(
  token: string,
  steamId: string,
): Promise<SteamBindPreview> {
  try {
    return await apiRequest<SteamBindPreview>(
      `/steam/binding/preview?steam_id=${encodeURIComponent(steamId)}`,
      { token },
    )
  } catch (error) {
    remapProfileNotFound(error)
  }
}

export async function bindSteamAccount(token: string, steamId: string): Promise<SteamAccount> {
  try {
    return await apiRequest<SteamAccount>('/steam/binding', {
      method: 'POST',
      token,
      body: { steam_id: steamId },
    })
  } catch (error) {
    remapProfileNotFound(error)
  }
}

export function unbindSteamAccount(token: string): Promise<void> {
  return apiRequest<void>('/steam/binding', { method: 'DELETE', token })
}

/** 当前账号的服务账号好友请求状态；没有记录时返回 null。 */
export function fetchServiceFriendRequest(token: string): Promise<ServiceFriendRequest | null> {
  return apiRequest<ServiceFriendRequest | null>('/steam/friend-requests', { token })
}

/**
 * 让服务账号向当前绑定账号发起好友请求（幂等）。
 * 后端会复用未超时的 pending 请求；已是好友时直接返回 accepted。
 * providerSteamId 指定由哪个服务账号发起（与页面选择保持一致）。
 */
export function requestServiceAccountFriend(
  token: string,
  providerSteamId?: string | null,
): Promise<ServiceFriendRequest> {
  const params = new URLSearchParams()
  if (providerSteamId) params.set('provider_steam_id', providerSteamId)
  const query = params.toString()
  return apiRequest<ServiceFriendRequest>(
    `/steam/friend-requests${query ? `?${query}` : ''}`,
    {
      method: 'POST',
      token,
    },
  )
}

