import { computed, useId, useTemplateRef } from 'vue'

import { useScrollCue } from '@/composables/useScrollCue'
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
  pay: [order: AwardOrder]
  cancel: [order: AwardOrder]
  retry: [order: AwardOrder]
  refresh: []
  unlock: []
}

type AwardOrdersSectionEmitFn = {
  (event: 'pay', order: AwardOrder): void
  (event: 'cancel', order: AwardOrder): void
  (event: 'retry', order: AwardOrder): void
  (event: 'refresh'): void
  (event: 'unlock'): void
}

export function useAwardOrdersSectionLogic(
  props: Readonly<AwardOrdersSectionProps>,
  emit: AwardOrdersSectionEmitFn,
) {
  const titleId = `${useId()}-orders-title`
  const hasAnyBusyAction = computed(() => props.actionBusy !== null)

  const scrollBodyElement = useTemplateRef<HTMLElement>('scrollBody')
  const {
    overflowing: isScrollOverflowing,
    canScrollUp,
    canScrollDown,
    thumbStyle: scrollThumbStyle,
  } = useScrollCue(scrollBodyElement)

  function getOrderBusyKind(orderId: number): AwardActionKind | null {
    const busyState = props.actionBusy
    return busyState && busyState.orderId === orderId ? busyState.kind : null
  }

  function handlePay(order: AwardOrder): void {
    emit('pay', order)
  }

  function handleCancel(order: AwardOrder): void {
    emit('cancel', order)
  }

  function handleRetry(order: AwardOrder): void {
    emit('retry', order)
  }

  function handleRefresh(): void {
    emit('refresh')
  }

  function handleUnlock(): void {
    emit('unlock')
  }

  return {
    titleId,
    hasAnyBusyAction,
    isScrollOverflowing,
    canScrollUp,
    canScrollDown,
    scrollThumbStyle,
    getOrderBusyKind,
    handlePay,
    handleCancel,
    handleRetry,
    handleRefresh,
    handleUnlock,
  }
}
