import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { ApiError } from '@/api/http'
import {
  createAlipayCheckout,
  fetchPaymentConfig,
  getCachedPaymentConfig,
  invalidatePaymentConfigCache,
  syncAlipayOrder,
  type AlipayCheckout,
  type AlipaySyncResult,
  type PaymentConfig,
  type PaymentOrderType,
} from '@/api/payments'
import { useBackoffPolling } from '@/framework/useBackoffPolling'
import { useAuthStore } from '@/stores/auth'

/** 支付宝收银台显式有限状态机，杜绝多布尔值相互冲突的非法组合态。 */
export type AlipayPhase =
  | 'idle'
  | 'loading'
  | 'embed_qr'
  | 'waiting_tab'
  | 'popup_blocked'
  | 'paid'
  | 'terminal'
  | 'error'

export interface StartAlipayCheckoutOptions {
  orderType: PaymentOrderType
  orderId: number
  /** 在用户点击的同步栈内预先打开的收银台新标签页，可避免弹窗拦截。 */
  preopenedTab?: Window | null
  onPaid?: (result: AlipaySyncResult) => void
  onTerminal?: (result: AlipaySyncResult) => void
  onUnauthorized?: () => void
}

export type StartAlipayCheckoutResult =
  | { opened: true; paidImmediately?: boolean; redirected?: boolean }
  | { opened: false }

export interface AlipayReturnBroadcast {
  orderType: PaymentOrderType
  orderId: number | null
  payment: string
  reason?: string
  ts: number
}

const POLL_BACKOFF_MS = [2500, 2500, 3500, 5000, 8000] as const
const EMBED_QR_WIDTH = 200
const RETURN_CHANNEL_NAME = 'steamnest:alipay-return'
const RETURN_STORAGE_KEY = 'steamnest:alipay-return'
const BROADCAST_MAX_AGE_MS = 60_000
const TERMINAL_ORDER_STATUSES = new Set(['cancelled', 'refunded', 'refunding'])
const ALLOWED_ALIPAY_HOSTS = new Set([
  'openapi.alipay.com',
  'openapi-sandbox.dl.alipaydev.com',
  'openapi.alipaydev.com',
])

/** 严格校验目标地址为官方支付宝 HTTPS 网关且与当前站点异源（防范 XSS / 同源沙箱逃逸）。 */
export function isSafeAlipayUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false
  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol !== 'https:') return false
    if (parsed.username || parsed.password) return false
    if (!ALLOWED_ALIPAY_HOSTS.has(parsed.hostname.toLowerCase())) return false
    if (typeof window !== 'undefined' && parsed.origin === window.location.origin) {
      return false
    }
    return true
  } catch {
    return false
  }
}

