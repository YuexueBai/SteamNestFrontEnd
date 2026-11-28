/** 赠送资格与库存礼物。 */

export type GiftEligibilityReason =
  | 'eligible'
  | 'not_friend'
  | 'friendship_too_recent'
  | 'friend_since_unknown'
  | 'check_disabled'

export interface GiftEligibility {
  eligible: boolean
  reason: GiftEligibilityReason
  service_steam_id: string | null
  friend_since: string | null
  friendship_days: number | null
  required_friend_days: number
  source: string
  eligible_at: string | null
  checked_at: string
}

export interface GiftInventoryItem {
  gift_id: string
  app_id: number | null
  game_name: string | null
  icon_url: string | null
}

export type SteamGiftStatus = 'pending' | 'sent' | 'failed'

export interface SteamGift {
  id: number
  gift_id: string
  recipient_steam_id: string
  recipient_name: string | null
  message: string | null
  signature: string | null
  status: SteamGiftStatus
  error: string | null
  created_at: string
  sent_at: string | null
}
