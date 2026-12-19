import { describe, expect, it } from 'vitest'

import type { GamePurchaseOption, GameStorePageOptions } from '@/types/games'
import type { GameOrder } from '@/types/orders'
import {
  blockingGameOrderMessage, blockingGameOrderTag, checkOptionLibraryBlock, findBlockingGameOrder,
  quoteBlockReasonText, requiresLiveQuoteAtCheckout, shouldAutoQuoteOption,
} from './games'

function makeOption(overrides: Partial<GamePurchaseOption> = {}): GamePurchaseOption {
  return {
    option_key: 'package:101', item_type: 'package', option_kind: 'game_edition', package_id: 101, bundle_id: null,
    target_app_id: 730, parent_app_id: 730, name: '标准版', image_url: null, price: null, is_giftable: true,
    requires_base_game: false, requires_recipient_quote: false, purchasable: true, purchase_block_reason: null, ...overrides,
  }
}
function makePage(overrides: Partial<GameStorePageOptions> = {}): GameStorePageOptions {
  return {
    app_id: 730, name: 'Test Game', header_image: null, short_description: null, store_url: null,
    is_multi_option: true, default_option_key: 'package:101',
    groups: { editions: [makeOption()], bundles: [], dlcs: [] },
    ...overrides,
  }
}
function makeOrder(overrides: Partial<GameOrder> = {}): GameOrder {
  return {
    id: 1, app_id: 730, game_name: 'CS2', item_type: 'package', package_id: 101, bundle_id: null, target_app_id: 730,
    option_name: '标准版', recipient_steam_id: '76561198000000099', service_steam_id: '76561198000000001',
    price_cents: 810, steam_price_cents: 1000, discount_rate_bps: 8100, currency: 'CNY', price_formatted: '¥8.10',
    status: 'pending_payment', error: null, gift_id: null, purchase_status: 'none', purchase_attempts: 0,
    purchase_reference: null, purchase_error: null, refund_reference: null, refunded_cents: null, refunded_at: null,
    refund_reason: null, created_at: '2026-12-14T10:00:00Z', updated_at: '2026-12-14T10:00:00Z', expires_at: null,
    paid_at: null, gifted_at: null, ...overrides,
  }
}

describe('findBlockingGameOrder', () => {
  it('按同版本、同本体、同捆绑包判重，并放行不同 DLC 与已取消/已退款订单', () => {
    const recipient = '76561198000000099'
    const orders = [
      makeOrder({ id: 10, status: 'pending_payment' }),
      makeOrder({ id: 11, package_id: 901, target_app_id: 731, status: 'cancelled' }),
      makeOrder({ id: 12, item_type: 'bundle', package_id: null, bundle_id: 234, target_app_id: null, status: 'gifted' }),
    ]
    // 同版本与同本体不同版本均阻塞
    expect(findBlockingGameOrder(orders, makeOption({ package_id: 101 }), recipient)?.id).toBe(10)
    expect(findBlockingGameOrder(orders, makeOption({ package_id: 102 }), recipient)?.id).toBe(10)
    // 不同 DLC（target_app_id 不同）不阻塞；已取消的 DLC 不阻塞
    expect(findBlockingGameOrder(orders, makeOption({ option_kind: 'dlc', package_id: 901, target_app_id: 731 }), recipient)).toBeNull()
    // 捆绑包按 bundle_id 判重
    expect(findBlockingGameOrder(orders, makeOption({ option_key: 'bundle:234', item_type: 'bundle', option_kind: 'bundle_cts', package_id: null, bundle_id: 234, target_app_id: null }), recipient)?.id).toBe(12)
    // 换绑其他 Steam 账号后不阻塞
    expect(findBlockingGameOrder(orders, makeOption(), '76561198000000088')).toBeNull()
  })
  it('生成状态标签、提示文案与报价阻断翻译', () => {
    const pending = makeOrder({ status: 'pending_payment' })
    expect(blockingGameOrderTag(pending)).toBe('已下单 · 待审批')
    expect(blockingGameOrderMessage(pending)).toContain('待审批订单')
    expect(blockingGameOrderTag(makeOrder({ status: 'gifted' }))).toBe('已赠送')
    expect(quoteBlockReasonText('game_already_ordered', 'You already have a pending order for this game')).toContain('待审批订单')
  })
})

