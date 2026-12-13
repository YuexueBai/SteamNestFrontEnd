/** 游戏购买赠送订单。 */

import type { PurchaseItemType } from './games'

export type GameOrderStatus =
  | 'pending_payment'
  | 'paid'
  | 'gifted'
  | 'cancelled'
  | 'refunding'
  | 'refunded'

export type GamePurchaseStatus =
  | 'none'
  | 'purchasing'
  | 'purchased'
  | 'unconfirmed'
  | 'failed'
  | 'dry_run'

export interface GameOrder {
  id: number
  app_id: number
  game_name: string
  item_type?: PurchaseItemType | string
  package_id?: number | null
  bundle_id?: number | null
  target_app_id?: number | null
  option_name?: string | null
  recipient_steam_id: string
  /** 下单时选中的服务账号；旧订单可能为空。 */
  service_steam_id: string | null
  price_cents: number
  /** 下单时 Steam 商店实际结账价快照（分）；旧订单可能为空。 */
  steam_price_cents?: number | null
  /** 下单时锁定的站内折扣系数（万分比，如 8100 = 8.1 折）。 */
  discount_rate_bps?: number | null
  currency: string
  price_formatted: string | null
  status: GameOrderStatus
  error: string | null
  gift_id: string | null
  purchase_status?: GamePurchaseStatus
  purchase_attempts?: number
  purchase_reference?: string | null
  purchase_error?: string | null
  refund_reference?: string | null
  refunded_cents?: number | null
  refunded_at?: string | null
  refund_reason?: string | null
  created_at: string
  updated_at: string
  expires_at: string | null
  paid_at: string | null
  gifted_at: string | null
}

export interface CreateGameOrderPayload {
  appId?: number | null
  itemType?: PurchaseItemType
  packageId?: number | null
  bundleId?: number | null
  targetAppId?: number | null
  optionName?: string | null
  quoteId?: string | null
  providerSteamId?: string | null
}

export type GameOrderActionKind = 'cancel' | 'retry'
