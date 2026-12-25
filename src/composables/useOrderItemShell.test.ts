import { describe, expect, it } from 'vitest'

import { appendOrderTimeRow, formatRefundReason, type OrderDetailRow } from './useOrderItemShell'

describe('order item shell helpers', () => {
  it('translates known refund reasons and hides unmapped English internals', () => {
    expect(formatRefundReason('  ')).toBe('')
    expect(formatRefundReason('管理员手工退款')).toBe('管理员手工退款')
    expect(formatRefundReason('Recipient already owns this item or part of this bundle')).toContain('已拥有该内容')
    expect(formatRefundReason('unknown english detail')).toBe('已按订单规则原路退款')
  })

  it('appends only rows with a visible time value', () => {
    const rows: OrderDetailRow[] = []
    appendOrderTimeRow(rows, '支付时间', '2026-01-01 10:00', null)
    appendOrderTimeRow(rows, '退款时间', '', '2026-01-02T00:00:00Z')
    expect(rows).toEqual([{ label: '支付时间', timeText: '2026-01-01 10:00', timeIso: null }])
  })
})
