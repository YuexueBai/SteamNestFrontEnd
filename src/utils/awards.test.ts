import { describe, expect, it } from 'vitest'

import type { AwardCatalogItem, AwardProviderView } from '@/types/awards'
import { awardAvailability, checkoutCta, listPriceCents, pickAffordableAwards, providerHardBlocked } from './awards'

const award = (id: string, cost: number): AwardCatalogItem => ({ reactionid: id, title: id, points_cost: cost })
const provider = (overrides: Partial<AwardProviderView> = {}): AwardProviderView => ({
  steam_id: '76561198000000000', nickname: '服务账号', avatar_url: null, points: 5000, available_points: 5000,
  selectable: true, reason: 'ok', reserved_points: 0, personalized: true, ordered_reactionids: null,
  giftable_reactionids: null, gifted_reactionids: null,
  ...overrides,
})
const EMPTY = new Set<string>()

describe('awardAvailability', () => {
  it('已赠送记录优先于已下单', () => {
    expect(awardAvailability({ award: award('1', 100), provider: provider(), selected: EMPTY, giftedIds: new Set(['1']), orderedIds: new Set(['1']), giftableIds: new Set(['1']), remaining: 5000 })).toBe('gifted')
  })
  it('已下单记录显示为 ordered，不可继续勾选', () => {
    expect(awardAvailability({ award: award('1', 100), provider: provider(), selected: EMPTY, giftedIds: EMPTY, orderedIds: new Set(['1']), giftableIds: new Set(['1']), remaining: 5000 })).toBe('ordered')
  })
  it('已选项永远可以取消，即使剩余点数不足', () => {
    expect(awardAvailability({ award: award('1', 1000), provider: provider({ available_points: 0, points: 0 }), selected: new Set(['1']), giftedIds: EMPTY, giftableIds: new Set(['1']), remaining: 0 })).toBe('enabled')
  })
  it('没有当前服务账号时按账号不可用处理', () => {
    expect(awardAvailability({ award: award('1', 100), provider: null, selected: EMPTY, giftedIds: EMPTY, giftableIds: new Set(['1']), remaining: null })).toBe('blocked')
  })
  it('不在后端权威可赠送集合中时判定为点数不足', () => {
    expect(awardAvailability({ award: award('1', 100), provider: provider(), selected: EMPTY, giftedIds: EMPTY, giftableIds: new Set(['2']), remaining: 5000 })).toBe('insufficient')
  })
  it('剩余点数不足为 insufficient，刚好够为 enabled', () => {
    const base = { award: award('1', 1000), provider: provider(), selected: EMPTY, giftedIds: EMPTY, giftableIds: new Set(['1']) }
    expect(awardAvailability({ ...base, remaining: 999 })).toBe('insufficient')
    expect(awardAvailability({ ...base, remaining: 1000 })).toBe('enabled')
  })
})

describe('pickAffordableAwards', () => {
  const catalog = [award('a', 100), award('b', 800), award('c', 500)]
  it('按目录顺序贪心装填，跳过买不起的项并继续尝试更便宜的', () => {
    expect([...pickAffordableAwards(catalog, new Set(['a', 'b', 'c']), 600)]).toEqual(['a', 'c'])
  })
  it('传入 preferred 时只做剪枝，不新增未选项', () => {
    expect([...pickAffordableAwards(catalog, new Set(['a', 'b', 'c']), 1000, new Set(['b']))]).toEqual(['b'])
  })
  it('budget 为 null 时选中全部可赠送项', () => {
    expect([...pickAffordableAwards(catalog, new Set(['a', 'c']), null)]).toEqual(['a', 'c'])
  })
})

describe('checkoutCta', () => {
  const ready = { access: 'ready' as const, providersCount: 1, hasProvider: true, providerBlocked: false, selectedPoints: 500, providerPoints: 5000, hasOffer: true }
  it('数据无效优先于身份门槛', () => {
    expect(checkoutCta({ ...ready, access: 'anonymous', selectedPoints: 0 })).toEqual({ label: '请选择荣誉', disabled: true, tone: 'data' })
  })
  it('未登录时按钮仍可点击，文案提示登录', () => {
    expect(checkoutCta({ ...ready, access: 'anonymous' })).toEqual({ label: '登录后送出', disabled: false, tone: 'identity' })
  })
  it('未绑定时按钮仍可点击，文案提示绑定', () => {
    expect(checkoutCta({ ...ready, access: 'unbound' })).toEqual({ label: '绑定 Steam 后送出', disabled: false, tone: 'identity' })
  })
  it('绑定加载中或读取失败时禁用主按钮，避免误开绑定弹窗', () => {
    expect(checkoutCta({ ...ready, access: 'loading' })).toEqual({ label: '正在读取…', disabled: true, tone: 'data' })
    expect(checkoutCta({ ...ready, access: 'error' })).toEqual({ label: '读取绑定失败', disabled: true, tone: 'data' })
  })
  it('数据与身份就绪时可提交', () => {
    expect(checkoutCta(ready)).toEqual({ label: '送出荣誉', disabled: false, tone: 'ready' })
  })
})

describe('providerHardBlocked', () => {
  it('点数读取失败或账号不可用时为硬阻断', () => {
    expect(providerHardBlocked({ points: null, available_points: 0, reason: 'ok' })).toBe(true)
    expect(providerHardBlocked({ points: 0, available_points: 0, reason: 'target_is_provider' })).toBe(true)
    expect(providerHardBlocked({ points: 100, available_points: 100, reason: 'ok' })).toBe(false)
  })
})

describe('listPriceCents', () => {
  it('按千点单价向上取整到分', () => {
    const pricing = { currency: 'CNY', price_cents_per_1000_points: 100 }
    expect(listPriceCents(500, pricing)).toBe(50)
    expect(listPriceCents(1, pricing)).toBe(1)
    expect(listPriceCents(0, pricing)).toBe(0)
  })
})
