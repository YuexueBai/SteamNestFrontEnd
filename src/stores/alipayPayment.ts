import { defineStore } from 'pinia'
import { ref } from 'vue'

import { ApiError } from '@/api/http'
import {
  createAlipayCheckout,
  fetchPaymentConfig,
  invalidatePaymentConfigCache,
  syncAlipayOrder,
  type AlipayCheckout,
  type AlipaySyncResult,
  type PaymentConfig,
  type PaymentOrderType,
} from '@/api/payments'
import { useBackoffPolling } from '@/framework/useBackoffPolling'
import { useAuthStore } from '@/stores/auth'

export interface StartAlipayCheckoutOptions {
  orderType: PaymentOrderType
  orderId: number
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

const POLL_INTERVAL_MS = 2500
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
      animation: s 700ms linear infinite;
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
      // 某些受限环境不支持 BroadcastChannel，继续走 storage 事件兜底。
    }
  }

  try {
    window.localStorage.setItem(RETURN_STORAGE_KEY, JSON.stringify(message))
    window.localStorage.removeItem(RETURN_STORAGE_KEY)
  } catch {
    // 无痕模式或禁用存储时忽略，原页面仍有 focus 与轮询兜底。
  }
}

/** 纯 DOM API 构造并提交结构化表单，彻底杜绝 innerHTML / document.write 注入风险。 */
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

/** 在用户点击的同步调用栈内预先切出新标签页，避免异步接口返回后被浏览器弹窗拦截。 */
function preopenCashierTab(): Window | null {
  if (typeof window === 'undefined') return null
  try {
    const tab = window.open('', '_blank')
    if (!tab) return null
    try {
      tab.document.open()
      tab.document.write(PREOPEN_TAB_HTML)
      tab.document.close()
    } catch {
      // 忽略写入过渡页失败，不影响后续重定向。
    }
    return tab
  } catch {
    return null
  }
}

