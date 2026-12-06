/** Steam 游戏目录与详情。 */

export interface GamePricing {
  rate_bps: number
  rate: number
  label: string
  mode: 'fixed' | 'dynamic'
}

export interface GamePrice {
  currency: string | null
  initial_cents: number | null
  final_cents: number | null
  discount_percent: number | null
  initial_formatted: string | null
  final_formatted: string | null
  /** 按站内折扣系数折算后的实付金额（分，按 0.01 向下取整）。 */
  payable_cents?: number | null
  payable_formatted?: string | null
  discount_rate_bps?: number | null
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
  source: 'steam'
}

/** 确认弹层用的实时详情；价格由该接口返回，列表价格只用于浏览。 */
export interface GameDetail extends GameSummary {
  description: string | null
  short_description?: string | null
}

export type ShopMode = 'featured' | 'search'

/** 目录与订单共用的列表状态。 */
export type ListStatus = 'idle' | 'loading' | 'ready' | 'error'

export type PurchaseItemType = 'package' | 'bundle'

export type PurchaseOptionKind =
  | 'game_edition'
  | 'bundle_cts'
  | 'bundle_mpt'
  | 'dlc'
  | 'package'

export type BundleType = 'complete_the_set' | 'must_purchase_together'

export interface BundleIncludedItem {
  app_id: number | null
  package_id?: number | null
  name: string
}

export interface GamePurchaseOption {
  option_key: string
  item_type: PurchaseItemType
  option_kind: PurchaseOptionKind
  package_id: number | null
  bundle_id: number | null
  target_app_id: number | null
  parent_app_id: number | null
  name: string
  image_url: string | null
  price: GamePrice | null
  is_giftable: boolean
  requires_base_game: boolean
  requires_recipient_quote: boolean
  bundle_type?: BundleType | null
  bundle_discount_pct?: number | null
  included_items?: BundleIncludedItem[]
  purchasable: boolean | null
  purchase_block_reason: string | null
}

export interface GameStorePageOptionGroups {
  editions: GamePurchaseOption[]
  bundles: GamePurchaseOption[]
  dlcs: GamePurchaseOption[]
}

export interface GameStorePageOptions {
  app_id: number
  name: string
  header_image: string | null
  short_description: string | null
  store_url: string | null
  is_multi_option: boolean
  default_option_key: string | null
  preselected_option_key?: string | null
  groups: GameStorePageOptionGroups
}

export interface GameQuotedPackage {
  package_id: number
  base_cents: number
  discount_cents: number
  final_cents: number
}

export interface GameGiftQuote {
  giftable: boolean
  block_reason: string | null
  block_message: string | null
  required_app_id: number | null
  quote_id: string | null
  expires_at: string | null
  price: GamePrice | null
  base_cents: number | null
  discount_cents: number | null
  list_price_cents: number | null
  deducted_cents: number | null
  included_packages: GameQuotedPackage[]
  purchasable: boolean | null
  purchase_block_reason: string | null
}
