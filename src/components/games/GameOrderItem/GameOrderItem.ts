import { computed, ref, useId } from 'vue'

import type { GameOrder, GameOrderActionKind } from '@/types/orders'
import { formatDateTime } from '@/utils/awards'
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
  const isExpanded = ref(false)
  const detailId = `${useId()}-game-order-detail`

  const orderNumberText = computed(() => `#${props.order.id}`)
  const createdAtText = computed(() => formatGameDateTime(props.order.created_at))
  const fullCreatedAtText = computed(() => formatDateTime(props.order.created_at))
  const fullExpiresAtText = computed(() => formatDateTime(props.order.expires_at))
  const fullPaidAtText = computed(() => formatDateTime(props.order.paid_at))
  const fullGiftedAtText = computed(() => formatDateTime(props.order.gifted_at))
  const priceText = computed(() => gameOrderPriceText(props.order))
  const errorMessage = computed(() => orderErrorText(props.order.error))
  const isBusy = computed(() => props.busyKind !== null || props.anyBusy)
  const shouldShowActions = computed(
    () => props.order.status === 'pending_payment' || props.order.status === 'paid',
  )

  function toggleExpanded(): void {
    isExpanded.value = !isExpanded.value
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
    createdAtText,
    fullCreatedAtText,
    fullExpiresAtText,
    fullPaidAtText,
    fullGiftedAtText,
    priceText,
    errorMessage,
    isBusy,
    shouldShowActions,
    toggleExpanded,
    handlePay,
    handleCancel,
    handleRetry,
  }
}
