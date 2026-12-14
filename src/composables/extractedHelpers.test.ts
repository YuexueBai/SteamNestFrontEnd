import { describe, expect, it } from 'vitest'

import { fieldsFrom422, resolveFocusKey, validateEmail, validatePassword, validateUsername, validateVerificationCode } from '@/components/auth/LoginCard/loginCardHelpers'
import { steamId64ToFriendCode } from '@/composables/useGameFriends'
import { appendOrderTimeRow, formatRefundReason, type OrderDetailRow } from '@/composables/useOrderItemShell'

describe('extracted shared helpers', () => {
  it('formats refund reasons and appends non-empty time rows', () => {
    expect(formatRefundReason('  ')).toBe('')
    expect(formatRefundReason('Recipient already owns this item or part of this bundle')).toBe('收礼账号已拥有该内容（或已拥有整套捆绑包中的部分项目），无法重复赠送。')
    expect(formatRefundReason('管理员手工退款')).toBe('管理员手工退款')
    expect(formatRefundReason('unknown english detail')).toBe('已按订单规则原路退款')
    const rows: OrderDetailRow[] = []
    appendOrderTimeRow(rows, '支付时间', '2026-01-01 10:00', null)
    appendOrderTimeRow(rows, '退款时间', '', '2026-01-02T00:00:00Z')
    expect(rows).toEqual([{ label: '支付时间', timeText: '2026-01-01 10:00', timeIso: null }])
  })
  it('converts SteamID64 to Steam friend code', () => {
    expect(steamId64ToFriendCode(' 76561198000000000 ')).toBe('39734272')
    expect(steamId64ToFriendCode('76561197960265728')).toBeNull()
    expect(steamId64ToFriendCode('invalid')).toBeNull()
    expect(steamId64ToFriendCode(null)).toBeNull()
  })
  it('validates auth fields and maps 422/focus targets', () => {
    expect(validateUsername('ab')).toBeTruthy()
    expect(validateUsername('valid_name')).toBeNull()
    expect(validatePassword('short')).toBeTruthy()
    expect(validatePassword('long-enough')).toBeNull()
    expect(validateEmail('bad')).toBeTruthy()
    expect(validateEmail('User@Example.com')).toBeNull()
    expect(validateVerificationCode('12345', 6)).toBeTruthy()
    expect(validateVerificationCode('123456', 6)).toBeNull()
    expect(fieldsFrom422({ detail: [{ loc: ['body', 'username'] }, { loc: ['body', 'verification_code'] }, { loc: ['body', 'other'] }] })).toEqual(['username', 'verificationCode'])
    expect(resolveFocusKey('login', 'credentials', 'email')).toBeNull()
    expect(resolveFocusKey('register', 'email', 'username')).toBe('email')
    expect(resolveFocusKey('register', 'credentials', 'verificationCode')).toBe('confirm')
  })
})
