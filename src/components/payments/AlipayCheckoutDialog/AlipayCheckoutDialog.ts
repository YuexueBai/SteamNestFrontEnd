import { computed, onBeforeUnmount, ref, useId, watch } from 'vue'

import { isSafeAlipayUrl, useAlipayPaymentStore } from '@/stores/alipayPayment'

export function useAlipayCheckoutDialogLogic() {
  const store = useAlipayPaymentStore()
  const titleId = `${useId()}-alipay-checkout-title`

  const iframeReady = ref(false)
  const nowMs = ref(Date.now())
  let countdownTimer: ReturnType<typeof setInterval> | null = null

  function clearCountdown(): void {
    if (countdownTimer) {
      clearInterval(countdownTimer)
      countdownTimer = null
    }
  }

  onBeforeUnmount(() => {
    clearCountdown()
  })

  const embedPayUrl = computed(() => {
    if (store.phase !== 'embed_qr') return ''
    const url = store.checkout?.embed_pay_url ?? ''
    return isSafeAlipayUrl(url) ? url : ''
  })
  const fullCashierUrl = computed(() => {
    const url = store.checkout?.pay_url ?? ''
    return isSafeAlipayUrl(url) ? url : ''
  })
  const hasFullCashierFallback = computed(() =>
    Boolean(
      fullCashierUrl.value ||
        (store.checkout?.form_action &&
          isSafeAlipayUrl(store.checkout.form_action) &&
          store.checkout?.form_fields),
    ),
  )

  watch(
    () => embedPayUrl.value,
    () => {
      iframeReady.value = false
    },
    { immediate: true },
  )

  watch(
    () => store.isOpen && Boolean(store.checkout?.expires_at) && !store.terminal,
    (active) => {
      clearCountdown()
      if (!active) return
      nowMs.value = Date.now()
      countdownTimer = setInterval(() => {
        nowMs.value = Date.now()
      }, 1000)
    },
    { immediate: true },
  )

  const remainingSeconds = computed<number | null>(() => {
    if (store.terminal) return null
    const expiresAt = store.checkout?.expires_at
    if (!expiresAt) return null
    const targetMs = Date.parse(expiresAt)
    if (!Number.isFinite(targetMs)) return null
    return Math.max(0, Math.floor((targetMs - nowMs.value) / 1000))
  })

  const countdownZero = computed(
    () => remainingSeconds.value !== null && remainingSeconds.value <= 0,
  )

  const remainingText = computed(() => {
    if (store.terminal || remainingSeconds.value === null) return ''
    if (remainingSeconds.value <= 0) return '正在向服务端核对订单支付期限…'
    const minutes = Math.floor(remainingSeconds.value / 60)
    const seconds = remainingSeconds.value % 60
    const actionLabel = store.cashierOpenedInNewTab ? '付款' : '扫码'
    return `请在 ${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')} 内完成${actionLabel}`
  })

  watch(countdownZero, (reachedZero) => {
    if (reachedZero && store.isOpen && !store.terminal) {
      store.handleExpired()
    }
  })

  function handleIframeLoad(): void {
    iframeReady.value = true
  }

  function handleCashierLinkClick(): void {
    store.markCashierOpenedInNewTab()
  }

  function handleOpenFullCashier(): void {
    store.openFullCashier()
  }

  function handleRefreshStatus(): void {
    void store.refreshPaymentStatus()
  }

  function handleClose(): void {
    store.close()
  }

  return {
    store,
    titleId,
    embedPayUrl,
    fullCashierUrl,
    iframeReady,
    hasFullCashierFallback,
    remainingText,
    handleIframeLoad,
    handleCashierLinkClick,
    handleOpenFullCashier,
    handleRefreshStatus,
    handleClose,
  }
}
