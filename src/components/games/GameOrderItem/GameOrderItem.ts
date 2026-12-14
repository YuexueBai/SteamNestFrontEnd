import { computed } from 'vue'

import { OFFLINE_PENDING_HINT, appendOrderTimeRow, useOrderItemShell, type OrderDetailRow } from '@/composables/useOrderItemShell'
import type { GameOrder, GameOrderActionKind } from '@/types/orders'
import { formatCents, formatDateTime } from '@/utils/awards'
import { formatGameDateTime, formatGameDiscountRate, gameOrderPriceText, orderErrorText } from '@/utils/games'

export interface GameOrderItemProps {
  order: GameOrder
  busyKind: GameOrderActionKind | null
  anyBusy: boolean
}
export interface GameOrderItemEmits {
  (event: 'cancel', order: GameOrder): void
  (event: 'retry', order: GameOrder): void
}
const PURCHASE_STATUS_HINTS: Record<string, string> = {
  purchasing: '正在向 Steam 采购并赠送，状态将自动更新…',
  unconfirmed: 'Steam 采购结果正在自动核对账单，请勿重复操作…',
  purchased: 'Steam 采购已完成，正在同步赠送记录…',
}
export function useGameOrderItemLogic(props: Readonly<GameOrderItemProps>, emit: GameOrderItemEmits) {
  const shell = useOrderItemShell(props, { onCancel: () => emit('cancel', props.order), onRetry: () => emit('retry', props.order) }, 'game-order-detail')
  const displayName = computed(() => props.order.option_name?.trim() || props.order.game_name?.trim() || `App ${props.order.app_id}`)
  const targetIdentifierText = computed(() => {
    if (props.order.item_type === 'bundle' && props.order.bundle_id) return `Bundle #${props.order.bundle_id}`
    if (props.order.package_id) return `Package #${props.order.package_id}`
    return props.order.app_id > 0 ? `App ${props.order.app_id}` : ''
  })
  const createdAtText = computed(() => formatGameDateTime(props.order.created_at))
  const fullCreatedAtText = computed(() => formatDateTime(props.order.created_at))
  const priceText = computed(() => gameOrderPriceText(props.order))
  const steamPriceText = computed(() => {
    const cents = props.order.steam_price_cents
    if (cents == null || cents <= props.order.price_cents) return ''
    return formatCents(cents, props.order.currency)
  })
  const discountRateLabel = computed(() => (steamPriceText.value ? formatGameDiscountRate(props.order.discount_rate_bps) : ''))
  const purchaseStatus = computed(() => props.order.purchase_status ?? 'none')
  const purchaseStatusHint = computed(() => {
    const status = props.order.status
    if (status === 'pending_payment') return OFFLINE_PENDING_HINT
    if (status === 'refunding') return '正在处理退款，状态将自动更新…'
    if (status !== 'paid') return ''
    return PURCHASE_STATUS_HINTS[purchaseStatus.value] ?? ''
  })
  const errorMessage = computed(() => orderErrorText(props.order.purchase_error || props.order.error))
  const canRetryGift = computed(() => props.order.status === 'paid' && !['purchasing', 'unconfirmed', 'purchased'].includes(purchaseStatus.value))
  const shouldShowActions = computed(() => props.order.status === 'pending_payment' || canRetryGift.value)
  const detailRows = computed<OrderDetailRow[]>(() => {
    const order = props.order
    const rows: OrderDetailRow[] = [
      { label: '订单号', text: shell.orderNumberText.value, mono: true },
      { label: '付款金额', text: priceText.value },
    ]
    if (steamPriceText.value) {
      rows.push({ label: 'Steam 价格', text: `${steamPriceText.value}${discountRateLabel.value ? ` · ${discountRateLabel.value}` : ''}` })
    }
    rows.push(
      { label: '购买内容', text: displayName.value, sub: targetIdentifierText.value },
      { label: '收礼账号', text: order.recipient_steam_id, mono: true },
    )
    if (order.service_steam_id) rows.push({ label: '服务账号', text: order.service_steam_id, mono: true })
    appendOrderTimeRow(rows, '下单时间', fullCreatedAtText.value, order.created_at)
    if (order.status === 'pending_payment') appendOrderTimeRow(rows, '支付截止', formatDateTime(order.expires_at), order.expires_at)
    appendOrderTimeRow(rows, '支付时间', formatDateTime(order.paid_at), order.paid_at)
    appendOrderTimeRow(rows, '赠送时间', formatDateTime(order.gifted_at), order.gifted_at)
    const refundedAtText = formatDateTime(order.refunded_at)
    if (refundedAtText) rows.push({ label: '退款时间', timeText: refundedAtText, timeIso: order.refunded_at, extra: shell.refundedAmountText.value })
    if (order.refund_reference) rows.push({ label: '退款单号', text: order.refund_reference, mono: true })
    if (shell.refundReasonText.value) rows.push({ label: '退款原因', text: shell.refundReasonText.value })
    if (order.purchase_reference) rows.push({ label: 'Steam 交易号', text: order.purchase_reference, mono: true })
    if (order.gift_id) rows.push({ label: '礼物单号', text: order.gift_id, mono: true })
    return rows
  })
  return {
    ...shell, displayName, targetIdentifierText, createdAtText, fullCreatedAtText, detailRows,
    purchaseStatusHint, priceText, steamPriceText, discountRateLabel, errorMessage, shouldShowActions,
  }
}