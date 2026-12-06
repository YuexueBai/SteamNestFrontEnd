import { defineStore } from 'pinia'
import { ref } from 'vue'

import { ApiError } from '@/api/http'
import {
  createAlipayCheckout,
  fetchPaymentConfig,
  syncAlipayOrder,
  type AlipayCheckout,
  type AlipaySyncResult,
  type PaymentOrderType,
} from '@/api/payments'
import { useBackoffPolling } from '@/framework/useBackoffPolling'
import { useAuthStore } from '@/stores/auth'

export interface OpenAlipayQrOptions {
  orderType: PaymentOrderType
  orderId: number
  onPaid?: (result: AlipaySyncResult) => void
  onUnauthorized?: () => void
}

export type OpenAlipayQrResult =
  | { opened: true; paidImmediately?: boolean }
  | { opened: false }

const POLL_INTERVAL_MS = 2500

export const useAlipayPaymentStore = defineStore('alipayPayment', () => {
  const authStore = useAuthStore()

  const isOpen = ref(false)
  const loading = ref(false)
  const paid = ref(false)
  const checkout = ref<AlipayCheckout | null>(null)
  const error = ref('')
  const statusHint = ref('')

  let activeRequest: OpenAlipayQrOptions | null = null
  let checking = false
  let autoCloseTimer: ReturnType<typeof setTimeout> | null = null
  let sessionSeq = 0

  const poller = useBackoffPolling({
    delays: [POLL_INTERVAL_MS],
    shouldContinue: () => isOpen.value && !paid.value && Boolean(activeRequest),
    onTick: () => checkNow(true, sessionSeq),
  })

  function stopTimers(): void {
    poller.stop()
    if (autoCloseTimer) {
      clearTimeout(autoCloseTimer)
      autoCloseTimer = null
    }
  }

  function close(): void {
    sessionSeq += 1
    stopTimers()
    isOpen.value = false
    loading.value = false
    checking = false
    paid.value = false
    checkout.value = null
    error.value = ''
    statusHint.value = ''
    activeRequest = null
  }

  async function checkNow(silent = false, expectedSeq = sessionSeq): Promise<void> {
    if (expectedSeq !== sessionSeq || !isOpen.value || paid.value || !activeRequest) return
    const token = authStore.session?.accessToken
    if (!token) {
      const onUnauthorized = activeRequest.onUnauthorized
      close()
      onUnauthorized?.()
      return
    }
    if (checking) return

    checking = true
    if (!silent) error.value = ''

    try {
      const result = await syncAlipayOrder(
        token,
        activeRequest.orderType,
        activeRequest.orderId,
      )
      if (expectedSeq !== sessionSeq || !isOpen.value) return

      if (result.paid) {
        stopTimers()
        paid.value = true
        error.value = ''
        statusHint.value = result.message || '支付成功，正在为您处理交付…'
        activeRequest.onPaid?.(result)
        autoCloseTimer = setTimeout(() => {
          if (expectedSeq === sessionSeq) close()
        }, 1600)
        return
      }

      if (!silent) {
        statusHint.value = result.message || '尚未收到付款，请使用支付宝扫码完成支付。'
      }
    } catch (caught) {
      if (expectedSeq !== sessionSeq || !isOpen.value) return
      if (caught instanceof ApiError && caught.status === 401) {
        const onUnauthorized = activeRequest.onUnauthorized
        close()
        onUnauthorized?.()
        return
      }
      if (!silent) {
        error.value =
          caught instanceof ApiError ? caught.message : '查询支付状态失败，请稍后重试。'
      }
    } finally {
      if (expectedSeq === sessionSeq) checking = false
    }
  }

  async function loadQrCode(expectedSeq: number): Promise<void> {
    if (expectedSeq !== sessionSeq || !activeRequest) return
    const token = authStore.session?.accessToken
    if (!token) {
      const onUnauthorized = activeRequest.onUnauthorized
      close()
      onUnauthorized?.()
      return
    }

    loading.value = true
    error.value = ''
    statusHint.value = '正在生成支付宝付款码…'

    try {
      const data = await createAlipayCheckout(token, {
        orderType: activeRequest.orderType,
        orderId: activeRequest.orderId,
      })
      if (expectedSeq !== sessionSeq) return
      checkout.value = data
      statusHint.value = '请打开支付宝扫一扫，扫描上方二维码完成付款'
      poller.start()
    } catch (caught) {
      if (expectedSeq !== sessionSeq) return
      if (caught instanceof ApiError && caught.status === 401) {
        const onUnauthorized = activeRequest.onUnauthorized
        close()
        onUnauthorized?.()
        return
      }
      error.value =
        caught instanceof ApiError ? caught.message : '生成支付宝付款码失败，请稍后重试。'
      statusHint.value = ''
    } finally {
      if (expectedSeq === sessionSeq) loading.value = false
    }
  }

  async function openQrCheckout(options: OpenAlipayQrOptions): Promise<OpenAlipayQrResult> {
    let config
    try {
      config = await fetchPaymentConfig()
    } catch {
      return { opened: false }
    }
    if (!config.alipay_enabled) {
      return { opened: false }
    }

    stopTimers()
    const seq = ++sessionSeq
    activeRequest = options
    paid.value = false
    checkout.value = null
    error.value = ''
    statusHint.value = ''
    isOpen.value = true

    await loadQrCode(seq)
    return { opened: true }
  }

  return {
    isOpen,
    loading,
    paid,
    checkout,
    error,
    statusHint,
    openQrCheckout,
    close,
  }
})
