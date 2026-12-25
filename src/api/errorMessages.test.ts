import { describe, expect, it } from 'vitest'

import { formatStructuredError, translatePersistedError } from './errorMessages'

describe('structured backend errors', () => {
  it.each([
    ['friendship_too_recent', { required_days: 3 }, '3 天'],
    ['too_many_pending_orders', { limit: 3 }, '3 笔'],
    ['too_many_pending_orders', { max_pending: 3 }, '最多 3 笔'],
    ['too_many_pending_orders', { limit: 3, order_type: 'game' }, '游戏待审批订单已达上限（最多 3 笔）'],
    ['too_many_pending_orders', { limit: 3, order_type: 'award' }, '社区荣誉待审批订单已达上限（最多 3 笔）'],
    ['email_code_cooldown', { retry_after_seconds: 45 }, '45 秒'],
    ['email_code_invalid', { remaining_attempts: 2 }, '2 次'],
    ['feature_disabled', { feature: 'game_shop' }, '游戏出售服务暂未开放。'],
    ['feature_disabled', { feature: 'community_rewards' }, '社区荣誉服务暂未开放。'],
    ['target_is_provider', null, '收礼账号不能同时作为服务账号'],
    ['purchase_unconfirmed', null, '核对 Steam 账单'],
    ['mail_daily_quota_exceeded', null, '今日邮件发送额度'],
    ['game_already_ordered', { order_status: 'pending_payment' }, '待审批订单'],
    ['game_already_ordered', { order_status: 'gifted' }, '已赠送'],
    ['award_already_ordered', { reactionids: ['1'] }, '同一账号不可重复下单'],
  ])('maps %s to a user-facing message', (code, params, expected) => {
    expect(formatStructuredError(code, params)).toContain(expected)
  })

  it('returns null for unmapped codes so raw backend details stay hidden', () => {
    expect(formatStructuredError('unknown_unmapped_code', null)).toBeNull()
    expect(formatStructuredError(null, null)).toBeNull()
  })
})

describe('persisted order errors', () => {
  it('translates known historical templates and delivery counters', () => {
    expect(translatePersistedError('Order has expired')).toContain('超时')
    expect(translatePersistedError('Community award is already owned by recipient')).toContain('已拥有该枚社区荣誉')
    expect(translatePersistedError('2 of 5 community awards could not be delivered')).toBe(
      '有 2 / 5 项社区奖励暂未送达，可点击重试交付。',
    )
    expect(translatePersistedError('Order has expired (failed after 3 attempts)')).toContain('已尝试 3 次')
  })

  it('does not leak unmapped internal English details', () => {
    expect(translatePersistedError('Raw internal traceback: KeyError')).toBeNull()
  })
})
