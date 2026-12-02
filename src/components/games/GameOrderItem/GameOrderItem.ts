import { computed } from 'vue'

import type { GameOrder, GameOrderActionKind } from '@/types/orders'
import { formatGameDateTime, gameOrderPriceText, orderErrorText } from '@/utils/games'

export interface GameOrderItemProps {
  order: GameOrder
  busyKind: GameOrderActionKind | null
  anyBusy: boolean
}

export interface GameOrderItemEmits {
  (event: 'pay', order: GameOrder): void
  (event: 'cancel', order: GameOrder): void
  (event: 'retry', order: GameOrder): void
}

export function useGameOrderItemLogic(
  props: Readonly<GameOrderItemProps>,
  emit: GameOrderItemEmits,
) {
  const createdAtText = computed(() => formatGameDateTime(props.order.created_at))
  const expiresAtText = computed(() => formatGameDateTime(props.order.expires_at))
  const priceText = computed(() => gameOrderPriceText(props.order))
  const errorMessage = computed(() => orderErrorText(props.order.error))
  const isBusy = computed(() => props.busyKind !== null || props.anyBusy)
  const shouldShowActions = computed(
    () => props.order.status === 'pending_payment' || props.order.status === 'paid',
  )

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
    createdAtText,
    expiresAtText,
    priceText,
    errorMessage,
    isBusy,
    shouldShowActions,
    handlePay,
    handleCancel,
    handleRetry,
  }
}
