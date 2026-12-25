import { backendMessage } from '@/api/http'
import { AVATAR_BASE, avatarFileUrl, type AvatarEntries } from '@/utils/avatars'
import type { Award, AwardAccessState, AwardAvailability, AwardCatalogItem, AwardItemStatus, AwardOrder, AwardOrderStatus, AwardProviderView, AwardPricingView, ProviderReason, PublicAwardProvider } from '@/types/awards'

/** 本地媒体根；开发由 Vite 中间件映射，生产由 Nginx alias 到发布目录。 */
export const AWARD_IMAGE_BASE = (import.meta.env.VITE_AWARD_IMAGE_BASE ?? '/awards-media').replace(/\/+$/, '')
export const AWARD_IMAGE_VERSION_FALLBACK = import.meta.env.VITE_AWARD_IMAGE_VERSION ?? ''
export const awardImageUrl = (reactionid: string, animated = false, version = ''): string => {
  const query = version ? `?v=${encodeURIComponent(version)}` : ''
  return `${AWARD_IMAGE_BASE}/${animated ? 'animated' : 'still'}/${reactionid}.png${query}`
}
/** 服务账号头像优先用 `/avatars/manifest.json` 的本地路径，缺失时回落远端 avatar_url。 */
const providerAvatarUrl = (steamId: string, remoteUrl: string | null, providers: AvatarEntries = {}): string => {
  const local = providers[steamId]?.path
  return local ? avatarFileUrl(local) : (remoteUrl ?? '')
}
/** 服务账号头像候选与就绪条件只维护一处：接口本地路径优先，其余情况本地清单优先。 */
export function providerAvatarImages(
  provider: Pick<AwardProviderView, 'steam_id' | 'avatar_url'> | null,
  providers: AvatarEntries,
  avatarsLoaded: boolean,
): { sources: string[]; ready: boolean } {
  const apiUrl = provider?.avatar_url ?? ''
  const localUrl = providerAvatarUrl(provider?.steam_id ?? '', null, providers)
  const apiIsLocal = Boolean(apiUrl) && apiUrl.startsWith(`${AVATAR_BASE}/`)
  return {
    sources: apiIsLocal ? [apiUrl, localUrl] : [localUrl, apiUrl],
    ready: Boolean(provider) && (apiIsLocal || avatarsLoaded),
  }
}
export const AWARD_ORDER_STATUS_LABELS: Record<AwardOrderStatus, string> = {
  pending_payment: '待线下审批', paid: '已审批 · 排队交付', delivering: '交付中…', delivered: '已交付',
  partially_delivered: '部分交付', failed: '交付失败', cancelled: '已取消', refunding: '退款中…', refunded: '已退款',
}
export const AWARD_ITEM_STATUS_LABELS: Record<AwardItemStatus, string> = { pending: '待交付', sent: '已赠送', failed: '失败' }
export const AWARD_PROVIDER_REASON_LABELS: Record<ProviderReason, string> = {
  ok: '点数充足', insufficient_points: '可用点数不足', target_is_provider: '收礼账号不能作为服务账号',
  all_ordered: '已全部下单', cookie_expired: '服务账号 Cookie 已失效', points_unavailable: '无法读取服务账号点数',
}
const CURRENCY_SYMBOLS: Record<string, string> = { CNY: '¥', USD: '$', EUR: '€', GBP: '£', JPY: '¥' }
export function formatCents(cents: number, currency: string): string {
  const symbol = CURRENCY_SYMBOLS[currency] ?? (currency ? `${currency} ` : '')
  return `${symbol}${((Number(cents) || 0) / 100).toFixed(2)}`
}
export const formatPoints = (points: number): string => Number(points || 0).toLocaleString('zh-CN')
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return ''
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('zh-CN', { hour12: false })
}
export { formatShortDateTime as formatCompactDateTime } from '@/utils/datetime'
export const awardTitle = (award: Pick<Award, 'reactionid' | 'title'>): string => award.title || `社区奖励 ${award.reactionid}`

