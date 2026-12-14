import { backendMessage } from '@/api/http'
import type {
  GameGiftQuote,
  GamePrice,
  GamePurchaseOption,
  GameSummary,
  PurchaseOptionKind,
} from '@/types/games'
import type { GameOrder, GameOrderStatus } from '@/types/orders'
import { formatCents, orderErrorText } from '@/utils/awards'
import { formatShortDateTime } from '@/utils/datetime'
import { safeImageUrl } from '@/utils/url'

export { formatShortDateTime as formatGameDateTime, orderErrorText, safeImageUrl }

export function gamePriceText(price: GamePrice | null): string {
  if (!price) return '暂无价格'
  if (price.final_formatted) return price.final_formatted
  if (price.final_cents !== null) {
    return formatCents(price.final_cents, price.currency ?? '')
  }
  return '暂无价格'
}

export function gamePayablePriceText(price: GamePrice | null): string {
  if (!price) return '暂无价格'
  if (price.payable_formatted) return price.payable_formatted
  if (price.payable_cents != null) {
    return formatCents(price.payable_cents, price.currency ?? '')
  }
  return gamePriceText(price)
}

export function formatGameDiscountRate(rateBps: number | null | undefined): string {
  if (rateBps == null || !Number.isFinite(rateBps) || rateBps <= 0) return ''
  return `${(rateBps / 100).toFixed(2)}%`
}

export function gameOriginalPriceText(price: GamePrice | null): string {
  if (!price || !price.discount_percent || price.discount_percent <= 0) return ''
  if (price.initial_formatted) return price.initial_formatted
  if (price.initial_cents !== null) return formatCents(price.initial_cents, price.currency ?? '')
  return ''
}

export function gameDiscountText(price: GamePrice | null): string {
  if (!price || !price.discount_percent || price.discount_percent <= 0) return ''
  return `-${Math.round(price.discount_percent)}%`
}

export const GAME_ORDER_STATUS_LABELS: Record<GameOrderStatus, string> = {
  pending_payment: '待线下审批',
  paid: '已审批 · 发货中',
  gifted: '已赠送',
  cancelled: '已取消',
  refunding: '退款中…',
  refunded: '已退款',
}

export function gameOrderPriceText(order: GameOrder): string {
  if (order.price_formatted) return order.price_formatted
  return formatCents(order.price_cents, order.currency)
}

/** 构造不可赠送购买项的占位报价，避免各视图重复拼装字面量。 */
export function createBlockedQuote(option: GamePurchaseOption): GameGiftQuote {
  return {
    giftable: false,
    block_reason: 'not_giftable',
    block_message: null,
    required_app_id: null,
    quote_id: null,
    expires_at: null,
    price: null,
    base_cents: null,
    discount_cents: null,
    list_price_cents: option.price?.final_cents ?? null,
    deducted_cents: null,
    included_packages: [],
    purchasable: false,
    purchase_block_reason: 'not_giftable',
  }
}

/** 统一按不可赠送 → 实时报价阻断 → 选项静态阻断的优先级计算提示文案。 */
export function resolveOptionBlockMessage(
  option: GamePurchaseOption | null,
  quote: GameGiftQuote | null,
): string {
  if (!option) return ''
  if (!option.is_giftable) {
    return quoteBlockReasonText('not_giftable')
  }
  if (quote && !quote.giftable) {
    return quoteBlockReasonText(quote.block_reason, quote.block_message)
  }
  if (quote?.giftable && quote.purchasable === false) {
    return quoteBlockReasonText(quote.purchase_block_reason)
  }
  if (!quote && option.purchasable === false) {
    return quoteBlockReasonText(option.purchase_block_reason)
  }
  return ''
}

export function gameNameOf(game: Pick<GameSummary, 'name' | 'app_id'>): string {
  return game.name?.trim() || `App ${game.app_id}`
}

const STEAM_STORE_LINK_RE =
  /(?:https?:\/\/)?(?:www\.)?store\.steampowered\.com\/(?:app|sub|bundle)\/\d+/i
const STEAM_STORE_PREFIX_RE = /^\s*(?:app|sub|package|bundle)\s*[:/\s]+\s*\d+\s*$/i

/** 判断输入是否为 Steam 商店链接或显式 app/sub/bundle 标识。 */
export function isStoreLinkInput(raw: string): boolean {
  const value = raw.trim()
  if (!value) return false
  return STEAM_STORE_LINK_RE.test(value) || STEAM_STORE_PREFIX_RE.test(value)
}

