import { computed, useTemplateRef } from 'vue'

import { useScrollCue } from '@/composables/useScrollCue'
import type { ListStatus } from '@/types/games'
import type { GameOrder, GameOrderActionKind } from '@/types/orders'

export interface GameOrderBusyState {
  orderId: number
  action: GameOrderActionKind
}

export interface GameOrdersSectionProps {
  items: GameOrder[]
  status: ListStatus
  error: string
  actionError: string
  busy: GameOrderBusyState | null
  loaded: boolean
}

export interface GameOrdersSectionEmits {
  (event: 'refresh'): void
  (event: 'pay', order: GameOrder): void
  (event: 'cancel', order: GameOrder): void
  (event: 'retry', order: GameOrder): void
}

export function useGameOrdersSectionLogic(
  props: Readonly<GameOrdersSectionProps>,
  emit: GameOrdersSectionEmits,
) {
  const isLoading = computed(() => props.status === 'loading')
  const shouldShowSkeleton = computed(() => isLoading.value && props.items.length === 0)
  const shouldShowLoadError = computed(
    () => props.status === 'error' && props.items.length === 0,
  )
  const isAnyOrderBusy = computed(() => props.busy !== null)

  const scrollBodyElement = useTemplateRef<HTMLElement>('scrollBody')
  const {
    overflowing: isScrollOverflowing,
    canScrollUp,
    canScrollDown,
    thumbStyle: scrollThumbStyle,
  } = useScrollCue(scrollBodyElement)

  const orderCountText = computed(() => {
    if (props.items.length > 0) return `共 ${props.items.length} 笔`
    if (isLoading.value) return '正在读取…'
    return ''
  })

  const sectionAlertMessage = computed(() => {
    if (props.actionError) return props.actionError
    if (props.status === 'error' && props.items.length > 0) return props.error
    return ''
  })

  function getOrderBusyKind(orderId: number): GameOrderActionKind | null {
    const currentBusy = props.busy
    return currentBusy && currentBusy.orderId === orderId ? currentBusy.action : null
  }

  function handleRefresh(): void {
    emit('refresh')
  }

  function handlePayOrder(order: GameOrder): void {
    emit('pay', order)
  }

  function handleCancelOrder(order: GameOrder): void {
    emit('cancel', order)
  }

  function handleRetryOrder(order: GameOrder): void {
    emit('retry', order)
  }

  return {
    isLoading,
    shouldShowSkeleton,
    shouldShowLoadError,
    isAnyOrderBusy,
    isScrollOverflowing,
    canScrollUp,
    canScrollDown,
    scrollThumbStyle,
    orderCountText,
    sectionAlertMessage,
    getOrderBusyKind,
    handleRefresh,
    handlePayOrder,
    handleCancelOrder,
    handleRetryOrder,
  }
}
