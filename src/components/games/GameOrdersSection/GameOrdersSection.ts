import { computed } from 'vue'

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
  (event: 'cancel', order: GameOrder): void
  (event: 'retry', order: GameOrder): void
}
const COLUMNS = ['订单号', '游戏 / 账号', '付款', '时间', '状态', ''] as const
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
  return {
    columns: COLUMNS,
    isLoading,
    shouldShowSkeleton,
    shouldShowLoadError,
    isAnyOrderBusy,
    orderCountText,
    sectionAlertMessage,
    getOrderBusyKind,
    handleRefresh: () => emit('refresh'),
    handleCancelOrder: (order: GameOrder) => emit('cancel', order),
    handleRetryOrder: (order: GameOrder) => emit('retry', order),
  }
}