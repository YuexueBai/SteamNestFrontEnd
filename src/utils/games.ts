import { backendMessage } from '@/api/http'
import type { GameDetail, GamePrice, GameSummary } from '@/types/games'
import type { GameOrder, GameOrderStatus } from '@/types/orders'
import type { SteamGiftStatus } from '@/types/gifts'
import { formatCents } from '@/utils/awards'

/** 图片只接受 http(s)；http 升级为 https，伪协议与空值返回空串。 */
export function safeImageUrl(raw: string | null | undefined): string {
  const value = raw?.trim()
  if (!value) return ''
  try {
    const url = new URL(value)
    if (url.protocol === 'http:') {
      url.protocol = 'https:'
      return url.toString()
    }
    if (url.protocol === 'https:') return url.toString()
    return ''
  } catch {
    return ''
  }
}

export function gameInitial(name: string | null | undefined): string {
  const value = name?.trim()
  return value ? value.slice(0, 1).toUpperCase() : '?'
}

export function gamePriceText(price: GamePrice | null): string {
  if (!price) return '暂无价格'
  if (price.final_formatted) return price.final_formatted
  if (price.final_cents !== null) {
    return formatCents(price.final_cents, price.currency ?? '')
  }
  return '暂无价格'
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

export function gameStockText(available: number | null | undefined): string {
  const count = Number(available ?? 0) || 0
  return count > 0 ? `服务账号库存 ${count} 份` : '暂时无库存'
}

export function gameDescription(detail: GameDetail | null): string {
  if (!detail) return ''
  return (detail.short_description || detail.description || '').trim()
}

export const GAME_ORDER_STATUS_LABELS: Record<GameOrderStatus, string> = {
  pending_payment: '待支付',
  paid: '已支付 · 待赠送',
  gifted: '已赠送',
  cancelled: '已取消',
}

export const STEAM_GIFT_STATUS_LABELS: Record<SteamGiftStatus, string> = {
  pending: '处理中',
  sent: '已赠送',
  failed: '赠送失败',
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** 界面统一用 `MM-DD HH:mm`，本地时间；无效值返回空串。 */
export function formatGameDateTime(iso: string | null | undefined): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(
    date.getMinutes(),
  )}`
}

export function gameOrderPriceText(order: GameOrder): string {
  if (order.price_formatted) return order.price_formatted
  return formatCents(order.price_cents, order.currency)
}

/** 后端写回订单/礼物的英文 detail 统一走映射；未收录的不直接展示。 */
export function orderErrorText(error: string | null): string {
  if (!error) return ''
  return backendMessage(error) ?? '订单处理失败，请稍后重试。'
}

export function giftErrorText(error: string | null): string {
  if (!error) return ''
  return backendMessage(error) ?? '赠送失败，请稍后重试。'
}

export function isGiftId(value: string): boolean {
  return /^\d{1,32}$/.test(value)
}

/**
 * 把常见 Steam 输入归一化成 SteamID64：
 * 17 位 ID、资料链接中的 ID、STEAM_0:A:B、[U:1:N]。
 * 无法识别时返回空串，由调用方决定是否继续交给后端校验。
 */
export function normalizeSteamId64(value: string): string {
  const raw = value.trim()
  if (!raw) return ''

  const direct = raw.match(/\d{17}/)
  if (direct) return direct[0]

  const steam0 = raw.match(/^STEAM_([01]):([01]):(\d+)$/i)
  if (steam0) {
    const auth = BigInt(steam0[1])
    const account = BigInt(steam0[3]) * 2n + auth
    return (76561197960265728n + account).toString()
  }

  const universe = raw.match(/^\[U:1:(\d+)\]$/i)
  if (universe) {
    return (76561197960265728n + BigInt(universe[1])).toString()
  }

  return ''
}

/** 判断手动填写的收礼人是否就是当前绑定账号（支持裸 ID、链接、STEAM_0 与 [U:1:]）。 */
export function isSelfSteamId(value: string, selfSteamId: string): boolean {
  const self = normalizeSteamId64(selfSteamId) || selfSteamId.trim()
  if (!self) return false
  const candidate = normalizeSteamId64(value) || value.trim()
  return Boolean(candidate) && candidate === self
}

export function gameNameOf(game: Pick<GameSummary, 'name' | 'app_id'>): string {
  return game.name?.trim() || `App ${game.app_id}`
}