export function purchaseOptionKindLabel(kind: PurchaseOptionKind | string | undefined): string {
  switch (kind) {
    case 'game_edition':
      return '游戏版本'
    case 'bundle_cts':
      return '凑齐一套捆绑包'
    case 'bundle_mpt':
      return '整套捆绑包'
    case 'dlc':
      return 'DLC'
    case 'package':
      return '商店套餐'
    default:
      return '购买项'
  }
}

/** 将试算/购买项阻断原因统一翻译为中文，避免展示未翻译的后端英文。 */
export function quoteBlockReasonText(
  reason: string | null | undefined,
  fallbackDetail?: string | null,
): string {
  switch (reason) {
    case 'missing_base_game':
      return '收礼账号尚未拥有该 DLC 所需的主游戏本体，无法赠送。'
    case 'recipient_already_owns':
      return '收礼账号已拥有该内容（或已拥有整套捆绑包中的部分项目），无法重复赠送。'
    case 'not_giftable':
      return 'Steam 商店限制该项暂不支持作为礼物赠送。'
    case 'insufficient_balance':
      return '当前服务账号余额不足。'
    case 'game_already_ordered':
      if (fallbackDetail?.includes('pending order')) {
        return '该游戏已有待审批订单，请等待管理员审批或取消后再下单。'
      }
      if (fallbackDetail?.includes('already been gifted')) {
        return '该游戏已赠送至当前绑定的 Steam 账号，不可重复下单。'
      }
      return '该游戏已有待审批、发货中或已赠送的订单，不可重复下单。'
    default:
      break
  }
  if (fallbackDetail) {
    const translated = backendMessage(fallbackDetail)
    if (translated) return translated
  }
  return '该项暂不支持赠送，请选择其它购买项。'
}

export function isQuoteFresh(quote: GameGiftQuote | null | undefined): boolean {
  if (!quote || !quote.giftable || !quote.quote_id || !quote.expires_at) return false
  const expiresAtMs = Date.parse(quote.expires_at)
  if (Number.isNaN(expiresAtMs)) return false
  // 预留 15 秒缓冲，临近过期时重新拉一次试算。
  return expiresAtMs - Date.now() > 15_000
}

export function optionRequiresLiveQuote(option: GamePurchaseOption | null | undefined): boolean {
  if (!option) return false
  return option.requires_recipient_quote || option.item_type === 'bundle'
}

const BLOCKING_GAME_ORDER_STATUSES = new Set<GameOrderStatus>([
  'pending_payment',
  'paid',
  'gifted',
  'refunding',
])

/** 匹配同一收礼 Steam 账号下仍生效的游戏订单（与后端判重口径一致：同版本/捆绑包/本体游戏，不同 DLC 互不阻塞）。 */
export function findBlockingGameOrder(
  orders: readonly GameOrder[],
  option: GamePurchaseOption | null | undefined,
  recipientSteamId?: string | null,
): GameOrder | null {
  if (!option || orders.length === 0) return null
  for (const order of orders) {
    if (!BLOCKING_GAME_ORDER_STATUSES.has(order.status)) continue
    if (recipientSteamId && order.recipient_steam_id && order.recipient_steam_id !== recipientSteamId) {
      continue
    }
    if (option.item_type === 'bundle') {
      if (
        order.item_type === 'bundle' &&
        order.bundle_id != null &&
        option.bundle_id != null &&
        order.bundle_id === option.bundle_id
      ) {
        return order
      }
      continue
    }
    if (order.item_type === 'bundle') continue
    if (
      option.package_id != null &&
      order.package_id != null &&
      order.package_id === option.package_id
    ) {
      return order
    }
    if (option.target_app_id != null && option.target_app_id > 0) {
      if (order.target_app_id === option.target_app_id) {
        return order
      }
      if (
        order.target_app_id == null &&
        order.package_id == null &&
        order.app_id === option.target_app_id
      ) {
        return order
      }
    }
  }
  return null
}

export function blockingGameOrderTag(order: GameOrder): string {
  switch (order.status) {
    case 'pending_payment':
      return '已下单 · 待审批'
    case 'paid':
      return '发货中'
    case 'gifted':
      return '已赠送'
    case 'refunding':
      return '退款中'
    default:
      return '已下单'
  }
}

export function blockingGameOrderMessage(order: GameOrder): string {
  switch (order.status) {
    case 'pending_payment':
      return '该游戏已有待审批订单，请等待管理员审批或前往账号中心取消后再下单。'
    case 'paid':
      return '该游戏已有订单正在审批发货中，请勿重复下单。'
    case 'gifted':
      return '该游戏已赠送至当前绑定的 Steam 账号，不可重复下单。'
    case 'refunding':
      return '该游戏已有订单正在退款处理中，请稍后再试。'
    default:
      return '该游戏已有进行中或已完成的订单，不可重复下单。'
  }
}
