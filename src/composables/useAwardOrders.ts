import {
  cancelAwardOrder,
  fetchAwardOrders,
  payAwardOrder,
  retryAwardOrder,
} from '@/api/awards'
import { useOrderCollection, type OrderActionResult } from '@/framework'
import { useAuthStore } from '@/stores/auth'
import type { AwardActionKind, AwardOrder } from '@/types/awards'

export interface UseAwardOrdersOptions {
  /** 读取订单遇到 401：由宿主清会话并打开登录。 */
  onUnauthorized: () => void
}

export type AwardOrderActionResult = OrderActionResult<AwardOrder>

/** 奖励订单列表与 pay / cancel / retry（基于框架层 `useOrderCollection`）。 */
export function useAwardOrders(options: UseAwardOrdersOptions) {
  const auth = useAuthStore()

  const collection = useOrderCollection<AwardOrder, AwardActionKind>({
    getToken: () => auth.session?.accessToken ?? null,
    fetchList: fetchAwardOrders,
    onUnauthorized: options.onUnauthorized,
    genericLoadError: '读取奖励订单失败，请稍后重试。',
    genericActionError: '订单操作失败，请稍后重试。',
    shouldPoll: (list) =>
      list.some((item) => item.status === 'paid' || item.status === 'delivering'),
  })

  return {
    orders: collection.orders,
    loaded: collection.loaded,
    loading: collection.loading,
    error: collection.error,
    busy: collection.busy,
    load: collection.load,
    reset: collection.reset,
    pay: (order: AwardOrder) => collection.runAction(order, 'pay', payAwardOrder),
    cancel: (order: AwardOrder) => collection.runAction(order, 'cancel', cancelAwardOrder),
    retry: (order: AwardOrder) => collection.runAction(order, 'retry', retryAwardOrder),
  }
}
