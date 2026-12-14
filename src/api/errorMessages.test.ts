import { describe, expect, it } from 'vitest'

import { formatStructuredError, translatePersistedError } from './errorMessages'

describe('formatStructuredError', () => {
  it('按参数格式化 friendship_too_recent、too_many_pending_orders 与验证码错误', () => {
    expect(formatStructuredError('friendship_too_recent', { required_days: 3 })).toContain('3 天')
    expect(formatStructuredError('too_many_pending_orders', { limit: 3 })).toContain('3 笔')
    expect(formatStructuredError('email_code_cooldown', { retry_after_seconds: 45 })).toContain(
      '45 秒',
    )
    expect(formatStructuredError('email_code_invalid', { remaining_attempts: 2 })).toContain(
      '2 次',
    )
  })

  it('按 feature 参数格式化 feature_disabled', () => {
    expect(formatStructuredError('feature_disabled', { feature: 'game_shop' })).toBe(
      '游戏出售服务暂未开放。',
    )
    expect(formatStructuredError('feature_disabled', { feature: 'community_rewards' })).toBe(
      '社区荣誉服务暂未开放。',
    )
  })

  it('映射 target_is_provider 与后端新增的采购/邮件错误码', () => {
    expect(formatStructuredError('target_is_provider', null)).toContain('收礼账号不能同时作为服务账号')
    expect(formatStructuredError('purchase_unconfirmed', null)).toContain('核对 Steam 账单')
    expect(formatStructuredError('mail_daily_quota_exceeded', null)).toContain('今日邮件发送额度')
    expect(formatStructuredError('too_many_pending_orders', { max_pending: 3 })).toContain('最多 3 笔')
    expect(
      formatStructuredError('too_many_pending_orders', { limit: 3, order_type: 'game' }),
    ).toContain('游戏待审批订单已达上限（最多 3 笔）')
    expect(
      formatStructuredError('too_many_pending_orders', { limit: 3, order_type: 'award' }),
    ).toContain('社区荣誉待审批订单已达上限（最多 3 笔）')
    expect(formatStructuredError('game_already_ordered', { order_status: 'pending_payment' })).toContain(
      '待审批订单',
    )
    expect(formatStructuredError('game_already_ordered', { order_status: 'gifted' })).toContain(
      '已赠送',
    )
    expect(formatStructuredError('award_already_ordered', { reactionids: ['1'] })).toContain(
      '同一账号不可重复下单',
    )
    expect(formatStructuredError('unknown_unmapped_code', null)).toBeNull()
  })
})

describe('translatePersistedError', () => {
  it('翻译已落库的英文订单错误及部分交付模板', () => {
    expect(translatePersistedError('Order has expired')).toContain('超时')
    expect(translatePersistedError('Community award is already owned by recipient')).toContain(
      '已拥有该枚社区荣誉',
    )
    expect(
      translatePersistedError('2 of 5 community awards could not be delivered'),
    ).toBe('有 2 / 5 项社区奖励暂未送达，可点击重试交付。')
    expect(
      translatePersistedError('Order has expired (failed after 3 attempts)'),
    ).toContain('已尝试 3 次')
  })

  it('未收录的英文原始文案返回 null，不透传给用户', () => {
    expect(translatePersistedError('Raw internal traceback: KeyError')).toBeNull()
  })
})
