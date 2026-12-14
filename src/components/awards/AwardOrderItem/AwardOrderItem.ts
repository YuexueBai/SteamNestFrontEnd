import { computed, ref } from 'vue'

import { OFFLINE_PENDING_HINT, appendOrderTimeRow, useOrderItemShell, type OrderDetailRow } from '@/composables/useOrderItemShell'
import type { AwardActionKind, AwardItemStatus, AwardOrder } from '@/types/awards'
import { AWARD_ITEM_STATUS_LABELS, AWARD_ORDER_STATUS_LABELS, awardTitle, formatCents, formatCompactDateTime, formatDateTime, formatPoints, orderErrorText, orderItemErrorText, orderPriceText } from '@/utils/awards'

export interface AwardOrderEntryView {
  id: number
  reactionid: string
  title: string
  pointsText: string
  status: AwardItemStatus
  statusLabel: string
  errorText: string
  summaryText: string
}
export interface AwardOrderItemProps {
  order: AwardOrder
  busyKind: AwardActionKind | null
  anyBusy: boolean
}
export type AwardOrderItemEmit = { cancel: [order: AwardOrder]; retry: [order: AwardOrder] }
type AwardOrderItemEmitFn = {
  (event: 'cancel', order: AwardOrder): void
  (event: 'retry', order: AwardOrder): void
}
const RETRYABLE_ORDER_STATUSES: ReadonlySet<AwardOrder['status']> = new Set(['paid', 'partially_delivered', 'failed'])
export function useAwardOrderItemLogic(props: Readonly<AwardOrderItemProps>, emit: AwardOrderItemEmitFn) {
  const shell = useOrderItemShell(props, { onCancel: () => emit('cancel', props.order), onRetry: () => emit('retry', props.order) }, 'award-order-detail')
  const hoveredEntryId = ref<number | null>(null)
  const statusLabel = computed(() => AWARD_ORDER_STATUS_LABELS[props.order.status] || props.order.status)
  const statusModifierClass = computed(() => `award-order-item__status--${props.order.status}`)
  const targetDisplayName = computed(() => props.order.target_personaname || props.order.target_steam_id)
  const targetAccountTooltip = computed(() => {
    const name = props.order.target_personaname
    return name ? `${name} (${props.order.target_steam_id})` : props.order.target_steam_id
  })
  const providerDisplayName = computed(() => props.order.provider_nickname || props.order.provider_steam_id)
  const compactCreatedAt = computed(() => formatCompactDateTime(props.order.created_at))
  const summaryPrice = computed(() => formatCents(props.order.price_cents, props.order.currency))
  const formattedPrice = computed(() => orderPriceText(props.order))
  const formattedRequiredPoints = computed(() => formatPoints(props.order.required_points))
  const formattedCreatedAt = computed(() => formatDateTime(props.order.created_at))
  const orderErrorMessage = computed(() => orderErrorText(props.order.error))
  const offlinePendingHint = computed(() => (props.order.status === 'pending_payment' ? OFFLINE_PENDING_HINT : ''))
  const canRetryDelivery = computed(() => RETRYABLE_ORDER_STATUSES.has(props.order.status))
  const detailRows = computed<OrderDetailRow[]>(() => {
    const order = props.order
    const rows: OrderDetailRow[] = [
      { label: '订单号', text: shell.orderNumberText.value, mono: true },
      { label: '付款金额', text: `${formattedPrice.value}（${formattedRequiredPoints.value} 点）` },
      { label: '收礼账号', text: targetDisplayName.value, sub: order.target_personaname ? order.target_steam_id : '' },
      { label: '服务账号', text: providerDisplayName.value, sub: order.provider_nickname ? order.provider_steam_id : '' },
    ]
    appendOrderTimeRow(rows, '下单时间', formattedCreatedAt.value, order.created_at)
    if (order.status === 'pending_payment') appendOrderTimeRow(rows, '支付截止', formatDateTime(order.expires_at), order.expires_at)
    appendOrderTimeRow(rows, '支付时间', formatDateTime(order.paid_at), order.paid_at)
    appendOrderTimeRow(rows, '交付时间', formatDateTime(order.delivered_at), order.delivered_at)
    if (order.payment_reference) rows.push({ label: '支付单号', text: order.payment_reference, mono: true })
    const refundedAtText = formatDateTime(order.refunded_at)
    if (refundedAtText || shell.refundedAmountText.value) {
      rows.push({ label: '退款信息', timeText: refundedAtText, timeIso: refundedAtText ? order.refunded_at : undefined, extra: shell.refundedAmountText.value })
    }
    if (order.refund_reference) rows.push({ label: '退款单号', text: order.refund_reference, mono: true })
    if (shell.refundReasonText.value) rows.push({ label: '退款原因', text: shell.refundReasonText.value })
    return rows
  })
  const entries = computed<AwardOrderEntryView[]>(() =>
    props.order.items.map((item) => {
      const title = awardTitle(item)
      const pointsText = formatPoints(item.points_cost)
      const statusLabelText = AWARD_ITEM_STATUS_LABELS[item.status] || item.status
      const errorText = orderItemErrorText(item.error)
      return {
        id: item.id, reactionid: item.reactionid, title, pointsText, status: item.status,
        statusLabel: statusLabelText, errorText,
        summaryText: [title, `${pointsText} 点`, statusLabelText, errorText].filter(Boolean).join(' · '),
      }
    }),
  )
  function toggleExpanded(): void {
    shell.toggleExpanded()
    if (!shell.isExpanded.value) hoveredEntryId.value = null
  }
  function handleEntryMouseLeave(id: number): void { if (hoveredEntryId.value === id) hoveredEntryId.value = null }
  return {
    ...shell, isExpanded: shell.isExpanded, statusLabel, statusModifierClass, targetDisplayName,
    targetAccountTooltip, compactCreatedAt, summaryPrice, formattedPrice, formattedCreatedAt, detailRows,
    orderErrorMessage, offlinePendingHint, canRetryDelivery, entries, hoveredEntryId, toggleExpanded,
    handleEntryMouseEnter: (id: number) => { hoveredEntryId.value = id }, handleEntryMouseLeave,
  }
}