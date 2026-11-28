import { ApiError, apiRequest } from './http'

import type {
  ServiceFriendRequest,
  SteamAccount,
  SteamBindPreview,
  SteamBindingResponse,
  SteamFriend,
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

/** 好友缓存接口可能直接返回数组，也可能带 source / synced_at；两种都收敛成同一结构。 */
export interface SteamFriendsResult {
  friends: SteamFriend[]
  source: 'steam' | 'cache'
  syncedAt: string | null
}

interface RawFriendsResponse {
  friends?: SteamFriend[]
  source?: string
  synced_at?: string | null
}

export async function fetchSteamFriends(
  token: string,
  refresh = false,
): Promise<SteamFriendsResult> {
  const data = await apiRequest<SteamFriend[] | RawFriendsResponse>(
    `/steam/friends?refresh=${refresh ? 'true' : 'false'}`,
    { token },
  )
  if (Array.isArray(data)) {
    return {
      friends: data,
      source: refresh ? 'steam' : 'cache',
      syncedAt: null,
    }
  }
  return {
    friends: Array.isArray(data.friends) ? data.friends : [],
    source: data.source === 'steam' ? 'steam' : 'cache',
    syncedAt: data.synced_at ?? null,
  }
}

/** 当前账号的服务账号好友请求状态；没有记录时返回 null。 */
export function fetchServiceFriendRequest(token: string): Promise<ServiceFriendRequest | null> {
  return apiRequest<ServiceFriendRequest | null>('/steam/friend-requests', { token })
}

/**
 * 让服务账号向当前绑定账号发起好友请求（幂等）。
 * 后端会复用未超时的 pending 请求；已是好友时直接返回 accepted。
 */
export function requestServiceAccountFriend(token: string): Promise<ServiceFriendRequest> {
  return apiRequest<ServiceFriendRequest>('/steam/friend-requests', {
    method: 'POST',
    token,
  })
}

