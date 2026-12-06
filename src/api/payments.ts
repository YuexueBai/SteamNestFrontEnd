import { apiRequest } from './http'

export type PaymentMode = 'alipay' | 'callback'
export type PaymentOrderType = 'game' | 'award'

export interface PaymentConfig {
  payment_mode: PaymentMode
  alipay_enabled: boolean
  alipay_sandbox: boolean
  alipay_flow?: 'qr'
  game_delivery_enabled?: boolean
  award_delivery_enabled?: boolean
}

export interface AlipayCheckout {
  order_type: PaymentOrderType
  order_id: number
  out_trade_no: string
  subject: string
  total_amount: string
  qr_code: string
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

let cachedConfig: PaymentConfig | null = null
let pendingConfigRequest: Promise<PaymentConfig> | null = null

export function fetchPaymentConfig(force = false): Promise<PaymentConfig> {
  if (!force && cachedConfig) return Promise.resolve(cachedConfig)
  if (!force && pendingConfigRequest) return pendingConfigRequest

  const task = apiRequest<PaymentConfig>('/payments/config')
    .then((config) => {
      cachedConfig = config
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
  payload: { orderType: PaymentOrderType; orderId: number },
): Promise<AlipayCheckout> {
  return apiRequest<AlipayCheckout>('/payments/alipay/checkout', {
    method: 'POST',
    token,
    body: {
      order_type: payload.orderType,
      order_id: payload.orderId,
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