const PREOPEN_TAB_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>正在前往支付宝收银台…</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      background: #111112;
      color: #ededed;
      font-family: "Inter", "Segoe UI", "PingFang SC", system-ui, sans-serif;
    }
    .box { text-align: center; padding: 24px; }
    .spin {
      width: 28px; height: 28px; margin: 0 auto 14px;
      border: 2px solid rgba(255,255,255,.16);
      border-top-color: #ededed;
      border-radius: 50%;
      animation: s 700ms steps(21, end) infinite;
    }
    p { margin: 0; font-size: 14px; color: #a1a1a6; }
    @keyframes s { to { transform: rotate(360deg); } }
  </style>
</head>
<body>
  <div class="box">
    <div class="spin"></div>
    <p>正在前往支付宝官方收银台，请稍候…</p>
  </div>
</body>
</html>`

function isMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false
  return /(?:Mobile|Android|iPhone|iPad|iPod|HarmonyOS|Windows Phone)/i.test(
    navigator.userAgent || '',
  )
}

/** 由同步回跳落地页调用：向同源原标签页广播支付回跳结果，实现免等待刷新。 */
export function broadcastAlipayReturn(
  payload: Omit<AlipayReturnBroadcast, 'ts'>,
): void {
  if (typeof window === 'undefined') return
  const message: AlipayReturnBroadcast = { ...payload, ts: Date.now() }

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(RETURN_CHANNEL_NAME)
      channel.postMessage(message)
      channel.close()
    } catch {
      // 忽略受限环境不支持 BroadcastChannel
    }
  }

  try {
    window.localStorage.setItem(RETURN_STORAGE_KEY, JSON.stringify(message))
    window.localStorage.removeItem(RETURN_STORAGE_KEY)
  } catch {
    // 无痕模式或禁用存储时忽略
  }
}

/** 纯 DOM API 构造并提交结构化表单，杜绝 innerHTML / document.write 注入风险。 */
function submitStructuredForm(
  action: string,
  fields: Record<string, string>,
  target?: '_blank',
): boolean {
  if (typeof document === 'undefined' || !isSafeAlipayUrl(action)) return false
  const form = document.createElement('form')
  form.method = 'POST'
  form.action = action
  form.style.display = 'none'
  if (target) form.target = target
  for (const [key, value] of Object.entries(fields)) {
    const input = document.createElement('input')
    input.type = 'hidden'
    input.name = key
    input.value = String(value)
    form.appendChild(input)
  }
  document.body.appendChild(form)
  try {
    form.submit()
    return true
  } finally {
    form.remove()
  }
}

function submitSameTabCheckout(data: AlipayCheckout): boolean {
  if (typeof window === 'undefined') return false
  if (data.pay_url && isSafeAlipayUrl(data.pay_url)) {
    window.location.assign(data.pay_url)
    return true
  }
  if (data.form_action && data.form_fields) {
    return submitStructuredForm(data.form_action, data.form_fields)
  }
  return false
}

function openBlankCashierTab(): Window | null {
  if (typeof window === 'undefined') return null
  try {
    const tab = window.open('', '_blank')
    if (!tab) return null
    try {
      tab.document.open()
      tab.document.write(PREOPEN_TAB_HTML)
      tab.document.close()
    } catch {
      // 忽略过渡页写入失败
    }
    return tab
  } catch {
    return null
  }
}

/**
 * 仅在已确认「PC 端 + 支付宝启用 + redirect 模式」时于点击同步调用栈预开新标签页，
 * 既避免浏览器弹窗拦截，又杜绝 embed/callback/移动端闪现空白页。
 */
export function preopenAlipayTabIfNeeded(): Window | null {
  if (isMobileBrowser()) return null
  const cfg = getCachedPaymentConfig()
  if (!cfg?.alipay_enabled) return null
  if (cfg.alipay_pc_mode === 'embed') return null
  return openBlankCashierTab()
}

export function closePreopenedAlipayTab(tab: Window | null | undefined): void {
  if (!tab) return
  try {
    if (!tab.closed) tab.close()
  } catch {
    // ignore
  }
}

function navigateCheckoutInNewTab(
  data: AlipayCheckout,
  preopenedTab: Window | null = null,
): boolean {
  if (typeof window === 'undefined') return false

  if (preopenedTab && !preopenedTab.closed) {
    try {
      if (data.pay_url && isSafeAlipayUrl(data.pay_url)) {
        preopenedTab.opener = null
        preopenedTab.location.replace(data.pay_url)
        return true
      }
    } catch {
      closePreopenedAlipayTab(preopenedTab)
    }
    closePreopenedAlipayTab(preopenedTab)
  }

  if (data.pay_url && isSafeAlipayUrl(data.pay_url)) {
    const win = window.open('', '_blank')
    if (!win) return false
    try {
      win.opener = null
      win.location.replace(data.pay_url)
      return true
    } catch {
      closePreopenedAlipayTab(win)
      return false
    }
  }
  if (data.form_action && data.form_fields) {
    return submitStructuredForm(data.form_action, data.form_fields, '_blank')
  }
  return false
}

export const useAlipayPaymentStore = defineStore('alipayPayment', () => {
  const authStore = useAuthStore()

  const phase = ref<AlipayPhase>('idle')
  const isOpen = ref(false)
  const checkingStatus = ref(false)
  const checkout = ref<AlipayCheckout | null>(null)
  const error = ref('')
  const statusHint = ref('')

  const loading = computed(() => phase.value === 'loading')
  const paid = computed(() => phase.value === 'paid')
  const terminal = computed(() => phase.value === 'paid' || phase.value === 'terminal')
  const cashierOpenedInNewTab = computed(() => phase.value === 'waiting_tab')
  const popupBlocked = computed(() => phase.value === 'popup_blocked')

  let activeRequest: StartAlipayCheckoutOptions | null = null
  let autoCloseTimer: ReturnType<typeof setTimeout> | null = null
  let sessionSeq = 0
  let detachCrossTabListeners: (() => void) | null = null

  function canPoll(): boolean {
    return (
      isOpen.value &&
      (phase.value === 'embed_qr' ||
        phase.value === 'waiting_tab' ||
        phase.value === 'popup_blocked') &&
      Boolean(activeRequest)
    )
  }

  const poller = useBackoffPolling({
    delays: POLL_BACKOFF_MS,
    shouldContinue: canPoll,
    onTick: () => checkNow(true, sessionSeq),
  })

  function stopCrossTabListeners(): void {
    if (detachCrossTabListeners) {
      detachCrossTabListeners()
      detachCrossTabListeners = null
    }
  }

  function startCrossTabListeners(expectedSeq: number): void {
    stopCrossTabListeners()
    if (typeof window === 'undefined') return

    const matchesCurrentOrder = (msg: AlipayReturnBroadcast | null | undefined): boolean => {
      if (!msg || !activeRequest) return false
      if (msg.payment !== 'success') return false
      if (typeof msg.ts !== 'number' || Math.abs(Date.now() - msg.ts) > BROADCAST_MAX_AGE_MS) {
        return false
      }
      if (msg.orderType !== activeRequest.orderType) return false
      if (msg.orderId != null && msg.orderId !== activeRequest.orderId) return false
      return true
    }

    const triggerImmediateSync = () => {
      if (expectedSeq !== sessionSeq || !canPoll()) return
      poller.resetStep()
      void checkNow(true, expectedSeq)
    }

    let channel: BroadcastChannel | null = null
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(RETURN_CHANNEL_NAME)
        channel.onmessage = (event: MessageEvent<AlipayReturnBroadcast>) => {
          if (matchesCurrentOrder(event.data)) triggerImmediateSync()
        }
      } catch {
        channel = null
      }
    }

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== RETURN_STORAGE_KEY || !event.newValue) return
      try {
        const parsed = JSON.parse(event.newValue) as AlipayReturnBroadcast
        if (matchesCurrentOrder(parsed)) triggerImmediateSync()
      } catch {
        // ignore
      }
    }

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        triggerImmediateSync()
      }
    }

    const handleFocus = () => {
      triggerImmediateSync()
    }

    window.addEventListener('storage', handleStorage)
    window.addEventListener('focus', handleFocus)
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange)
    }

    detachCrossTabListeners = () => {
      if (channel) {
        try {
          channel.close()
        } catch {
          // ignore
        }
      }
      window.removeEventListener('storage', handleStorage)
      window.removeEventListener('focus', handleFocus)
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange)
      }
    }
  }

  function stopTimers(): void {
    poller.stop()
    stopCrossTabListeners()
    if (autoCloseTimer) {
      clearTimeout(autoCloseTimer)
      autoCloseTimer = null
    }
  }

  function close(): void {
    sessionSeq += 1
    stopTimers()
    phase.value = 'idle'
    isOpen.value = false
    checkingStatus.value = false
    checkout.value = null
    error.value = ''
    statusHint.value = ''
    activeRequest = null
  }

  /**
   * 倒计时归零后不擅自根据客户端时钟把服务端仍有效的订单标成过期；
   * 立即向后端做一次权威 sync 查单，由后端返回的 order_status 决定是否终结。
   */
  function handleExpired(): void {
    if (!canPoll()) return
    poller.resetStep()
    void checkNow(true, sessionSeq)
  }

  function markCashierOpenedInNewTab(): void {
    if (!checkout.value || terminal.value) return
    phase.value = 'waiting_tab'
    error.value = ''
    statusHint.value = '已在新标签页打开支付宝收银台，完成付款后本页将自动同步状态。'
    isOpen.value = true
    startCrossTabListeners(sessionSeq)
    poller.resetStep()
    poller.start()
  }

  function openFullCashier(preopenedTab: Window | null = null): boolean {
    const current = checkout.value
    if (!current || terminal.value) {
      closePreopenedAlipayTab(preopenedTab)
      return false
    }
    const opened = navigateCheckoutInNewTab(current, preopenedTab)
    isOpen.value = true
    startCrossTabListeners(sessionSeq)
    poller.resetStep()
    poller.start()
    if (opened) {
      phase.value = 'waiting_tab'
      error.value = ''
      statusHint.value = '已在新标签页打开支付宝收银台，完成付款后本页将自动同步状态。'
      return true
    }
    phase.value = 'popup_blocked'
    statusHint.value = '浏览器拦截了自动弹出的新标签页，请点击下方按钮前往支付宝收银台。'
    return false
  }

  async function checkNow(silent = false, expectedSeq = sessionSeq): Promise<void> {
    if (expectedSeq !== sessionSeq || !canPoll() || !activeRequest) {
      return
    }
    const token = authStore.session?.accessToken
    if (!token) {
      const onUnauthorized = activeRequest.onUnauthorized
      close()
      onUnauthorized?.()
      return
    }
    if (checkingStatus.value) return

    checkingStatus.value = true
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
        phase.value = 'paid'
        error.value = ''
        statusHint.value = result.message || '支付成功，正在为您处理交付…'
        activeRequest.onPaid?.(result)
        autoCloseTimer = setTimeout(() => {
          if (expectedSeq === sessionSeq) close()
        }, 1600)
        return
      }

      if (TERMINAL_ORDER_STATUSES.has(result.order_status)) {
        stopTimers()
        phase.value = 'terminal'
        statusHint.value = ''
        error.value =
          result.message ||
          (result.order_status === 'refunded'
            ? '该订单已原路退款。'
            : result.order_status === 'refunding'
              ? '该订单正在自动原路退款处理中。'
              : '订单已取消或超时关闭，请重新下单。')
        activeRequest.onTerminal?.(result)
        return
      }

      if (!silent) {
        statusHint.value =
          result.message ||
          (phase.value === 'waiting_tab'
            ? '尚未收到支付宝付款确认，请在新标签页完成支付后再试。'
            : '尚未收到付款，请在支付宝收银台完成支付。')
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
      if (expectedSeq === sessionSeq) checkingStatus.value = false
    }
  }

  function refreshPaymentStatus(): Promise<void> {
    poller.resetStep()
    return checkNow(false, sessionSeq)
  }

  async function loadCheckout(
    expectedSeq: number,
    options: {
      pcMode: 'embed' | 'redirect'
      wapEnabled: boolean
      preopenedTab: Window | null
    },
  ): Promise<StartAlipayCheckoutResult> {
    if (expectedSeq !== sessionSeq || !activeRequest) {
      closePreopenedAlipayTab(options.preopenedTab)
      return { opened: false }
    }
    const token = authStore.session?.accessToken
    if (!token) {
      closePreopenedAlipayTab(options.preopenedTab)
      const onUnauthorized = activeRequest.onUnauthorized
      close()
      onUnauthorized?.()
      return { opened: false }
    }

    const useWap = options.wapEnabled && isMobileBrowser()
    const channel = useWap ? 'wap' : 'page'
    const shouldEmbed = !useWap && options.pcMode === 'embed'
    const origin = typeof window !== 'undefined' ? window.location.origin : undefined
    const quitUrl = origin
      ? `${origin}/account?orders=${activeRequest.orderType}&order_id=${activeRequest.orderId}`
      : undefined

    phase.value = 'loading'
    error.value = ''
    statusHint.value = shouldEmbed ? '正在加载支付宝官方付款码…' : '正在新标签页打开支付宝官方收银台…'

    try {
      const data = await createAlipayCheckout(token, {
        orderType: activeRequest.orderType,
        orderId: activeRequest.orderId,
        channel,
        qrWidth: shouldEmbed ? EMBED_QR_WIDTH : undefined,
        returnOrigin: origin,
        quitUrl,
      })
      if (expectedSeq !== sessionSeq) {
        closePreopenedAlipayTab(options.preopenedTab)
        return { opened: false }
      }
      checkout.value = data

      if (data.flow === 'wap') {
        closePreopenedAlipayTab(options.preopenedTab)
        if (submitSameTabCheckout(data)) {
          close()
          return { opened: true, redirected: true }
        }
        isOpen.value = true
        phase.value = 'error'
        error.value = '支付宝未返回可用的移动收银台链接，请稍后重试。'
        statusHint.value = ''
        return { opened: true }
      }

      if (data.pc_mode === 'embed' && data.embed_pay_url && isSafeAlipayUrl(data.embed_pay_url)) {
        closePreopenedAlipayTab(options.preopenedTab)
        isOpen.value = true
        phase.value = 'embed_qr'
        statusHint.value = '请使用支付宝扫一扫完成付款'
        startCrossTabListeners(expectedSeq)
        poller.resetStep()
        poller.start()
        return { opened: true }
      }

      isOpen.value = true
      openFullCashier(options.preopenedTab)
      return { opened: true }
    } catch (caught) {
      closePreopenedAlipayTab(options.preopenedTab)
      if (caught instanceof ApiError && (caught.status === 409 || caught.status === 503)) {
        invalidatePaymentConfigCache()
      }
      if (expectedSeq !== sessionSeq) return { opened: false }
      if (caught instanceof ApiError && caught.status === 401) {
        const onUnauthorized = activeRequest.onUnauthorized
        close()
        onUnauthorized?.()
        return { opened: false }
      }
      isOpen.value = true
      phase.value = 'error'
      error.value =
        caught instanceof ApiError ? caught.message : '拉起支付宝收银台失败，请稍后重试。'
      statusHint.value = ''
      return { opened: true }
    }
  }

  async function startCheckout(
    options: StartAlipayCheckoutOptions,
  ): Promise<StartAlipayCheckoutResult> {
    const mobile = isMobileBrowser()
    const preopenedTab =
      options.preopenedTab !== undefined ? options.preopenedTab : preopenAlipayTabIfNeeded()

    let config: PaymentConfig
    try {
      config = await fetchPaymentConfig()
    } catch {
      closePreopenedAlipayTab(preopenedTab)
      return { opened: false }
    }
    if (!config.alipay_enabled) {
      closePreopenedAlipayTab(preopenedTab)
      return { opened: false }
    }

    const wapEnabled = config.alipay_wap_enabled !== false
    const pcMode = config.alipay_pc_mode === 'embed' ? 'embed' : 'redirect'
    if (pcMode === 'embed' || (wapEnabled && mobile)) {
      closePreopenedAlipayTab(preopenedTab)
    }

    stopTimers()
    const seq = ++sessionSeq
    activeRequest = options
    checkout.value = null
    error.value = ''
    statusHint.value = ''
    phase.value = 'loading'
    isOpen.value = !(wapEnabled && mobile)

    return loadCheckout(seq, {
      pcMode,
      wapEnabled,
      preopenedTab: pcMode === 'redirect' && !(wapEnabled && mobile) ? preopenedTab : null,
    })
  }

  return {
    phase,
    isOpen,
    loading,
    checkingStatus,
    paid,
    terminal,
    cashierOpenedInNewTab,
    popupBlocked,
    checkout,
    error,
    statusHint,
    startCheckout,
    handleExpired,
    markCashierOpenedInNewTab,
    openFullCashier,
    refreshPaymentStatus,
    close,
  }
})
