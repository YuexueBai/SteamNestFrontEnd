import { backendMessage } from '@/api/http'
import type { GameGiftQuote, GamePrice, GamePurchaseOption, GameSummary, PurchaseOptionKind } from '@/types/games'
import type { GameOrder, GameOrderStatus } from '@/types/orders'
import { formatCents, orderErrorText } from '@/utils/awards'
import { formatShortDateTime } from '@/utils/datetime'
import { safeImageUrl } from '@/utils/url'

export { formatShortDateTime as formatGameDateTime, orderErrorText, safeImageUrl }

export function gamePriceText(price: GamePrice | null): string {
  if (!price) return '暂无价格'
  if (price.final_formatted) return price.final_formatted
  return price.final_cents !== null ? formatCents(price.final_cents, price.currency ?? '') : '暂无价格'
}
export function gamePayablePriceText(price: GamePrice | null): string {
  if (!price) return '暂无价格'
  if (price.payable_formatted) return price.payable_formatted
  return price.payable_cents != null ? formatCents(price.payable_cents, price.currency ?? '') : gamePriceText(price)
}
export const formatGameDiscountRate = (rateBps: number | null | undefined): string =>
  rateBps == null || !Number.isFinite(rateBps) || rateBps <= 0 ? '' : `${(rateBps / 100).toFixed(2)}%`
export function gameOriginalPriceText(price: GamePrice | null): string {
  if (!price?.discount_percent || price.discount_percent <= 0) return ''
  if (price.initial_formatted) return price.initial_formatted
  return price.initial_cents !== null ? formatCents(price.initial_cents, price.currency ?? '') : ''
}
export const gameDiscountText = (price: GamePrice | null): string =>
  !price?.discount_percent || price.discount_percent <= 0 ? '' : `-${Math.round(price.discount_percent)}%`

export const GAME_ORDER_STATUS_LABELS: Record<GameOrderStatus, string> = {
  pending_payment: '待线下审批', paid: '已审批 · 发货中', gifted: '已赠送',
  cancelled: '已取消', refunding: '退款中…', refunded: '已退款',
}
export const gameOrderPriceText = (order: GameOrder): string =>
  order.price_formatted || formatCents(order.price_cents, order.currency)

/** 构造不可赠送购买项的占位报价，避免各视图重复拼装字面量。 */
export function createBlockedQuote(option: GamePurchaseOption): GameGiftQuote {
  return {
    giftable: false, block_reason: 'not_giftable', block_message: null, required_app_id: null,
    quote_id: null, expires_at: null, price: null, base_cents: null, discount_cents: null,
    list_price_cents: option.price?.final_cents ?? null, deducted_cents: null, included_packages: [],
    purchasable: false, purchase_block_reason: 'not_giftable',
  }
}
/** 统一按不可赠送 → 实时报价阻断 → 选项静态阻断的优先级计算提示文案。 */
export function resolveOptionBlockMessage(option: GamePurchaseOption | null, quote: GameGiftQuote | null): string {
  if (!option) return ''
  if (!option.is_giftable) return quoteBlockReasonText('not_giftable')
  if (quote && !quote.giftable) return quoteBlockReasonText(quote.block_reason, quote.block_message)
  if (quote?.giftable && quote.purchasable === false) return quoteBlockReasonText(quote.purchase_block_reason)
  if (!quote && option.purchasable === false) return quoteBlockReasonText(option.purchase_block_reason)
  return ''
}
export const gameNameOf = (game: Pick<GameSummary, 'name' | 'app_id'>): string => game.name?.trim() || `App ${game.app_id}`

const STEAM_STORE_LINK_RE = /(?:https?:\/\/)?(?:www\.)?store\.steampowered\.com\/(?:app|sub|bundle)\/\d+/i
const STEAM_STORE_PREFIX_RE = /^\s*(?:app|sub|package|bundle)\s*[:/\s]+\s*\d+\s*$/i
/** 判断输入是否为 Steam 商店链接或显式 app/sub/bundle 标识。 */
export function isStoreLinkInput(raw: string): boolean {
  const value = raw.trim()
  return Boolean(value) && (STEAM_STORE_LINK_RE.test(value) || STEAM_STORE_PREFIX_RE.test(value))
}
const OPTION_KIND_LABELS: Record<string, string> = {
  game_edition: '游戏版本', bundle_cts: '凑齐一套捆绑包', bundle_mpt: '整套捆绑包', dlc: 'DLC', package: '商店套餐',
}
export const purchaseOptionKindLabel = (kind: PurchaseOptionKind | string | undefined): string =>
  OPTION_KIND_LABELS[kind ?? ''] ?? '购买项'
