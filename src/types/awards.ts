export type AwardOrderStatus =
  | 'pending_payment'
  | 'paid'
  | 'delivered'
  | 'partially_delivered'
  | 'failed'
  | 'cancelled'

export type AwardItemStatus = 'pending' | 'sent' | 'failed'

/** SteamAccount 已迁至 types/steam.ts；保留此重导出，旧导入不受影响。 */
export type { SteamAccount } from './steam'

export type ProviderReason =
  | 'ok'
  | 'insufficient_points'
  | 'target_is_provider'
  | 'cookie_expired'
  | 'points_unavailable'

export interface Award {
  reactionid: string
  title: string | null
  points_cost: number
}

export interface AwardCatalogItem extends Award {
  obtained: boolean
}

export interface AwardTarget {
  steam_id: string
  personaname: string | null
  avatar_url: string | null
  profile_public: boolean
}

export interface PublicAwardProvider {
  steam_id: string
  nickname: string | null
  avatar_url: string | null
  points: number | null
  available_points: number | null
  selectable: boolean
  reason: ProviderReason
}

/** 个人化 offer 的服务账号：比公开目录多一个已占用点数。 */
export interface AwardProvider extends PublicAwardProvider {
  reserved_points: number
}

/**
 * 组件层统一的服务账号视图。
 * 公开目录没有 reserved_points；个人化 offer 才展示“已占用点数”。
 */
export interface AwardProviderView extends PublicAwardProvider {
  reserved_points: number | null
  personalized: boolean
}

export interface AwardPricing {
  product_key: string
  free_mode: boolean
  currency: string
  price_cents_per_1000_points: number
  updated_at: string
}

/** 结算栏只需要计费三要素，公开目录与个人 offer 都能归一化成它。 */
export interface AwardPricingView {
  free_mode: boolean
  currency: string
  price_cents_per_1000_points: number
}

/** 公开目录：登录/绑定之前可见的目录、价格与服务账号。 */
export interface AwardShowcase {
  product_key: string
  pricing: AwardPricing
  award_catalog: Award[]
  providers: PublicAwardProvider[]
  updated_at: string
}

export type AwardAccessState = 'anonymous' | 'unbound' | 'ready'

export interface AwardOffer {
  product_key: string
  target: AwardTarget
  obtained_reactionids: string[]
  awards: Award[]
  award_catalog: AwardCatalogItem[]
  total_points: number
  pricing: AwardPricing
  free_mode: boolean
  currency: string
  price_cents_per_1000_points: number
  list_price_cents: number
  price_cents: number
  price_formatted: string
  list_price_formatted: string
  providers: AwardProvider[]
}

export interface AwardOrderItem {
  id: number
  reactionid: string
  title: string | null
  points_cost: number
  status: AwardItemStatus
  error: string | null
  attempted_at: string | null
  sent_at: string | null
}

export interface AwardOrder {
  id: number
  provider_steam_id: string
  provider_nickname: string | null
  target_steam_id: string
  target_personaname: string | null
  currency: string
  price_cents: number
  list_price_cents: number
  price_formatted: string | null
  required_points: number
  free_mode: boolean
  status: AwardOrderStatus
  points_before: number | null
  points_after: number | null
  payment_reference: string | null
  error: string | null
  created_at: string
  updated_at: string
  paid_at: string | null
  delivered_at: string | null
  expires_at: string | null
  items: AwardOrderItem[]
}

export type AwardDialogStep = 'closed' | 'confirm' | 'success'

export type AwardActionKind = 'pay' | 'cancel' | 'retry'
