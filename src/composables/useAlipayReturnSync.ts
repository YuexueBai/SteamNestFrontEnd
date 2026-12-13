import { ref, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { ApiError } from '@/api/http'
import {
  fetchPaymentConfig,
  syncAlipayOrder,
  type PaymentConfig,
  type PaymentOrderType,
} from '@/api/payments'
import { broadcastAlipayReturn } from '@/stores/alipayPayment'
import { useAuthStore } from '@/stores/auth'

export interface UseAlipayReturnSyncOptions {
  activeOrderTab: Ref<'game' | 'award'>
  getPendingOrderIds: (orderType: PaymentOrderType) => number[]
  reloadOrders: (orderType: PaymentOrderType) => void
  onNotify: (message: string, variant?: 'success' | 'error') => void
  onUnauthorized: () => void
}

const PAYMENT_RETURN_ERRORS: Record<string, string> = {
  invalid_signature: '支付宝回跳验签失败，请联系管理员或在订单中刷新核对。',
  app_id_mismatch: '支付宝应用标识不匹配，无法确认付款。',
  seller_id_mismatch: '支付宝收款商户标识不匹配，已拦截入账。',
  order_not_found: '未找到对应的支付订单。',
  amount_mismatch: '支付宝实付金额与订单金额不一致，已拦截入账。',
  order_expired: '订单已超过支付时限，请核对支付宝扣款记录。',
  order_expired_refunded: '订单已超过支付时限，支付宝款项已自动原路退回。',
  order_refunding: '该订单正在自动原路退款处理中，请稍后刷新查看结果。',
  order_refunded: '该订单已完成原路退款。',
  rate_limited: '支付回跳请求过于频繁，请稍后刷新订单列表查看状态。',
  not_configured: '支付宝支付暂不可用，请稍后再试或联系管理员。',
}

/**
 * 支付宝同步回跳 URL 核验与待支付订单批量同步：
 * 独立于账号中心视图逻辑，确保回跳参数必须经后端 `syncAlipayOrder` 核验后才广播和提示。
 */
export function useAlipayReturnSync(options: UseAlipayReturnSyncOptions) {
  const authStore = useAuthStore()
  const route = useRoute()
  const router = useRouter()

  const paymentConfig = ref<PaymentConfig | null>(null)

  async function ensurePaymentConfig(force = false): Promise<PaymentConfig | null> {
    try {
      const cfg = await fetchPaymentConfig(force)
      paymentConfig.value = cfg
      return cfg
    } catch {
      return paymentConfig.value
    }
  }

  async function handleAlipayReturnQuery(): Promise<void> {
    const paymentState = typeof route.query.payment === 'string' ? route.query.payment : ''
    if (!paymentState) return

    const orderTab: PaymentOrderType = route.query.orders === 'game' ? 'game' : 'award'
    const rawOrderId =
      typeof route.query.order_id === 'string' ? Number(route.query.order_id) : Number.NaN
    const orderId = Number.isInteger(rawOrderId) && rawOrderId > 0 ? rawOrderId : null
    const reason = typeof route.query.reason === 'string' ? route.query.reason : ''

    options.activeOrderTab.value = orderTab

    // 清理回跳 query，避免用户手动刷新页面时重复触发提示。
    const cleanedQuery = { ...route.query }
    delete cleanedQuery.payment
    delete cleanedQuery.order_id
    delete cleanedQuery.reason
    if (orderTab === 'game') cleanedQuery.orders = 'game'
    else delete cleanedQuery.orders
    void router.replace({ query: cleanedQuery })

    if (paymentState === 'success') {
      // 不盲信 URL 中的 payment=success（防止手工构造链接误导或跨账号伪造），
      // 必须经服务端 syncAlipayOrder 核验订单归属与真实付款状态后再提示并广播。
      const token = authStore.session?.accessToken
      if (token && orderId) {
        try {
          const synced = await syncAlipayOrder(token, orderTab, orderId)
          if (synced.paid) {
            broadcastAlipayReturn({ orderType: orderTab, orderId, payment: 'success' })
            options.onNotify(
              synced.message || `支付宝支付成功，订单 #${orderId} 已进入交付流程。`,
            )
          } else {
            options.onNotify(
              synced.message || `订单 #${orderId} 尚未核实付款，请刷新查看最新状态。`,
              'error',
            )
          }
        } catch (caught) {
          if (caught instanceof ApiError && caught.status === 401) {
            options.onUnauthorized()
            return
          }
          options.onNotify('未能核实该订单的支付状态，请刷新订单列表核对。', 'error')
        }
        options.reloadOrders(orderTab)
        return
      }
      if (authStore.isAuthenticated) {
        options.onNotify('请查看下方订单列表以确认最新支付状态。')
        options.reloadOrders(orderTab)
      }
      return
    }

    if (paymentState === 'pending') {
      const token = authStore.session?.accessToken
      if (token && orderId) {
        try {
          const synced = await syncAlipayOrder(token, orderTab, orderId)
          if (synced.paid) {
            broadcastAlipayReturn({ orderType: orderTab, orderId, payment: 'success' })
            options.onNotify(`支付宝支付已确认，订单 #${orderId} 正在处理交付。`)
            options.reloadOrders(orderTab)
            return
          }
          options.onNotify(synced.message || '支付宝尚未确认该笔付款，请稍后刷新核对。', 'error')
        } catch {
          options.onNotify('支付宝付款确认中，请稍后点击刷新查看订单状态。', 'error')
        }
      } else {
        options.onNotify('支付宝付款尚未确认，请稍后点击刷新查看订单状态。', 'error')
      }
      if (authStore.isAuthenticated) options.reloadOrders(orderTab)
      return
    }

    broadcastAlipayReturn({ orderType: orderTab, orderId, payment: 'error', reason })
    const message = PAYMENT_RETURN_ERRORS[reason] || '支付宝回跳校验失败，请刷新订单核对状态。'
    options.onNotify(message, 'error')
    if (authStore.isAuthenticated) options.reloadOrders(orderTab)
  }

  async function syncPendingAlipayOrders(orderType: PaymentOrderType): Promise<boolean> {
    const token = authStore.session?.accessToken
    if (!token) return false
    const cfg = await ensurePaymentConfig()
    if (!cfg?.alipay_enabled) return false

    const pendingIds = options.getPendingOrderIds(orderType).slice(0, 3)
    if (pendingIds.length === 0) return false

    let anyConfirmed = false
    for (const id of pendingIds) {
      try {
        const res = await syncAlipayOrder(token, orderType, id)
        if (res.paid) anyConfirmed = true
      } catch (caught) {
        if (caught instanceof ApiError && caught.status === 401) {
          options.onUnauthorized()
          return false
        }
      }
    }
    return anyConfirmed
  }

  return {
    ensurePaymentConfig,
    handleAlipayReturnQuery,
    syncPendingAlipayOrders,
  }
}
