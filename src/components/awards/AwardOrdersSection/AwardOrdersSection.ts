import { computed, useId } from 'vue'

import type { AwardActionKind, AwardOrder } from '@/types/awards'

export interface AwardOrdersSectionProps {
  orders: AwardOrder[]
  statusLine: string
  loaded: boolean
  locked: boolean
  loading?: boolean
  actionBusy: { orderId: number; kind: AwardActionKind } | null
}
export type AwardOrdersSectionEmit = {
  cancel: [order: AwardOrder]
  retry: [order: AwardOrder]
  refresh: []
  unlock: []
}
type AwardOrdersSectionEmitFn = {
  (event: 'cancel', order: AwardOrder): void
  (event: 'retry', order: AwardOrder): void
  (event: 'refresh'): void
  (event: 'unlock'): void
}
const COLUMNS = ['订单号', '账号', '付款', '时间', '状态', ''] as const
export function useAwardOrdersSectionLogic(
  props: Readonly<AwardOrdersSectionProps>,
  emit: AwardOrdersSectionEmitFn,
) {
  const titleId = `${useId()}-orders-title`
  const hasAnyBusyAction = computed(() => props.actionBusy !== null)
  function getOrderBusyKind(orderId: number): AwardActionKind | null {
    const busyState = props.actionBusy
    return busyState && busyState.orderId === orderId ? busyState.kind : null
  }
  return {
    titleId,
    columns: COLUMNS,
    hasAnyBusyAction,
    getOrderBusyKind,
    handleCancel: (order: AwardOrder) => emit('cancel', order),
    handleRetry: (order: AwardOrder) => emit('retry', order),
    handleRefresh: () => emit('refresh'),
    handleUnlock: () => emit('unlock'),
  }
}