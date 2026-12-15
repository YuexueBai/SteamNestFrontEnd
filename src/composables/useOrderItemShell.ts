import { computed, ref, useId } from 'vue'

import { backendMessage } from '@/api/http'
import { formatCents } from '@/utils/awards'

export const OFFLINE_PENDING_HINT = '线下交易中：请完成线下付款并等待管理员按时间顺序审批发货，审批前可主动取消订单。'
export interface OrderDetailRow { label: string; text?: string; sub?: string; mono?: boolean; timeText?: string; timeIso?: string | null; extra?: string }
export interface OrderItemShellProps<TOrder extends { id: number; refund_reason?: string | null; refunded_cents?: number | null; currency?: string | null }> {
  order: TOrder
  busyKind: string | null
  anyBusy: boolean
}
export function appendOrderTimeRow(rows: OrderDetailRow[], label: string, value: string, iso: string | null): void {
  if (value) rows.push({ label, timeText: value, timeIso: iso })
}
export function formatRefundReason(rawValue: string | null | undefined): string {
  const raw = rawValue?.trim()
  if (!raw) return ''
  return backendMessage(raw) ?? (/[\u4e00-\u9fff]/.test(raw) ? raw : '已按订单规则原路退款')
}
export interface OrderItemShellCallbacks {
  onCancel: () => void
  onRetry: () => void
}
/** 奖励订单与游戏订单行共享的展开 / 动作 / 退款原因逻辑。 */
export function useOrderItemShell<TOrder extends { id: number; refund_reason?: string | null; refunded_cents?: number | null; currency?: string | null }>(
  props: Readonly<OrderItemShellProps<TOrder>>,
  callbacks: OrderItemShellCallbacks,
  detailSuffix: string,
) {
  const isExpanded = ref(false)
  const detailId = `${useId()}-${detailSuffix}`
  const orderNumberText = computed(() => `#${props.order.id}`)
  const isActionBusy = computed(() => props.busyKind !== null || props.anyBusy)
  const refundReasonText = computed(() => formatRefundReason(props.order.refund_reason))
  const refundedAmountText = computed(() => props.order.refunded_cents != null ? formatCents(props.order.refunded_cents, props.order.currency ?? 'CNY') : '')
  function toggleExpanded(): void { isExpanded.value = !isExpanded.value }
  return {
    isExpanded,
    detailId,
    orderNumberText,
    isActionBusy,
    refundReasonText, refundedAmountText,
    toggleExpanded,
    handleCancel: callbacks.onCancel,
    handleRetry: callbacks.onRetry,
  }
}