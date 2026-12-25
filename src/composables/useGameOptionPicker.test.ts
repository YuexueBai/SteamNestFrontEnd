import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as gamesApi from '@/api/games'
import { ApiError } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import type { BundleIncludedItem, GameGiftQuote, GamePurchaseOption, GameStorePageOptions, GameSummary } from '@/types/games'

vi.mock('vue', async () => {
  const actual = await vi.importActual<typeof import('vue')>('vue')
  return { ...actual, onBeforeUnmount: () => {} }
})

import { useGameOptionPicker } from '@/composables/useGameOptionPicker'

const FUTURE = '2099-01-01T00:00:00.000Z'
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}
const flush = async (): Promise<void> => {
  for (let i = 0; i < 8; i += 1) await Promise.resolve()
  await nextTick()
  for (let i = 0; i < 4; i += 1) await Promise.resolve()
}

const gameOf = (appId = 400, name = 'Portal'): GameSummary => ({
  app_id: appId, name, image_url: `https://img.example/${appId}.jpg`, price: null, category: null,
})
const optionOf = (overrides: Partial<GamePurchaseOption> = {}): GamePurchaseOption => ({
  option_key: 'package:515', item_type: 'package', option_kind: 'game_edition',
  package_id: 515, bundle_id: null, target_app_id: 400, parent_app_id: 400, name: 'Portal', image_url: null,
  price: { currency: 'CNY', initial_cents: 3500, final_cents: 3500, discount_percent: 0, initial_formatted: null, final_formatted: '¥35.00' },
  is_giftable: true, requires_base_game: false, requires_recipient_quote: false,
  included_items: [], purchasable: true, purchase_block_reason: null, ...overrides,
})
const editionOption = () => optionOf()
const bundleOption = (includedItems: BundleIncludedItem[] = []) => optionOf({
  option_key: 'bundle:234', item_type: 'bundle', option_kind: 'bundle_cts', package_id: null, bundle_id: 234,
  target_app_id: null, name: 'Portal Bundle', requires_recipient_quote: true, bundle_type: 'complete_the_set',
  bundle_discount_pct: 25, included_items: includedItems,
})
const dlcOption = () => optionOf({
  option_key: 'package:930779', option_kind: 'dlc', package_id: 930779, target_app_id: 2593290, name: 'Portal DLC',
  requires_base_game: true, included_items: [],
})
const pageOf = (
  groups: Partial<GameStorePageOptions['groups']>,
  hydration?: GameStorePageOptions['hydration'],
  overrides: Partial<GameStorePageOptions> = {},
): GameStorePageOptions => ({
  app_id: 400, name: 'Portal', header_image: 'https://img.example/400.jpg', short_description: '阶段简介',
  store_url: 'https://store.steampowered.com/app/400/', is_multi_option: true,
  default_option_key: 'package:515', preselected_option_key: null, hydration,
  groups: { editions: [editionOption()], bundles: [], dlcs: [], ...groups }, ...overrides,
})
const quoteOf = (): GameGiftQuote => ({
  giftable: true, block_reason: null, block_message: null, required_app_id: null, quote_id: 'q-1',
  expires_at: FUTURE, price: null, base_cents: null, discount_cents: null, list_price_cents: null,
  deducted_cents: null, included_packages: [], purchasable: true, purchase_block_reason: null,
})
function makePicker(overrides: Partial<Parameters<typeof useGameOptionPicker>[0]> = {}) {
  return useGameOptionPicker({
    providerId: () => null,
    canQuote: () => false,
    onUnauthorized: vi.fn(),
    shouldAutoQuote: () => false,
    ...overrides,
  })
}

