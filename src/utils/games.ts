import { backendMessage } from '@/api/http'
import type { GameDetail, GamePrice, GameSummary } from '@/types/games'
import type { GameOrder, GameOrderStatus } from '@/types/orders'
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

/** 后端写回订单的英文 detail 统一走映射；未收录的不直接展示。 */
export function orderErrorText(error: string | null): string {
  if (!error) return ''
  return backendMessage(error) ?? '订单处理失败，请稍后重试。'
}

export function gameNameOf(game: Pick<GameSummary, 'name' | 'app_id'>): string {
  return game.name?.trim() || `App ${game.app_id}`
}
