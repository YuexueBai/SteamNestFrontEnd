import QRCode from 'qrcode'
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue'

import { useAlipayPaymentStore } from '@/stores/alipayPayment'

export function useAlipayQrDialogLogic() {
  const store = useAlipayPaymentStore()
  const titleId = `${useId()}-alipay-qr-title`

  const qrImageUrl = ref('')
  const qrRenderError = ref('')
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

  watch(
    () => store.checkout?.qr_code ?? '',
    async (qrContent) => {
      qrImageUrl.value = ''
      qrRenderError.value = ''
      if (!qrContent) return
      try {
        qrImageUrl.value = await QRCode.toDataURL(qrContent, {
          width: 240,
          margin: 2,
          errorCorrectionLevel: 'M',
          color: {
            dark: '#101011',
            light: '#ffffff',
          },
        })
      } catch {
        qrRenderError.value = '二维码渲染失败，请点击重新获取。'
      }
    },
    { immediate: true },
  )

  watch(
    () => store.isOpen && Boolean(store.checkout?.expires_at) && !store.paid,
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
    const expiresAt = store.checkout?.expires_at
    if (!expiresAt) return ''
    const diffSeconds = Math.max(0, Math.floor((Date.parse(expiresAt) - nowMs.value) / 1000))
    if (Number.isNaN(diffSeconds)) return ''
    if (diffSeconds <= 0) return '二维码已过期'
    const minutes = Math.floor(diffSeconds / 60)
    const seconds = diffSeconds % 60
    return `请在 ${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')} 内完成扫码`
  })

  const isExpired = computed(() => remainingText.value === '二维码已过期')

  const errorMessage = computed(() => store.error || qrRenderError.value)

  function handleClose(): void {
    store.close()
  }

  return {
    store,
    titleId,
    qrImageUrl,
    errorMessage,
    remainingText,
    isExpired,
    handleClose,
  }
}
