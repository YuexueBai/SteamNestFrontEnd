import { apiRequest } from './http'

export type PaymentMode = 'alipay' | 'callback'
export type PaymentOrderType = 'game' | 'award'
export type AlipayPcMode = 'embed' | 'redirect'
export type AlipayChannel = 'auto' | 'page' | 'wap'
export type AlipayCheckoutFlow = 'page' | 'wap'

export interface PaymentConfig {
  payment_mode: PaymentMode
  alipay_enabled: boolean
  alipay_sandbox: boolean
  alipay_pc_mode?: AlipayPcMode
  alipay_wap_enabled?: boolean
  game_delivery_enabled?: boolean
  award_delivery_enabled?: boolean
}

export interface AlipayCheckout {
  order_type: PaymentOrderType
  order_id: number
  out_trade_no: string
  subject: string
  total_amount: string
  flow: AlipayCheckoutFlow
  pc_mode?: AlipayPcMode | null
  pay_url: string
  form_html: string
  form_action?: string | null
  form_fields?: Record<string, string> | null
  embed_pay_url?: string | null
  embed_form_html?: string | null
  expires_at: string | null
  sandbox: boolean
}

export interface AlipaySyncResult {
  order_type: PaymentOrderType
  order_id: number
  out_trade_no: string
  paid: boolean
  order_status: string
  trade_status: string | null
  trade_no: string | null
  message: string
}

const CONFIG_CACHE_TTL_MS = 60_000

let cachedConfig: PaymentConfig | null = null
let cachedConfigAt = 0
let pendingConfigRequest: Promise<PaymentConfig> | null = null

export function invalidatePaymentConfigCache(): void {
  cachedConfig = null
  cachedConfigAt = 0
}

/** 同步读取当前有效缓存的支付配置（用于点击事件同步栈内判断是否需要预开新标签页）。 */
export function getCachedPaymentConfig(): PaymentConfig | null {
  if (!cachedConfig) return null
  if (Date.now() - cachedConfigAt >= CONFIG_CACHE_TTL_MS) return null
  return cachedConfig
}

export function fetchPaymentConfig(force = false): Promise<PaymentConfig> {
  const now = Date.now()
  if (!force && cachedConfig && now - cachedConfigAt < CONFIG_CACHE_TTL_MS) {
    return Promise.resolve(cachedConfig)
  }
  if (!force && pendingConfigRequest) return pendingConfigRequest

  const task = apiRequest<PaymentConfig>('/payments/config')
    .then((config) => {
      cachedConfig = config
      cachedConfigAt = Date.now()
      return config
    })
    .finally(() => {
      if (pendingConfigRequest === task) pendingConfigRequest = null
    })

  pendingConfigRequest = task
  return task
}

export function createAlipayCheckout(
  token: string,
  payload: {
    orderType: PaymentOrderType
    orderId: number
    channel?: AlipayChannel
    qrWidth?: number
    returnOrigin?: string
    quitUrl?: string
  },
): Promise<AlipayCheckout> {
  return apiRequest<AlipayCheckout>('/payments/alipay/checkout', {
    method: 'POST',
    token,
    body: {
      order_type: payload.orderType,
      order_id: payload.orderId,
      ...(payload.channel ? { channel: payload.channel } : {}),
      ...(payload.qrWidth ? { qr_width: payload.qrWidth } : {}),
      ...(payload.returnOrigin ? { return_origin: payload.returnOrigin } : {}),
      ...(payload.quitUrl ? { quit_url: payload.quitUrl } : {}),
    },
  })
}

export function syncAlipayOrder(
  token: string,
  orderType: PaymentOrderType,
  orderId: number,
): Promise<AlipaySyncResult> {
  return apiRequest<AlipaySyncResult>(`/payments/alipay/orders/${orderType}/${orderId}/sync`, {
    method: 'POST',
    token,
  })
}
