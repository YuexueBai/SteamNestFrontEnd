import { computed, ref, useId } from 'vue'

import type { AwardActionKind, AwardOrder, AwardOrderItem } from '@/types/awards'
import {
  AWARD_ITEM_STATUS_LABELS,
  AWARD_ORDER_STATUS_LABELS,
  formatCents,
  formatCompactDateTime,
  formatDateTime,
  formatPoints,
  orderErrorText,
  orderItemErrorText,
  orderPriceText,
} from '@/utils/awards'

export interface AwardOrderItemProps {
  order: AwardOrder
  busyKind: AwardActionKind | null
  anyBusy: boolean
}

export type AwardOrderItemEmit = {
  pay: [order: AwardOrder]
  cancel: [order: AwardOrder]
  retry: [order: AwardOrder]
}

type AwardOrderItemEmitFn = {
  (event: 'pay', order: AwardOrder): void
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
  const detailId = `${useId()}-award-order-detail`

  const orderNumberText = computed(() => `#${props.order.id}`)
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
  const summaryPrice = computed(() =>
    props.order.free_mode ? '免费' : formatCents(props.order.price_cents, props.order.currency),
  )
  const formattedPrice = computed(() => orderPriceText(props.order))
  const formattedRequiredPoints = computed(() => formatPoints(props.order.required_points))
  const orderErrorMessage = computed(() => orderErrorText(props.order.error))
  const isActionBusy = computed(() => props.busyKind !== null || props.anyBusy)
  const canRetryDelivery = computed(() => RETRYABLE_ORDER_STATUSES.has(props.order.status))

  function toggleExpanded(): void {
    isExpanded.value = !isExpanded.value
  }

  function formatEntrySummary(item: AwardOrderItem): string {
    const title = item.title || `社区奖励 ${item.reactionid}`
    const points = formatPoints(item.points_cost)
    const status = AWARD_ITEM_STATUS_LABELS[item.status] || item.status
    const error = orderItemErrorText(item.error)
    return error
      ? `${title} · ${points} 点 · ${status} · ${error}`
      : `${title} · ${points} 点 · ${status}`
  }

  function handlePay(): void {
    emit('pay', props.order)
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
    summaryPrice,
    formattedPrice,
    formattedRequiredPoints,
    orderErrorMessage,
    isActionBusy,
    canRetryDelivery,
    toggleExpanded,
    formatEntrySummary,
    handlePay,
    handleCancel,
    handleRetry,
  }
}
