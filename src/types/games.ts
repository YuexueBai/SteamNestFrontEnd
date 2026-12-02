/** Steam 游戏目录与详情。 */

export interface GamePrice {
  currency: string | null
  initial_cents: number | null
  final_cents: number | null
  discount_percent: number | null
  initial_formatted: string | null
  final_formatted: string | null
}

export interface GameSummary {
  app_id: number
  name: string
  image_url: string | null
  price: GamePrice | null
  /** 服务账号余额能否覆盖当前价格；null 表示余额或价格未知。 */
  purchasable?: boolean | null
  /** insufficient_balance 等稳定代码，由前端翻译。 */
  purchase_block_reason?: string | null
  category: string | null
}

export interface GameList {
  games: GameSummary[]
  total: number
  page: number
  page_size: number
  source: 'steam' | 'catalog'
}

/** 确认弹层用的实时详情；价格由该接口返回，列表价格只用于浏览。 */
export interface GameDetail extends GameSummary {
  description: string | null
  short_description?: string | null
}

export type ShopMode = 'featured' | 'search' | 'catalog'

/** 目录与订单共用的列表状态。 */
export type ListStatus = 'idle' | 'loading' | 'ready' | 'error'