const BLOCK_REASON_MESSAGES: Record<string, string> = {
  missing_base_game: '收礼账号尚未拥有该 DLC 所需的主游戏本体，无法赠送。',
  recipient_already_owns: '收礼账号已拥有该内容（或已拥有整套捆绑包中的部分项目），无法重复赠送。',
  not_giftable: 'Steam 商店限制该项暂不支持作为礼物赠送。',
  insufficient_balance: '当前服务账号余额不足。',
}
/** 将试算/购买项阻断原因统一翻译为中文，避免展示未翻译的后端英文。 */
export function quoteBlockReasonText(reason: string | null | undefined, fallbackDetail?: string | null): string {
  if (reason === 'game_already_ordered') {
    if (fallbackDetail?.includes('pending order')) return '该游戏已有待审批订单，请等待管理员审批或取消后再下单。'
    if (fallbackDetail?.includes('already been gifted')) return '该游戏已赠送至当前绑定的 Steam 账号，不可重复下单。'
    return '该游戏已有待审批、发货中或已赠送的订单，不可重复下单。'
  }
  const mapped = BLOCK_REASON_MESSAGES[reason ?? '']
  if (mapped) return mapped
  if (fallbackDetail) {
    const translated = backendMessage(fallbackDetail)
    if (translated) return translated
  }
  return '该项暂不支持赠送，请选择其它购买项。'
}
export function isQuoteFresh(quote: GameGiftQuote | null | undefined): boolean {
  if (!quote?.giftable || !quote.quote_id || !quote.expires_at) return false
  const expiresAtMs = Date.parse(quote.expires_at)
  // 预留 15 秒缓冲，临近过期时重新拉一次试算。
  return !Number.isNaN(expiresAtMs) && expiresAtMs - Date.now() > 15_000
}
export const optionRequiresLiveQuote = (option: GamePurchaseOption | null | undefined): boolean =>
  Boolean(option && (option.requires_recipient_quote || option.item_type === 'bundle'))
const BLOCKING_GAME_ORDER_STATUSES = new Set<GameOrderStatus>(['pending_payment', 'paid', 'gifted', 'refunding'])
/** 匹配同一收礼 Steam 账号下仍生效的游戏订单（同版本/捆绑包/本体游戏，不同 DLC 互不阻塞）。 */
export function findBlockingGameOrder(orders: readonly GameOrder[], option: GamePurchaseOption | null | undefined, recipientSteamId?: string | null): GameOrder | null {
  if (!option || orders.length === 0) return null
  for (const order of orders) {
    if (!BLOCKING_GAME_ORDER_STATUSES.has(order.status)) continue
    if (recipientSteamId && order.recipient_steam_id && order.recipient_steam_id !== recipientSteamId) continue
    if (option.item_type === 'bundle') {
      if (order.item_type === 'bundle' && order.bundle_id != null && option.bundle_id != null && order.bundle_id === option.bundle_id) return order
      continue
    }
    if (order.item_type === 'bundle') continue
    if (option.package_id != null && order.package_id != null && order.package_id === option.package_id) return order
    if (option.target_app_id != null && option.target_app_id > 0) {
      if (order.target_app_id === option.target_app_id) return order
      if (order.target_app_id == null && order.package_id == null && order.app_id === option.target_app_id) return order
    }
  }
  return null
}
const BLOCKING_TAGS: Record<string, string> = { pending_payment: '已下单 · 待审批', paid: '发货中', gifted: '已赠送', refunding: '退款中' }
export const blockingGameOrderTag = (order: GameOrder): string => BLOCKING_TAGS[order.status] ?? '已下单'
const BLOCKING_MESSAGES: Record<string, string> = {
  pending_payment: '该游戏已有待审批订单，请等待管理员审批或前往账号中心取消后再下单。',
  paid: '该游戏已有订单正在审批发货中，请勿重复下单。',
  gifted: '该游戏已赠送至当前绑定的 Steam 账号，不可重复下单。',
  refunding: '该游戏已有订单正在退款处理中，请稍后再试。',
}
export const blockingGameOrderMessage = (order: GameOrder): string =>
  BLOCKING_MESSAGES[order.status] ?? '该游戏已有进行中或已完成的订单，不可重复下单。'