type ProviderBudget = Pick<PublicAwardProvider, 'points' | 'available_points' | 'reason'>
/** 服务账号被硬阻断：公开目录与个人 offer 共用同一判定。 */
export const providerHardBlocked = (provider: ProviderBudget): boolean =>
  provider.points === null || provider.available_points === null ||
  provider.reason === 'target_is_provider' || provider.reason === 'cookie_expired' || provider.reason === 'points_unavailable'
export interface AwardAvailabilityInput {
  award: AwardCatalogItem; provider: AwardProviderView | null; selected: ReadonlySet<string>
  giftedIds: ReadonlySet<string>; orderedIds?: ReadonlySet<string>
  giftableIds: ReadonlySet<string>; remaining: number | null
}
/** 卡片可点优先级：已赠送 → 已下单 → 已选（永远可取消）→ 账号不可用 → 买不起 → 可点。 */
export function awardAvailability(input: AwardAvailabilityInput): AwardAvailability {
  const { award, provider, selected, giftedIds, orderedIds, giftableIds, remaining } = input
  if (giftedIds.has(award.reactionid)) return 'gifted'
  if (orderedIds?.has(award.reactionid)) return 'ordered'
  if (selected.has(award.reactionid)) return 'enabled'
  if (!provider || providerHardBlocked(provider)) return 'blocked'
  if (!giftableIds.has(award.reactionid)) return 'insufficient'
  if (remaining !== null && award.points_cost > remaining) return 'insufficient'
  return 'enabled'
}
/** 按目录顺序贪心挑选仍可负担的荣誉；传入 preferred 时仅做剪枝。 */
export function pickAffordableAwards(catalog: readonly AwardCatalogItem[], giftableIds: ReadonlySet<string>, budget: number | null, preferred?: ReadonlySet<string>): Set<string> {
  const result = new Set<string>()
  let remaining = budget
  for (const award of catalog) {
    if (!giftableIds.has(award.reactionid) || (preferred && !preferred.has(award.reactionid))) continue
    if (remaining !== null && award.points_cost > remaining) continue
    result.add(award.reactionid)
    if (remaining !== null) remaining -= award.points_cost
  }
  return result
}
/** 所选点数的原价（分）。 */
export const listPriceCents = (points: number, pricing: AwardPricingView): number =>
  points <= 0 ? 0 : Math.ceil((points * pricing.price_cents_per_1000_points) / 1000)
export interface CheckoutCta { label: string; disabled: boolean; tone: 'data' | 'identity' | 'ready' }
export interface CheckoutCtaInput {
  access: AwardAccessState; providersCount: number; hasProvider: boolean; providerBlocked: boolean
  selectedPoints: number; providerPoints: number; hasOffer: boolean
}
/** 主按钮两层判断：数据有效性（原生 disabled）优先，其次身份门槛（可点击 + 后果）。 */
export function checkoutCta(input: CheckoutCtaInput): CheckoutCta {
  if (input.providersCount === 0) return { label: '暂无可用服务账号', disabled: true, tone: 'data' }
  if (input.selectedPoints <= 0) return { label: '请选择荣誉', disabled: true, tone: 'data' }
  if (!input.hasProvider) return { label: '请选择服务账号', disabled: true, tone: 'data' }
  if (input.providerBlocked) return { label: '服务账号不可用', disabled: true, tone: 'data' }
  if (input.providerPoints < input.selectedPoints) return { label: '点数不足', disabled: true, tone: 'data' }
  if (input.access === 'anonymous') return { label: '登录后送出', disabled: false, tone: 'identity' }
  if (input.access === 'loading') return { label: '正在读取…', disabled: true, tone: 'data' }
  if (input.access === 'error') return { label: '读取绑定失败', disabled: true, tone: 'data' }
  if (input.access === 'unbound') return { label: '绑定 Steam 后送出', disabled: false, tone: 'identity' }
  return { label: '送出荣誉', disabled: false, tone: 'ready' }
}
export const orderPriceText = (order: AwardOrder): string => formatCents(order.price_cents, order.currency)
/** 未知的英文 item.error 不直接铺给用户。 */
export const orderItemErrorText = (error: string | null): string => (!error ? '' : (backendMessage(error) ?? '该项交付失败，可重试。'))
export const orderErrorText = (error: string | null): string => (!error ? '' : (backendMessage(error) ?? '订单处理失败，请稍后重试。'))
