import { computed, ref, useId } from 'vue'

import { backendMessage } from '@/api/http'
import type { GameOrder, GameOrderActionKind } from '@/types/orders'
import { formatCents, formatDateTime } from '@/utils/awards'
import {
  formatGameDateTime,
  formatGameDiscountRate,
  gameOrderPriceText,
  orderErrorText,
} from '@/utils/games'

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
  const displayName = computed(
    () => props.order.option_name?.trim() || props.order.game_name?.trim() || `App ${props.order.app_id}`,
  )
  const targetIdentifierText = computed(() => {
    if (props.order.item_type === 'bundle' && props.order.bundle_id) {
      return `Bundle #${props.order.bundle_id}`
    }
    if (props.order.package_id) {
      return `Package #${props.order.package_id}`
    }
    return props.order.app_id > 0 ? `App ${props.order.app_id}` : ''
  })
  const createdAtText = computed(() => formatGameDateTime(props.order.created_at))
  const fullCreatedAtText = computed(() => formatDateTime(props.order.created_at))
  const fullExpiresAtText = computed(() => formatDateTime(props.order.expires_at))
  const fullPaidAtText = computed(() => formatDateTime(props.order.paid_at))
  const fullGiftedAtText = computed(() => formatDateTime(props.order.gifted_at))
  const fullRefundedAtText = computed(() => formatDateTime(props.order.refunded_at))
  const refundedAmountText = computed(() =>
    props.order.refunded_cents != null
      ? formatCents(props.order.refunded_cents, props.order.currency)
      : '',
  )
  const priceText = computed(() => gameOrderPriceText(props.order))
  const steamPriceText = computed(() => {
    const cents = props.order.steam_price_cents
    if (cents == null || cents <= props.order.price_cents) return ''
    return formatCents(cents, props.order.currency)
  })
  const discountRateLabel = computed(() =>
    steamPriceText.value ? formatGameDiscountRate(props.order.discount_rate_bps) : '',
  )
  const refundReasonText = computed(() => {
    const raw = props.order.refund_reason?.trim()
    if (!raw) return ''
    return backendMessage(raw) ?? (/[\u4e00-\u9fff]/.test(raw) ? raw : '已按订单规则原路退款')
  })
  const purchaseStatus = computed(() => props.order.purchase_status ?? 'none')
  const purchaseStatusHint = computed(() => {
    if (props.order.status === 'refunding') {
      return '正在原路退回支付宝款项，状态将自动更新…'
    }
    if (props.order.status !== 'paid') return ''
    if (purchaseStatus.value === 'purchasing') {
      return '正在向 Steam 采购并赠送，状态将自动更新…'
    }
    if (purchaseStatus.value === 'unconfirmed') {
      return 'Steam 采购结果正在自动核对账单，请勿重复操作…'
    }
    if (purchaseStatus.value === 'purchased') {
      return 'Steam 采购已完成，正在同步赠送记录…'
    }
    return ''
  })
  const errorMessage = computed(() => orderErrorText(props.order.purchase_error || props.order.error))
  const isBusy = computed(() => props.busyKind !== null || props.anyBusy)
  const canRetryGift = computed(
    () =>
      props.order.status === 'paid' &&
      purchaseStatus.value !== 'purchasing' &&
      purchaseStatus.value !== 'unconfirmed' &&
      purchaseStatus.value !== 'purchased',
  )
  const shouldShowActions = computed(
    () => props.order.status === 'pending_payment' || canRetryGift.value,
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
    displayName,
    targetIdentifierText,
    createdAtText,
    fullCreatedAtText,
    fullExpiresAtText,
    fullPaidAtText,
    fullGiftedAtText,
    fullRefundedAtText,
    refundedAmountText,
    refundReasonText,
    purchaseStatusHint,
    priceText,
    steamPriceText,
    discountRateLabel,
    errorMessage,
    isBusy,
    shouldShowActions,
    toggleExpanded,
    handlePay,
    handleCancel,
    handleRetry,
  }
}
