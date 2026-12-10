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
    if (store.checkout?.pc_mode !== 'embed') return ''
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
    () => store.isOpen && Boolean(store.checkout?.expires_at) && !store.paid && !store.terminal,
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

  const remainingText = computed(() => {
    if (store.terminal) return ''
    const expiresAt = store.checkout?.expires_at
    if (!expiresAt) return ''
    const diffSeconds = Math.max(0, Math.floor((Date.parse(expiresAt) - nowMs.value) / 1000))
    if (Number.isNaN(diffSeconds)) return ''
    if (diffSeconds <= 0) return '支付已超时，请重新下单'
    const minutes = Math.floor(diffSeconds / 60)
    const seconds = diffSeconds % 60
    const actionLabel = store.cashierOpenedInNewTab ? '付款' : '扫码'
    return `请在 ${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')} 内完成${actionLabel}`
  })

  const isExpired = computed(() => remainingText.value === '支付已超时，请重新下单')

  watch(isExpired, (expired) => {
    if (expired && store.isOpen && !store.paid && !store.terminal) {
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
    isExpired,
    handleIframeLoad,
    handleCashierLinkClick,
    handleOpenFullCashier,
    handleRefreshStatus,
    handleClose,
  }
}