describe('public library precheck and live quote gating', () => {
  const pubLib = (ids: number[]) => ({ isPublic: true, ownedAppIds: new Set(ids) })
  const privLib = { isPublic: false, ownedAppIds: new Set<number>() }

  it('公开库对已拥有本体/DLC/捆绑包及缺付费本体秒判拦截，不误杀免费本体 DLC 与私密库', () => {
    const edition = makeOption({ target_app_id: 730, parent_app_id: 730 })
    const dlc = makeOption({ option_key: 'package:201', option_kind: 'dlc', package_id: 201, target_app_id: 731, parent_app_id: 730, requires_base_game: true })
    const paidPage = makePage({ app_id: 730, groups: { editions: [edition], bundles: [], dlcs: [dlc] } })
    const freeBasePage = makePage({ app_id: 730, groups: { editions: [], bundles: [], dlcs: [dlc] } })
    const ctsBundle = makeOption({
      option_key: 'bundle:301', item_type: 'bundle', option_kind: 'bundle_cts', package_id: null, bundle_id: 301,
      target_app_id: null, bundle_type: 'complete_the_set',
      included_items: [{ app_id: 730, package_id: 101, name: '本体' }, { app_id: 731, package_id: 201, name: 'DLC' }],
    })
    const mptBundle = makeOption({ ...ctsBundle, option_key: 'bundle:302', option_kind: 'bundle_mpt', bundle_id: 302, bundle_type: 'must_purchase_together' })

    expect(checkOptionLibraryBlock(edition, paidPage, pubLib([730]))).toBe('recipient_already_owns')
    expect(checkOptionLibraryBlock(edition, paidPage, pubLib([400]))).toBeNull()
    expect(checkOptionLibraryBlock(dlc, paidPage, pubLib([400]))).toBe('missing_base_game')
    expect(checkOptionLibraryBlock(dlc, freeBasePage, pubLib([400]))).toBeNull()
    expect(checkOptionLibraryBlock(dlc, paidPage, pubLib([730]))).toBeNull()
    expect(checkOptionLibraryBlock(dlc, paidPage, pubLib([730, 731]))).toBe('recipient_already_owns')
    expect(checkOptionLibraryBlock(mptBundle, paidPage, pubLib([730]))).toBe('recipient_already_owns')
    expect(checkOptionLibraryBlock(ctsBundle, paidPage, pubLib([730]))).toBeNull()
    expect(checkOptionLibraryBlock(ctsBundle, paidPage, pubLib([730, 731]))).toBe('recipient_already_owns')
    expect(checkOptionLibraryBlock(edition, paidPage, privLib)).toBeNull()
    expect(checkOptionLibraryBlock(dlc, paidPage, privLib)).toBeNull()
  })

  it('公开库普通版/DLC 无需弹窗核验且不静默试算，私密库仅在点击订购时逐项试算', () => {
    const edition = makeOption({ target_app_id: 730, parent_app_id: 730 })
    const dlc = makeOption({ option_key: 'package:201', option_kind: 'dlc', package_id: 201, target_app_id: 731, parent_app_id: 730, requires_base_game: true })
    const ctsBundle = makeOption({
      option_key: 'bundle:301', item_type: 'bundle', option_kind: 'bundle_cts', package_id: null, bundle_id: 301,
      target_app_id: null, bundle_type: 'complete_the_set',
      included_items: [{ app_id: 730, package_id: 101, name: '本体' }, { app_id: 731, package_id: 201, name: 'DLC' }],
    })
    const paidPage = makePage({ app_id: 730, groups: { editions: [edition], bundles: [ctsBundle], dlcs: [dlc] } })

    expect(shouldAutoQuoteOption(edition, paidPage, pubLib([400]))).toBe(false)
    expect(requiresLiveQuoteAtCheckout(edition, paidPage, pubLib([400]))).toBe(false)
    expect(shouldAutoQuoteOption(dlc, paidPage, pubLib([730]))).toBe(false)
    expect(requiresLiveQuoteAtCheckout(dlc, paidPage, pubLib([730]))).toBe(false)
    expect(shouldAutoQuoteOption(ctsBundle, paidPage, pubLib([400]))).toBe(false)
    expect(requiresLiveQuoteAtCheckout(ctsBundle, paidPage, pubLib([400]))).toBe(false)
    expect(shouldAutoQuoteOption(ctsBundle, paidPage, pubLib([730]))).toBe(true)
    expect(requiresLiveQuoteAtCheckout(ctsBundle, paidPage, pubLib([730]))).toBe(true)
    expect(shouldAutoQuoteOption(edition, paidPage, privLib)).toBe(false)
    expect(shouldAutoQuoteOption(ctsBundle, paidPage, privLib)).toBe(false)
    expect(requiresLiveQuoteAtCheckout(edition, paidPage, privLib)).toBe(true)
    expect(requiresLiveQuoteAtCheckout(ctsBundle, paidPage, privLib)).toBe(true)
  })
})
