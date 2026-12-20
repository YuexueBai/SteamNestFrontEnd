/** Steam 绑定相关的共享类型。 */
export interface SteamAccount { steam_id: string; bound_at: string; personaname?: string | null; avatar_url?: string | null }
export interface SteamBindingResponse { bound: boolean; steam_account: SteamAccount | null }
export interface SteamOwnedGames { steam_id: string; public: boolean; app_ids: number[]; checked_at: string; snapshot_id?: string | null }
export interface SteamBindPreview { steam_id: string; personaname: string | null; avatar_url: string | null; profile_url: string | null }
export type SteamBindingStatus = 'idle' | 'loading' | 'bound' | 'unbound' | 'error'
export type ServiceFriendRequestStatus = 'pending' | 'accepted' | 'cancelled' | 'failed'
/** 服务账号向当前绑定账号发起的好友请求状态。 */
export interface ServiceFriendRequest {
  target_steam_id: string; service_steam_id: string; status: ServiceFriendRequestStatus; attempts: number
  error: string | null; error_code?: string | null
  created_at: string; updated_at: string; expires_at: string | null; resolved_at: string | null
}