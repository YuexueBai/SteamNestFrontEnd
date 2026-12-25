import { describe, expect, it } from 'vitest'

import type { GamePurchaseOption, GameStorePageOptions } from '@/types/games'
import type { GameOrder } from '@/types/orders'
import {
  blockingGameOrderMessage,
  blockingGameOrderTag,
  checkOptionLibraryBlock,
  findBlockingGameOrder,
  quoteBlockReasonText,
  requiresLiveQuoteAtCheckout,
  shouldAutoQuoteOption,
} from './games'

const RECIPIENT = '76561198000000099'

const makeOption = (overrides: Partial<GamePurchaseOption> = {}): GamePurchaseOption => ({
  option_key: 'package:101', item_type: 'package', option_kind: 'game_edition', package_id: 101,
  bundle_id: null, target_app_id: 730, parent_app_id: 730, name: '标准版', image_url: null,
  price: null, is_giftable: true, requires_base_game: false, requires_recipient_quote: false,
  purchasable: true, purchase_block_reason: null, ...overrides,
})

const makePage = (overrides: Partial<GameStorePageOptions> = {}): GameStorePageOptions => ({
  app_id: 730, name: 'Test Game', header_image: null, short_description: null, store_url: null,
  is_multi_option: true, default_option_key: 'package:101',
  groups: { editions: [makeOption()], bundles: [], dlcs: [] }, ...overrides,
})

const makeOrder = (overrides: Partial<GameOrder> = {}): GameOrder => ({
  id: 1, app_id: 730, game_name: 'CS2', item_type: 'package', package_id: 101, bundle_id: null,
  target_app_id: 730, option_name: '标准版', recipient_steam_id: RECIPIENT,
  service_steam_id: '76561198000000001', price_cents: 810, steam_price_cents: 1000,
  discount_rate_bps: 8100, currency: 'CNY', price_formatted: '¥8.10', status: 'pending_payment',
  error: null, gift_id: null, purchase_status: 'none', purchase_attempts: 0, purchase_reference: null,
  purchase_error: null, refund_reference: null, refunded_cents: null, refunded_at: null,
  refund_reason: null, created_at: '2026-12-14T10:00:00Z', updated_at: '2026-12-14T10:00:00Z',
  expires_at: null, paid_at: null, gifted_at: null, ...overrides,
})

describe('existing game order detection', () => {
  const orders = [
    makeOrder({ id: 10 }),
    makeOrder({ id: 11, package_id: 901, target_app_id: 731, status: 'cancelled' }),
    makeOrder({ id: 12, item_type: 'bundle', package_id: null, bundle_id: 234, target_app_id: null, status: 'gifted' }),
  ]

  it('matches the same edition or base game while allowing unrelated DLC and non-blocking states', () => {
    expect(findBlockingGameOrder(orders, makeOption({ package_id: 101 }), RECIPIENT)?.id).toBe(10)
    expect(findBlockingGameOrder(orders, makeOption({ package_id: 102 }), RECIPIENT)?.id).toBe(10)
    expect(findBlockingGameOrder(orders, makeOption({ option_kind: 'dlc', package_id: 901, target_app_id: 731 }), RECIPIENT)).toBeNull()
    expect(findBlockingGameOrder(orders, makeOption({
      option_key: 'bundle:234', item_type: 'bundle', option_kind: 'bundle_cts',
      package_id: null, bundle_id: 234, target_app_id: null,
    }), RECIPIENT)?.id).toBe(12)
    expect(findBlockingGameOrder(orders, makeOption(), '76561198000000088')).toBeNull()
  })

  it('produces consistent status labels and user-facing quote messages', () => {
    const pending = makeOrder({ status: 'pending_payment' })
    expect(blockingGameOrderTag(pending)).toBe('已下单 · 待审批')
    expect(blockingGameOrderMessage(pending)).toContain('待审批订单')
    expect(blockingGameOrderTag(makeOrder({ status: 'gifted' }))).toBe('已赠送')
    expect(quoteBlockReasonText('game_already_ordered', 'You already have a pending order for this game')).toContain('待审批订单')
  })
})

