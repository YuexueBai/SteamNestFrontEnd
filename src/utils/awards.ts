import { backendMessage } from '@/api/http'

import type {
  Award,
  AwardAccessState,
  AwardItemStatus,
  AwardOrder,
  AwardOrderStatus,
  AwardPricingView,
  ProviderReason,
} from '@/types/awards'

/**
 * 本地媒体根。开发由 Vite 中间件映射到 `.awards-media/current/`，
 * 生产由 Nginx alias 到发布目录；不再默认回源 Steam CDN。
 */
export const AWARD_IMAGE_BASE = (import.meta.env.VITE_AWARD_IMAGE_BASE ?? '/awards-media').replace(
  /\/+$/,
  '',
)

/** current.json 读取失败时的构建期兜底版本号。 */
export const AWARD_IMAGE_VERSION_FALLBACK = import.meta.env.VITE_AWARD_IMAGE_VERSION ?? ''

export function awardImageUrl(reactionid: string, animated = false, version = ''): string {
  const query = version ? `?v=${encodeURIComponent(version)}` : ''
  return `${AWARD_IMAGE_BASE}/${animated ? 'animated' : 'still'}/${reactionid}.png${query}`
}

/** 服务账号头像优先用 current.json 的本地内容寻址路径，缺失时回落远端 avatar_url。 */
export function providerAvatarUrl(
  steamId: string,
  remoteUrl: string | null,
  providers: Record<string, string> = {},
): string {
  const local = providers[steamId]
  if (local) return `${AWARD_IMAGE_BASE}/${local.replace(/^\/+/, '')}`
  return remoteUrl ?? ''
}

export const AWARD_ORDER_STATUS_LABELS: Record<AwardOrderStatus, string> = {
  pending_payment: '待支付',
  paid: '已支付 · 待交付',
  delivered: '已交付',
  partially_delivered: '部分交付',
  failed: '交付失败',
  cancelled: '已取消',
}

export const AWARD_ITEM_STATUS_LABELS: Record<AwardItemStatus, string> = {
  pending: '待交付',
  sent: '已赠送',
  failed: '失败',
}

export const AWARD_PROVIDER_REASON_LABELS: Record<ProviderReason, string> = {
  ok: '点数充足',
  insufficient_points: '可用点数不足',
  target_is_provider: '收礼账号不能作为服务账号',
  cookie_expired: '服务账号 Cookie 已失效',
  points_unavailable: '无法读取服务账号点数',
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  CNY: '¥',
  USD: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
}

export function formatCents(cents: number, currency: string): string {
  const symbol = CURRENCY_SYMBOLS[currency] ?? (currency ? `${currency} ` : '')
  return `${symbol}${((Number(cents) || 0) / 100).toFixed(2)}`
}

export function formatPoints(points: number): string {
  return Number(points || 0).toLocaleString('zh-CN')
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('zh-CN', { hour12: false })
}

export function awardTitle(award: Pick<Award, 'reactionid' | 'title'>): string {
  return award.title || `社区奖励 ${award.reactionid}`
}

/** 所选点数的原价（分）。 */
export function listPriceCents(points: number, pricing: AwardPricingView): number {
  if (points <= 0) return 0
  return Math.ceil((points * pricing.price_cents_per_1000_points) / 1000)
}

export interface CheckoutCta {
  label: string
  /** 数据无效时使用原生 disabled；身份缺失时按钮仍可点击。 */
  disabled: boolean
  /** data：数据无效；identity：需要登录/绑定；ready：可提交。 */
  tone: 'data' | 'identity' | 'ready'
}

export interface CheckoutCtaInput {
  access: AwardAccessState
  providersCount: number
  hasProvider: boolean
  providerBlocked: boolean
  selectedPoints: number
  providerPoints: number
  hasOffer: boolean
}

/**
 * 主按钮的两层判断集中在这里：
 * 数据有效性优先（原生 disabled + 原因），其次身份门槛（可点击 + 后果）。
 */
export function checkoutCta(input: CheckoutCtaInput): CheckoutCta {
  if (input.providersCount === 0) {
    return { label: '暂无可用服务账号', disabled: true, tone: 'data' }
  }
  if (input.selectedPoints <= 0) {
    return { label: '请选择荣誉', disabled: true, tone: 'data' }
  }
  if (!input.hasProvider) {
    return { label: '请选择服务账号', disabled: true, tone: 'data' }
  }
  if (input.providerBlocked) {
    return { label: '服务账号不可用', disabled: true, tone: 'data' }
  }
  if (input.providerPoints < input.selectedPoints) {
    return { label: '点数不足', disabled: true, tone: 'data' }
  }
  if (input.access === 'anonymous') {
    return { label: '登录后送出', disabled: false, tone: 'identity' }
  }
  if (input.access === 'unbound') {
    return { label: '绑定 Steam 后送出', disabled: false, tone: 'identity' }
  }
  if (!input.hasOffer) {
    return { label: '送出荣誉', disabled: false, tone: 'ready' }
  }
  return { label: '送出荣誉', disabled: false, tone: 'ready' }
}

export function orderPriceText(order: AwardOrder): string {
  return order.free_mode
    ? `免费（原价 ${formatCents(order.list_price_cents, order.currency)}）`
    : formatCents(order.price_cents, order.currency)
}

/** 未知的英文 item.error 不直接铺给用户。 */
export function orderItemErrorText(error: string | null): string {
  if (!error) return ''
  return backendMessage(error) ?? '该项交付失败，可重试。'
}

export function orderErrorText(error: string | null): string {
  if (!error) return ''
  return backendMessage(error) ?? '订单处理失败，请稍后重试。'
}
