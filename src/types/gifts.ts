/** 赠送资格与服务账号。 */

import type { ServiceFriendRequest } from './steam'

export type GiftEligibilityReason =
  | 'eligible'
  | 'not_friend'
  | 'friendship_too_recent'
  | 'friend_since_unknown'
  | 'check_disabled'
  | 'target_is_provider'
  | 'unchecked'
  | 'unavailable'

export interface GiftEligibility {
  eligible: boolean
  reason: GiftEligibilityReason
  service_steam_id: string | null
  service_personaname?: string | null
  service_avatar_url?: string | null
  friend_since: string | null
  friendship_days: number | null
  required_friend_days: number
  source: string
  eligible_at: string | null
  checked_at: string
  balance_status?: 'ready' | 'unknown'
  balance_cents?: number | null
  balance_currency?: string | null
  balance_formatted?: string | null
  balance_error?: string | null
}

/** 可选的赠送服务账号（与社区奖励共用同一份账号配置）。 */
export interface GiftProvider {
  steam_id: string
  nickname: string | null
  avatar_url: string | null
  eligible: boolean
  reason: GiftEligibilityReason
  friendship_days: number | null
  required_friend_days: number
  friend_since?: string | null
  eligible_at?: string | null
  source?: string
  checked_at?: string | null
  error: string | null
  /** 服务账号 Steam 钱包余额；unknown 时前端隐藏余额行。 */
  balance_status?: 'ready' | 'unknown'
  balance_cents?: number | null
  balance_currency?: string | null
  balance_formatted?: string | null
  balance_error?: string | null
  /** 待支付/待赠送订单占用的预扣余额与扣除后的实时可用余额。 */
  reserved_cents?: number
  available_cents?: number | null
  available_formatted?: string | null
  session_ready?: boolean
  friend_request?: ServiceFriendRequest | null
}
