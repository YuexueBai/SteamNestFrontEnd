export type AwardOrderStatus = 'pending_payment' | 'paid' | 'delivering' | 'delivered' | 'partially_delivered' | 'failed' | 'cancelled' | 'refunding' | 'refunded'
export type AwardItemStatus = 'pending' | 'sent' | 'failed'
export type ProviderReason = 'ok' | 'insufficient_points' | 'target_is_provider' | 'cookie_expired' | 'points_unavailable'
export interface Award { reactionid: string; title: string | null; points_cost: number }
export interface AwardCatalogItem extends Award { obtained: boolean }
export interface AwardTarget { steam_id: string; personaname: string | null; avatar_url: string | null; profile_public: boolean }
export interface PublicAwardProvider {
  steam_id: string; nickname: string | null; avatar_url: string | null
  points: number | null; available_points: number | null; selectable: boolean; reason: ProviderReason
}
export interface AwardProvider extends PublicAwardProvider {
  reserved_points: number; giftable_reactionids: string[]; gifted_reactionids: string[]
}
export interface AwardProviderView extends PublicAwardProvider {
  reserved_points: number | null; personalized: boolean
  giftable_reactionids: string[] | null; gifted_reactionids: string[] | null
}
export interface AwardPricing { product_key: string; currency: string; price_cents_per_1000_points: number; updated_at: string }
export interface AwardPricingView { currency: string; price_cents_per_1000_points: number }
export interface AwardShowcase {
  product_key: string; pricing: AwardPricing; award_catalog: Award[]
  providers: PublicAwardProvider[]; updated_at: string; stale?: boolean
}
export type AwardAccessState = 'anonymous' | 'loading' | 'error' | 'unbound' | 'ready'
export type AwardAvailability = 'enabled' | 'obtained' | 'gifted' | 'ordered' | 'insufficient' | 'blocked'
export type ProviderDotState = 'pending' | 'available' | 'unavailable' | 'unknown'
export interface AwardOffer {
  product_key: string; target: AwardTarget; obtained_reactionids: string[]; ordered_reactionids?: string[]
  awards: Award[]; award_catalog: AwardCatalogItem[]; total_points: number; pricing: AwardPricing
  currency: string; price_cents_per_1000_points: number; list_price_cents: number; price_cents: number
  price_formatted: string; list_price_formatted: string; providers: AwardProvider[]
}
export interface AwardOrderItem {
  id: number; reactionid: string; title: string | null; points_cost: number
  status: AwardItemStatus; error: string | null; attempted_at: string | null; sent_at: string | null
}
export interface AwardOrder {
  id: number; provider_steam_id: string; provider_nickname: string | null
  target_steam_id: string; target_personaname: string | null; currency: string
  price_cents: number; list_price_cents: number; price_formatted: string | null; required_points: number
  status: AwardOrderStatus; points_before: number | null; points_after: number | null
  payment_reference: string | null; refund_reference?: string | null; refunded_cents?: number | null
  refunded_at?: string | null; refund_reason?: string | null; error: string | null
  created_at: string; updated_at: string; paid_at: string | null; delivered_at: string | null
  expires_at: string | null; items: AwardOrderItem[]
}
export type AwardDialogStep = 'closed' | 'confirm' | 'success'
export type AwardActionKind = 'cancel' | 'retry'