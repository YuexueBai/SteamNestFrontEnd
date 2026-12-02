/** 游戏购买赠送订单。 */

export type GameOrderStatus = 'pending_payment' | 'paid' | 'gifted' | 'cancelled'

export interface GameOrder {
  id: number
  app_id: number
  game_name: string
  recipient_steam_id: string
  /** 下单时选中的服务账号；旧订单可能为空。 */
  service_steam_id: string | null
  price_cents: number
  currency: string
  price_formatted: string | null
  status: GameOrderStatus
  error: string | null
  message: string | null
  signature: string | null
  gift_id: string | null
  created_at: string
  updated_at: string
  expires_at: string | null
  paid_at: string | null
  gifted_at: string | null
}

export type GameOrderActionKind = 'pay' | 'cancel' | 'retry'