describe('useGameOptionPicker', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const auth = useAuthStore()
    auth.session = { accessToken: 'tok-a', username: 'tok-a', expiresAt: FUTURE }
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    auth.sessionEpoch = 1
    vi.spyOn(gamesApi, 'fetchGameOptions').mockRejectedValue(new Error('unexpected fetchGameOptions'))
    vi.spyOn(gamesApi, 'resolveStoreInput').mockRejectedValue(new Error('unexpected resolveStoreInput'))
    vi.spyOn(gamesApi, 'quoteGameOption').mockResolvedValue(quoteOf())
  })

  afterEach(() => vi.restoreAllMocks())

  it('shows a shell options page immediately before stage one resolves', async () => {
    const stage1 = deferred<GameStorePageOptions>()
    vi.mocked(gamesApi.fetchGameOptions).mockImplementation(() => stage1.promise)
    const picker = makePicker()
    const task = picker.inspectGame(gameOf())

    expect(picker.isInOptionsView.value).toBe(true)
    expect(picker.storePageStatus.value).toBe('loading')
    expect(picker.activeStorePage.value).toMatchObject({
      app_id: 400, name: 'Portal', header_image: 'https://img.example/400.jpg',
      groups: { editions: [], bundles: [], dlcs: [] }, hydration: { bundles: 'pending', dlcs: 'pending' },
    })
    expect(gamesApi.fetchGameOptions).toHaveBeenCalledWith(
      'tok-a', 400, null, expect.objectContaining({ progressive: true, signal: expect.any(AbortSignal) }),
    )

    stage1.resolve(pageOf({}, { bundles: 'ready', dlcs: 'ready' }))
    await task
    await flush()
    expect(picker.storePageStatus.value).toBe('ready')
    expect(picker.activeStorePage.value?.short_description).toBe('阶段简介')
    expect(picker.selectedOptionKey.value).toBe('package:515')
  })

  it('keeps stage-one editions usable while stage two hydrates and preserves a user selection', async () => {
    const stage2 = deferred<GameStorePageOptions>()
    vi.mocked(gamesApi.fetchGameOptions)
      .mockResolvedValueOnce(pageOf(
        { editions: [editionOption()], bundles: [bundleOption()] },
        { bundles: 'pending', dlcs: 'pending' },
      ))
      .mockImplementationOnce(() => stage2.promise)
    const picker = makePicker()
    await picker.inspectGame(gameOf())
    await flush()

    expect(picker.storePageStatus.value).toBe('ready')
    expect(picker.activeStorePage.value?.groups.editions).toHaveLength(1)
    expect(picker.activeStorePage.value?.groups.dlcs).toEqual([])
    const bundle = picker.activeStorePage.value?.groups.bundles[0]
    expect(bundle).toBeDefined()
    if (bundle) picker.selectOption(bundle)
    expect(picker.selectedOptionKey.value).toBe('bundle:234')

    const included = [{ app_id: 400, package_id: 515, name: 'Portal' }]
    stage2.resolve(pageOf(
      { editions: [editionOption()], bundles: [bundleOption(included)], dlcs: [dlcOption()] },
      { bundles: 'ready', dlcs: 'ready' },
    ))
    await flush()
    expect(picker.activeStorePage.value?.groups.bundles[0]?.included_items).toEqual(included)
    expect(picker.activeStorePage.value?.groups.dlcs).toHaveLength(1)
    expect(picker.selectedOptionKey.value).toBe('bundle:234')
    expect(gamesApi.fetchGameOptions).toHaveBeenCalledTimes(2)
  })

  it('caches fully hydrated pages until the cache is cleared', async () => {
    const warm = pageOf({ editions: [editionOption()], dlcs: [dlcOption()] }, { bundles: 'ready', dlcs: 'ready' })
    vi.mocked(gamesApi.fetchGameOptions).mockResolvedValue(warm)
    const picker = makePicker()

    await picker.inspectGame(gameOf())
    await flush()
    expect(gamesApi.fetchGameOptions).toHaveBeenCalledTimes(1)
    picker.exitOptionsView()
    expect(picker.isInOptionsView.value).toBe(false)
    await picker.inspectGame(gameOf())
    expect(gamesApi.fetchGameOptions).toHaveBeenCalledTimes(1)
    expect(picker.activeStorePage.value?.groups.dlcs).toHaveLength(1)

    picker.exitOptionsView()
    picker.clearStorePageCache()
    await picker.inspectGame(gameOf())
    expect(gamesApi.fetchGameOptions).toHaveBeenCalledTimes(2)
  })

  it('keeps stage-one content when stage two fails and recovers on explicit retry', async () => {
    vi.mocked(gamesApi.fetchGameOptions)
      .mockResolvedValueOnce(pageOf({ editions: [editionOption()], bundles: [] }, { bundles: 'ready', dlcs: 'pending' }))
      .mockRejectedValueOnce(new ApiError('读取可下载内容失败，请重试。', 502))
      .mockResolvedValueOnce(pageOf({ editions: [editionOption()], dlcs: [dlcOption()] }, { bundles: 'ready', dlcs: 'ready' }))
    const picker = makePicker()
    await picker.inspectGame(gameOf())
    await flush()

    expect(picker.storePageStatus.value).toBe('ready')
    expect(picker.activeStorePage.value?.groups.editions).toHaveLength(1)
    expect(picker.activeStorePage.value?.hydration).toEqual({ bundles: 'ready', dlcs: 'error' })
    expect(picker.hydrationError.value).toBe('读取可下载内容失败，请重试。')
    await picker.retryHydration()
    await flush()
    expect(gamesApi.fetchGameOptions).toHaveBeenNthCalledWith(
      3, 'tok-a', 400, null, expect.objectContaining({ progressive: false, retry: true, signal: expect.any(AbortSignal) }),
    )
    expect(picker.activeStorePage.value?.groups.dlcs).toHaveLength(1)
    expect(picker.hydrationError.value).toBe('')
  })

  it('aborts an in-flight request on exit and ignores its late result', async () => {
    const pending = deferred<GameStorePageOptions>()
    const signals: AbortSignal[] = []
    vi.mocked(gamesApi.fetchGameOptions).mockImplementation((_token, _appId, _provider, config) => {
      if (config?.signal) signals.push(config.signal)
      return pending.promise
    })
    const picker = makePicker()
    const task = picker.inspectGame(gameOf(400, 'Portal'))
    picker.exitOptionsView()
    expect(signals[0]?.aborted).toBe(true)
    pending.resolve(pageOf({}, { bundles: 'ready', dlcs: 'ready' }))
    await task
    await flush()
    expect(picker.isInOptionsView.value).toBe(false)
    expect(picker.storePageStatus.value).toBe('idle')
  })

  it('aborts the previous game request on switch and accepts only the current response', async () => {
    const stale = deferred<GameStorePageOptions>()
    const fresh = deferred<GameStorePageOptions>()
    const signals: AbortSignal[] = []
    vi.mocked(gamesApi.fetchGameOptions)
      .mockImplementationOnce((_token, _appId, _provider, config) => {
        if (config?.signal) signals.push(config.signal)
        return stale.promise
      })
      .mockImplementationOnce((_token, _appId, _provider, config) => {
        if (config?.signal) signals.push(config.signal)
        return fresh.promise
      })
    const picker = makePicker()
    const staleTask = picker.inspectGame(gameOf(400, 'Portal'))
    const freshTask = picker.inspectGame(gameOf(401, 'Portal 2'))
    expect(signals[0]?.aborted).toBe(true)
    expect(signals[1]?.aborted).toBe(false)

    stale.reject(new DOMException('aborted', 'AbortError'))
    fresh.resolve(pageOf({}, { bundles: 'ready', dlcs: 'ready' }, { app_id: 401, name: 'Portal 2' }))
    await Promise.all([staleTask, freshTask])
    await flush()
    expect(picker.storePageStatus.value).toBe('ready')
    expect(picker.activeStorePage.value?.app_id).toBe(401)
    expect(picker.storePageError.value).toBe('')
  })
})