function closePreopenedTab(tab: Window | null): void {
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
      closePreopenedTab(preopenedTab)
    }
    closePreopenedTab(preopenedTab)
  }

  // 不在 window.open 第三参数传 noopener（规范规定带 noopener 时必定返回 null，会误判弹窗被拦截）；
  // 先打开空白新标签校验返回值，随后立即清空 opener 再导航，兼顾防反向劫持与准确检测拦截。
  if (data.pay_url && isSafeAlipayUrl(data.pay_url)) {
    const win = window.open('', '_blank')
    if (!win) return false
    try {
      win.opener = null
      win.location.replace(data.pay_url)
      return true
    } catch {
      closePreopenedTab(win)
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

  const isOpen = ref(false)
  const loading = ref(false)
  const checkingStatus = ref(false)
  const paid = ref(false)
  const terminal = ref(false)
  const cashierOpenedInNewTab = ref(false)
  const popupBlocked = ref(false)
  const checkout = ref<AlipayCheckout | null>(null)
  const error = ref('')
  const statusHint = ref('')

  let activeRequest: StartAlipayCheckoutOptions | null = null
  let autoCloseTimer: ReturnType<typeof setTimeout> | null = null
  let sessionSeq = 0
  let detachCrossTabListeners: (() => void) | null = null

  function isCheckoutExpired(): boolean {
    const expiresAt = checkout.value?.expires_at
    if (!expiresAt) return false
    const ts = Date.parse(expiresAt)
    return Number.isFinite(ts) && ts <= Date.now()
  }

  const poller = useBackoffPolling({
    delays: [POLL_INTERVAL_MS],
    shouldContinue: () =>
      isOpen.value && !paid.value && !terminal.value && !isCheckoutExpired() && Boolean(activeRequest),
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
      if (expectedSeq !== sessionSeq || !isOpen.value || paid.value || terminal.value) return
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
        // 忽略非法 JSON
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
    isOpen.value = false
    loading.value = false
    checkingStatus.value = false
    paid.value = false
    terminal.value = false
    cashierOpenedInNewTab.value = false
    popupBlocked.value = false
    checkout.value = null
    error.value = ''
    statusHint.value = ''
    activeRequest = null
  }

  /** 倒计时到达超时后停止继续轮询，并向后端发起一次终态核对（触发本地过期关单或兜底确认压线付款）。 */
  function handleExpired(): void {
    if (!isOpen.value || paid.value || terminal.value) return
    poller.stop()
    void checkNow(true, sessionSeq, true)
  }

  /** 用户点击原生新标签页链接后，保持原页弹窗打开并切到新标签页等待态。 */
  function markCashierOpenedInNewTab(): void {
    if (!checkout.value || paid.value || terminal.value) return
    cashierOpenedInNewTab.value = true
    popupBlocked.value = false
    error.value = ''
    statusHint.value = '已在新标签页打开支付宝收银台，完成付款后本页将自动同步状态。'
    isOpen.value = true
    startCrossTabListeners(sessionSeq)
    poller.start()
  }

  /** 在新标签页打开完整收银台（若被拦截则保留原页原生链接按钮，绝不原地替代）。 */
  function openFullCashier(preopenedTab: Window | null = null): boolean {
    const current = checkout.value
    if (!current || paid.value || terminal.value) {
      closePreopenedTab(preopenedTab)
      return false
    }
    const opened = navigateCheckoutInNewTab(current, preopenedTab)
    isOpen.value = true
    startCrossTabListeners(sessionSeq)
    poller.start()
    if (opened) {
      cashierOpenedInNewTab.value = true
      popupBlocked.value = false
      error.value = ''
      statusHint.value = '已在新标签页打开支付宝收银台，完成付款后本页将自动同步状态。'
      return true
    }
    cashierOpenedInNewTab.value = false
    popupBlocked.value = true
    statusHint.value = '浏览器拦截了自动弹出的新标签页，请点击下方按钮前往支付宝收银台。'
    return false
  }

  async function checkNow(
    silent = false,
    expectedSeq = sessionSeq,
    finalExpiryCheck = false,
  ): Promise<void> {
    if (
      expectedSeq !== sessionSeq ||
      !isOpen.value ||
      paid.value ||
      terminal.value ||
      !activeRequest
    ) {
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
        paid.value = true
        terminal.value = true
        error.value = ''
        statusHint.value = result.message || '支付成功，正在为您处理交付…'
        activeRequest.onPaid?.(result)
        autoCloseTimer = setTimeout(() => {
          if (expectedSeq === sessionSeq) close()
        }, 1600)
        return
      }

      if (TERMINAL_ORDER_STATUSES.has(result.order_status) || finalExpiryCheck || isCheckoutExpired()) {
        stopTimers()
        terminal.value = true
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
          (cashierOpenedInNewTab.value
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
      if (finalExpiryCheck || isCheckoutExpired()) {
        stopTimers()
        terminal.value = true
        statusHint.value = ''
        error.value =
          caught instanceof ApiError ? caught.message : '订单已超过支付时限，请重新下单。'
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
      closePreopenedTab(options.preopenedTab)
      return { opened: false }
    }
    const token = authStore.session?.accessToken
    if (!token) {
      closePreopenedTab(options.preopenedTab)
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

    loading.value = true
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
        closePreopenedTab(options.preopenedTab)
        return { opened: false }
      }
      checkout.value = data

      // 移动端 WAP：当前页跳转以便唤起手机支付宝 App。
      if (data.flow === 'wap') {
        closePreopenedTab(options.preopenedTab)
        if (submitSameTabCheckout(data)) {
          close()
          return { opened: true, redirected: true }
        }
        isOpen.value = true
        error.value = '支付宝未返回可用的移动收银台链接，请稍后重试。'
        statusHint.value = ''
        return { opened: true }
      }

      // PC 嵌入式模式（需服务端显式设 ALIPAY_PC_MODE=embed）：在站点弹窗内展示纯二维码。
      if (data.pc_mode === 'embed' && data.embed_pay_url && isSafeAlipayUrl(data.embed_pay_url)) {
        closePreopenedTab(options.preopenedTab)
        isOpen.value = true
        statusHint.value = '请使用支付宝扫一扫完成付款'
        startCrossTabListeners(expectedSeq)
        poller.start()
        return { opened: true }
      }

      // PC 默认模式：在新标签页打开支付宝收银台，原页保持深色等待弹窗跟踪回调。
      isOpen.value = true
      openFullCashier(options.preopenedTab)
      return { opened: true }
    } catch (caught) {
      closePreopenedTab(options.preopenedTab)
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
      error.value =
        caught instanceof ApiError ? caught.message : '拉起支付宝收银台失败，请稍后重试。'
      statusHint.value = ''
      return { opened: true }
    } finally {
      if (expectedSeq === sessionSeq) loading.value = false
    }
  }

  async function startCheckout(
    options: StartAlipayCheckoutOptions,
  ): Promise<StartAlipayCheckoutResult> {
    const mobile = isMobileBrowser()
    // PC 端在进入任何 await 之前同步预开新标签页，保证点击后立刻切出新标签且不被浏览器拦截。
    const preopenedTab = !mobile ? preopenCashierTab() : null

    let config: PaymentConfig
    try {
      config = await fetchPaymentConfig()
    } catch {
      closePreopenedTab(preopenedTab)
      return { opened: false }
    }
    if (!config.alipay_enabled) {
      closePreopenedTab(preopenedTab)
      return { opened: false }
    }

    const wapEnabled = config.alipay_wap_enabled !== false
    const pcMode = config.alipay_pc_mode === 'embed' ? 'embed' : 'redirect'
    if (pcMode === 'embed' || (wapEnabled && mobile)) {
      closePreopenedTab(preopenedTab)
    }

    stopTimers()
    const seq = ++sessionSeq
    activeRequest = options
    paid.value = false
    terminal.value = false
    cashierOpenedInNewTab.value = false
    popupBlocked.value = false
    checkout.value = null
    error.value = ''
    statusHint.value = ''

    // 移动端 WAP 直接跳转，PC 端始终在原页打开深色弹窗承接状态与回调。
    isOpen.value = !(wapEnabled && mobile)

    return loadCheckout(seq, {
      pcMode,
      wapEnabled,
      preopenedTab: pcMode === 'redirect' && !(wapEnabled && mobile) ? preopenedTab : null,
    })
  }

  return {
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
