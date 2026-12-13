import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as paymentsApi from '@/api/payments'
import { useAuthStore } from '@/stores/auth'

import { isSafeAlipayUrl, useAlipayPaymentStore } from './alipayPayment'

describe('isSafeAlipayUrl', () => {
  it('仅放行官方 HTTPS 支付宝网关，拒绝非官方域名或危险协议', () => {
    expect(isSafeAlipayUrl('https://openapi.alipay.com/gateway.do?biz=1')).toBe(true)
    expect(isSafeAlipayUrl('https://openapi-sandbox.dl.alipaydev.com/gateway.do')).toBe(true)
    expect(isSafeAlipayUrl('http://openapi.alipay.com/gateway.do')).toBe(false)
    expect(isSafeAlipayUrl('https://evil.example.com/gateway.do')).toBe(false)
    expect(isSafeAlipayUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeAlipayUrl('https://user:pass@openapi.alipay.com/gateway.do')).toBe(false)
  })
})

describe('useAlipayPaymentStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers()
    const auth = useAuthStore()
    auth.session = {
      accessToken: 'tok-test',
      expiresAt: '2099-01-01T00:00:00Z',
      username: 'alice',
      email: 'alice@example.com',
      emailVerifiedAt: null,
    }
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('embed 模式进入 embed_qr 状态；客户端倒计时归零时不擅自终结服务端仍有效的订单', async () => {
    vi.spyOn(paymentsApi, 'fetchPaymentConfig').mockResolvedValue({
      payment_mode: 'alipay',
      alipay_enabled: true,
      alipay_sandbox: true,
      alipay_pc_mode: 'embed',
      alipay_wap_enabled: true,
    })
    vi.spyOn(paymentsApi, 'createAlipayCheckout').mockResolvedValue({
      order_type: 'award',
      order_id: 10,
      out_trade_no: 'SNA10',
      subject: '社区荣誉',
      total_amount: '10.00',
      flow: 'page',
      pc_mode: 'embed',
      pay_url: 'https://openapi.alipay.com/gateway.do?x=1',
      form_html: '',
      embed_pay_url: 'https://openapi.alipay.com/gateway.do?qr=1',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      sandbox: true,
    })
    const syncSpy = vi.spyOn(paymentsApi, 'syncAlipayOrder').mockResolvedValue({
      order_type: 'award',
      order_id: 10,
      out_trade_no: 'SNA10',
      paid: false,
      order_status: 'pending_payment',
      trade_status: 'WAIT_BUYER_PAY',
      trade_no: null,
      message: '尚未收到付款',
    })

    const store = useAlipayPaymentStore()
    const started = await store.startCheckout({ orderType: 'award', orderId: 10 })

    expect(started.opened).toBe(true)
    expect(store.phase).toBe('embed_qr')
    expect(store.terminal).toBe(false)

    // 模拟客户端时钟偏快导致倒计时归零：必须查服务端权威状态，仍为 pending_payment 则保持可支付。
    store.handleExpired()
    await Promise.resolve()
    await Promise.resolve()

    expect(syncSpy).toHaveBeenCalledWith('tok-test', 'award', 10)
    expect(store.phase).toBe('embed_qr')
    expect(store.terminal).toBe(false)

    // 当服务端确认已取消时，状态机转入 terminal 并触发 onTerminal
    syncSpy.mockResolvedValueOnce({
      order_type: 'award',
      order_id: 10,
      out_trade_no: 'SNA10',
      paid: false,
      order_status: 'cancelled',
      trade_status: 'TRADE_CLOSED',
      trade_no: null,
      message: '订单已超时关闭',
    })
    await store.refreshPaymentStatus()
    expect(store.phase).toBe('terminal')
    expect(store.terminal).toBe(true)
    store.close()
  })

  it('支付成功时转入 paid 态并调用 onPaid 回调', async () => {
    vi.spyOn(paymentsApi, 'fetchPaymentConfig').mockResolvedValue({
      payment_mode: 'alipay',
      alipay_enabled: true,
      alipay_sandbox: true,
      alipay_pc_mode: 'embed',
      alipay_wap_enabled: true,
    })
    vi.spyOn(paymentsApi, 'createAlipayCheckout').mockResolvedValue({
      order_type: 'game',
      order_id: 20,
      out_trade_no: 'SNG20',
      subject: '测试游戏',
      total_amount: '50.00',
      flow: 'page',
      pc_mode: 'embed',
      pay_url: 'https://openapi.alipay.com/gateway.do?x=1',
      form_html: '',
      embed_pay_url: 'https://openapi.alipay.com/gateway.do?qr=1',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      sandbox: true,
    })
    vi.spyOn(paymentsApi, 'syncAlipayOrder').mockResolvedValue({
      order_type: 'game',
      order_id: 20,
      out_trade_no: 'SNG20',
      paid: true,
      order_status: 'paid',
      trade_status: 'TRADE_SUCCESS',
      trade_no: '202612130001',
      message: '支付成功',
    })

    const onPaid = vi.fn()
    const store = useAlipayPaymentStore()
    await store.startCheckout({ orderType: 'game', orderId: 20, onPaid })
    await store.refreshPaymentStatus()

    expect(store.phase).toBe('paid')
    expect(store.paid).toBe(true)
    expect(onPaid).toHaveBeenCalledTimes(1)
    store.close()
  })
})
