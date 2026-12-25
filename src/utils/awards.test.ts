import { describe, expect, it } from 'vitest'

import type { AwardCatalogItem, AwardProviderView, AwardPricingView } from '@/types/awards'
import {
  awardAvailability,
  checkoutCta,
  listPriceCents,
  pickAffordableAwards,
  providerHardBlocked,
  type AwardAvailabilityInput,
  type CheckoutCtaInput,
} from './awards'

const EMPTY = new Set<string>()
const award = (id: string, cost = 100): AwardCatalogItem => ({ reactionid: id, title: id, points_cost: cost })
const provider = (overrides: Partial<AwardProviderView> = {}): AwardProviderView => ({
  steam_id: '76561198000000000',
  nickname: '服务账号',
  avatar_url: null,
  points: 5000,
  available_points: 5000,
  selectable: true,
  reason: 'ok',
  reserved_points: 0,
  personalized: true,
  ordered_reactionids: null,
  giftable_reactionids: null,
  gifted_reactionids: null,
  ...overrides,
})
const availability = (overrides: Partial<AwardAvailabilityInput> = {}) =>
  awardAvailability({
    award: award('1'),
    provider: provider(),
    selected: EMPTY,
    giftedIds: EMPTY,
    orderedIds: EMPTY,
    giftableIds: new Set(['1']),
    remaining: 5000,
    ...overrides,
  })

describe('awardAvailability', () => {
  it('applies status precedence from gifted through selectable', () => {
    expect(availability({ giftedIds: new Set(['1']), orderedIds: new Set(['1']) })).toBe('gifted')
    expect(availability({ orderedIds: new Set(['1']) })).toBe('ordered')
    expect(availability({ selected: new Set(['1']), remaining: 0 })).toBe('enabled')
    expect(availability({ provider: null, remaining: null })).toBe('blocked')
    expect(availability({ provider: provider({ reason: 'cookie_expired' }) })).toBe('blocked')
    expect(availability({ giftableIds: new Set(['2']) })).toBe('insufficient')
    expect(availability({ award: award('1', 1000), remaining: 999 })).toBe('insufficient')
    expect(availability({ award: award('1', 1000), remaining: 1000 })).toBe('enabled')
  })
})

describe('pickAffordableAwards', () => {
  const catalog = [award('a', 100), award('b', 800), award('c', 500)]

  it('greedily skips unaffordable items but keeps checking cheaper later entries', () => {
    expect([...pickAffordableAwards(catalog, new Set(['a', 'b', 'c']), 600)]).toEqual(['a', 'c'])
  })

  it('uses preferred only for pruning and treats a null budget as unlimited', () => {
    expect([...pickAffordableAwards(catalog, new Set(['a', 'b', 'c']), 1000, new Set(['b']))]).toEqual(['b'])
    expect([...pickAffordableAwards(catalog, new Set(['a', 'c']), null)]).toEqual(['a', 'c'])
  })
})

describe('checkoutCta', () => {
  const ready: CheckoutCtaInput = {
    access: 'ready',
    providersCount: 1,
    hasProvider: true,
    providerBlocked: false,
    selectedPoints: 500,
    providerPoints: 5000,
    hasOffer: true,
  }

  it('reports data problems before identity gates and keeps identity actions clickable', () => {
    expect(checkoutCta({ ...ready, selectedPoints: 0, access: 'anonymous' })).toEqual({
      label: '请选择荣誉', disabled: true, tone: 'data',
    })
    expect(checkoutCta({ ...ready, access: 'anonymous' })).toEqual({
      label: '登录后送出', disabled: false, tone: 'identity',
    })
    expect(checkoutCta({ ...ready, access: 'unbound' })).toEqual({
      label: '绑定 Steam 后送出', disabled: false, tone: 'identity',
    })
    expect(checkoutCta({ ...ready, access: 'loading' }).disabled).toBe(true)
    expect(checkoutCta({ ...ready, access: 'error' }).disabled).toBe(true)
    expect(checkoutCta(ready)).toEqual({ label: '送出荣誉', disabled: false, tone: 'ready' })
  })
})

describe('award pricing and provider blocking', () => {
  it('hard-blocks missing points and non-purchasable provider reasons', () => {
    expect(providerHardBlocked({ points: null, available_points: 0, reason: 'ok' })).toBe(true)
    expect(providerHardBlocked({ points: 0, available_points: 0, reason: 'target_is_provider' })).toBe(true)
    expect(providerHardBlocked({ points: 100, available_points: 100, reason: 'ok' })).toBe(false)
  })

  it('rounds fractional cent prices upward and returns zero for empty selections', () => {
    const pricing: AwardPricingView = { currency: 'CNY', price_cents_per_1000_points: 100 }
    expect(listPriceCents(500, pricing)).toBe(50)
    expect(listPriceCents(1, pricing)).toBe(1)
    expect(listPriceCents(0, pricing)).toBe(0)
  })
})
