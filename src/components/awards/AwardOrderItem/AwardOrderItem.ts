import { computed, ref, useId } from 'vue'

import { backendMessage } from '@/api/http'
import type { AwardActionKind, AwardItemStatus, AwardOrder } from '@/types/awards'
import {
  AWARD_ITEM_STATUS_LABELS,
  AWARD_ORDER_STATUS_LABELS,
  awardTitle,
  formatCents,
  formatCompactDateTime,
  formatDateTime,
  formatPoints,
  orderErrorText,
  orderItemErrorText,
  orderPriceText,
} from '@/utils/awards'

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

export type AwardOrderItemEmit = {
  cancel: [order: AwardOrder]
  retry: [order: AwardOrder]
}

type AwardOrderItemEmitFn = {
  (event: 'cancel', order: AwardOrder): void
  (event: 'retry', order: AwardOrder): void
}

const RETRYABLE_ORDER_STATUSES: ReadonlySet<AwardOrder['status']> = new Set([
  'paid',
  'partially_delivered',
  'failed',
])

export function useAwardOrderItemLogic(
  props: Readonly<AwardOrderItemProps>,
  emit: AwardOrderItemEmitFn,
) {
  const isExpanded = ref(false)
  const hoveredEntryId = ref<number | null>(null)
  const detailId = `${useId()}-award-order-detail`

  const orderNumberText = computed(() => `#${props.order.id}`)
  const offlinePendingHint = computed(() =>
    props.order.status === 'pending_payment'
      ? '线下交易中：请完成线下付款并等待管理员按时间顺序审批发货，审批前可主动取消订单。'
      : '',
  )
  const statusLabel = computed(
    () => AWARD_ORDER_STATUS_LABELS[props.order.status] || props.order.status,
  )
  const statusModifierClass = computed(() => `award-order-item__status--${props.order.status}`)
  const targetDisplayName = computed(
    () => props.order.target_personaname || props.order.target_steam_id,
  )
  const targetAccountTooltip = computed(() => {
    const name = props.order.target_personaname
    return name ? `${name} (${props.order.target_steam_id})` : props.order.target_steam_id
  })
  const providerDisplayName = computed(
    () => props.order.provider_nickname || props.order.provider_steam_id,
  )
  const compactCreatedAt = computed(() => formatCompactDateTime(props.order.created_at))
  const formattedCreatedAt = computed(() => formatDateTime(props.order.created_at))
  const formattedPaidAt = computed(() => formatDateTime(props.order.paid_at))
  const formattedDeliveredAt = computed(() => formatDateTime(props.order.delivered_at))
  const formattedExpiresAt = computed(() => formatDateTime(props.order.expires_at))
  const formattedRefundedAt = computed(() => formatDateTime(props.order.refunded_at))
  const refundedAmountText = computed(() =>
    props.order.refunded_cents != null
      ? formatCents(props.order.refunded_cents, props.order.currency)
      : '',
  )
  const refundReasonText = computed(() => {
    const raw = props.order.refund_reason?.trim()
    if (!raw) return ''
    return backendMessage(raw) ?? (/[\u4e00-\u9fff]/.test(raw) ? raw : '已按订单规则原路退款')
  })
  const summaryPrice = computed(() =>
    formatCents(props.order.price_cents, props.order.currency),
  )
  const formattedPrice = computed(() => orderPriceText(props.order))
  const formattedRequiredPoints = computed(() => formatPoints(props.order.required_points))
  const orderErrorMessage = computed(() => orderErrorText(props.order.error))
  const isActionBusy = computed(() => props.busyKind !== null || props.anyBusy)
  const canRetryDelivery = computed(() => RETRYABLE_ORDER_STATUSES.has(props.order.status))

  const entries = computed<AwardOrderEntryView[]>(() =>
    props.order.items.map((item) => {
      const title = awardTitle(item)
      const pointsText = formatPoints(item.points_cost)
      const entryStatusLabel = AWARD_ITEM_STATUS_LABELS[item.status] || item.status
      const errorText = orderItemErrorText(item.error)
      const summaryText = errorText
        ? `${title} · ${pointsText} 点 · ${entryStatusLabel} · ${errorText}`
        : `${title} · ${pointsText} 点 · ${entryStatusLabel}`
      return {
        id: item.id,
        reactionid: item.reactionid,
        title,
        pointsText,
        status: item.status,
        statusLabel: entryStatusLabel,
        errorText,
        summaryText,
      }
    }),
  )

  function toggleExpanded(): void {
    isExpanded.value = !isExpanded.value
    if (!isExpanded.value) {
      hoveredEntryId.value = null
    }
  }

  function handleEntryMouseEnter(id: number): void {
    hoveredEntryId.value = id
  }

  function handleEntryMouseLeave(id: number): void {
    if (hoveredEntryId.value === id) {
      hoveredEntryId.value = null
    }
  }

  function handleCancel(): void {
    emit('cancel', props.order)
  }

  function handleRetry(): void {
    emit('retry', props.order)
  }

  return {
    isExpanded,
    detailId,
    orderNumberText,
    statusLabel,
    statusModifierClass,
    targetDisplayName,
    targetAccountTooltip,
    providerDisplayName,
    compactCreatedAt,
    formattedCreatedAt,
    formattedPaidAt,
    formattedDeliveredAt,
    formattedExpiresAt,
    formattedRefundedAt,
    refundedAmountText,
    refundReasonText,
    summaryPrice,
    formattedPrice,
    formattedRequiredPoints,
    orderErrorMessage,
    offlinePendingHint,
    isActionBusy,
    canRetryDelivery,
    entries,
    hoveredEntryId,
    toggleExpanded,
    handleEntryMouseEnter,
    handleEntryMouseLeave,
    handleCancel,
    handleRetry,
  }
}