describe('public library precheck and quote policy', () => {
  const publicLibrary = (ids: number[]) => ({ isPublic: true, ownedAppIds: new Set(ids) })
  const privateLibrary = { isPublic: false, ownedAppIds: new Set<number>() }
  const edition = makeOption({ target_app_id: 730, parent_app_id: 730 })
  const dlc = makeOption({
    option_key: 'package:201', option_kind: 'dlc', package_id: 201,
    target_app_id: 731, parent_app_id: 730, requires_base_game: true,
  })
  const paidPage = makePage({ app_id: 730, groups: { editions: [edition], bundles: [], dlcs: [dlc] } })
  const freeBasePage = makePage({ app_id: 730, groups: { editions: [], bundles: [], dlcs: [dlc] } })
  const bundleBase = {
    option_key: 'bundle:301', item_type: 'bundle' as const, package_id: null, bundle_id: 301,
    target_app_id: null, bundle_type: 'complete_the_set' as const, included_items: [
      { app_id: 730, package_id: 101, name: '本体' },
      { app_id: 731, package_id: 201, name: 'DLC' },
    ],
  }
  const ctsBundle = makeOption({ ...bundleBase, option_kind: 'bundle_cts' })
  const mptBundle = makeOption({ ...bundleBase, option_key: 'bundle:302', option_kind: 'bundle_mpt', bundle_id: 302, bundle_type: 'must_purchase_together' })

  it('blocks owned products or missing paid bases without penalizing free bases or private libraries', () => {
    expect(checkOptionLibraryBlock(edition, paidPage, publicLibrary([730]))).toBe('recipient_already_owns')
    expect(checkOptionLibraryBlock(edition, paidPage, publicLibrary([400]))).toBeNull()
    expect(checkOptionLibraryBlock(dlc, paidPage, publicLibrary([400]))).toBe('missing_base_game')
    expect(checkOptionLibraryBlock(dlc, freeBasePage, publicLibrary([400]))).toBeNull()
    expect(checkOptionLibraryBlock(dlc, paidPage, publicLibrary([730]))).toBeNull()
    expect(checkOptionLibraryBlock(dlc, paidPage, publicLibrary([730, 731]))).toBe('recipient_already_owns')
    expect(checkOptionLibraryBlock(mptBundle, paidPage, publicLibrary([730]))).toBe('recipient_already_owns')
    expect(checkOptionLibraryBlock(ctsBundle, paidPage, publicLibrary([730]))).toBeNull()
    expect(checkOptionLibraryBlock(ctsBundle, paidPage, publicLibrary([730, 731]))).toBe('recipient_already_owns')
    expect(checkOptionLibraryBlock(edition, paidPage, privateLibrary)).toBeNull()
    expect(checkOptionLibraryBlock(dlc, paidPage, privateLibrary)).toBeNull()
  })

  it('only auto-quotes and live-quotes cases whose result depends on recipient ownership', () => {
    const page = makePage({ app_id: 730, groups: { editions: [edition], bundles: [ctsBundle], dlcs: [dlc] } })
    expect(shouldAutoQuoteOption(edition, page, publicLibrary([400]))).toBe(false)
    expect(requiresLiveQuoteAtCheckout(edition, page, publicLibrary([400]))).toBe(false)
    expect(shouldAutoQuoteOption(dlc, page, publicLibrary([730]))).toBe(false)
    expect(requiresLiveQuoteAtCheckout(dlc, page, publicLibrary([730]))).toBe(false)
    expect(shouldAutoQuoteOption(ctsBundle, page, publicLibrary([400]))).toBe(false)
    expect(requiresLiveQuoteAtCheckout(ctsBundle, page, publicLibrary([400]))).toBe(false)
    expect(shouldAutoQuoteOption(ctsBundle, page, publicLibrary([730]))).toBe(true)
    expect(requiresLiveQuoteAtCheckout(ctsBundle, page, publicLibrary([730]))).toBe(true)
    expect(shouldAutoQuoteOption(edition, page, privateLibrary)).toBe(false)
    expect(shouldAutoQuoteOption(ctsBundle, page, privateLibrary)).toBe(false)
    expect(requiresLiveQuoteAtCheckout(edition, page, privateLibrary)).toBe(true)
    expect(requiresLiveQuoteAtCheckout(ctsBundle, page, privateLibrary)).toBe(true)
  })
})
