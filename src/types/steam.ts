/** Steam 绑定相关的共享类型。 */

export interface SteamAccount {
  steam_id: string
  bound_at: string
}

export interface SteamBindingResponse {
  bound: boolean
  steam_account: SteamAccount | null
}

/** 预览只读，不写库；确认绑定只提交这里的 steam_id。 */
export interface SteamBindPreview {
  steam_id: string
  personaname: string | null
  avatar_url: string | null
  profile_url: string | null
}

export type SteamBindingStatus = 'idle' | 'loading' | 'bound' | 'unbound' | 'error'

/** 收礼人选择用的 Steam 好友。 */
export interface SteamFriend {
  steam_id: string
  relationship: string
  friend_since: string | null
  personaname: string | null
  profile_url: string | null
  avatar_url: string | null
  persona_state: number | null
  game_id: string | null
  game_name: string | null
}

export type ServiceFriendRequestStatus = 'pending' | 'accepted' | 'cancelled' | 'failed'

/** 服务账号向当前绑定账号发起的好友请求状态。 */
export interface ServiceFriendRequest {
  target_steam_id: string
  service_steam_id: string
  status: ServiceFriendRequestStatus
  attempts: number
  error: string | null
  created_at: string
  updated_at: string
  expires_at: string | null
  resolved_at: string | null
}
