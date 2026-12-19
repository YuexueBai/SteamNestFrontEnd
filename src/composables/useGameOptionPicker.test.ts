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

const future = '2099-01-01T00:00:00.000Z'
const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve()
  await nextTick()
  for (let i = 0; i < 6; i += 1) await Promise.resolve()
}
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}
const gameOf = (appId = 400, name = 'Portal'): GameSummary => ({
  app_id: appId, name, image_url: `https://img.example/${appId}.jpg`, price: null, category: null,
})
const editionOption = (): GamePurchaseOption => ({
  option_key: 'package:515', item_type: 'package', option_kind: 'game_edition',
  package_id: 515, bundle_id: null, target_app_id: 400, parent_app_id: 400,
  name: 'Portal', image_url: null,
  price: { currency: 'CNY', initial_cents: 3500, final_cents: 3500, discount_percent: 0, initial_formatted: null, final_formatted: '¥35.00' },
  is_giftable: true, requires_base_game: false, requires_recipient_quote: false,
  included_items: [], purchasable: true, purchase_block_reason: null,
})
const bundleOption = (includedItems: BundleIncludedItem[] = []): GamePurchaseOption => ({
  option_key: 'bundle:234', item_type: 'bundle', option_kind: 'bundle_cts',
  package_id: null, bundle_id: 234, target_app_id: null, parent_app_id: 400,
  name: 'Portal Bundle', image_url: null,
  price: { currency: 'CNY', initial_cents: 5250, final_cents: 5250, discount_percent: 0, initial_formatted: null, final_formatted: '¥52.50' },
  is_giftable: true, requires_base_game: false, requires_recipient_quote: true,
  bundle_type: 'complete_the_set', bundle_discount_pct: 25,
  included_items: includedItems, purchasable: true, purchase_block_reason: null,
})
const dlcOption = (): GamePurchaseOption => ({
  option_key: 'package:930779', item_type: 'package', option_kind: 'dlc',
  package_id: 930779, bundle_id: null, target_app_id: 2593290, parent_app_id: 400,
  name: 'Portal DLC', image_url: null,
  price: { currency: 'CNY', initial_cents: 1200, final_cents: 1200, discount_percent: 0, initial_formatted: null, final_formatted: '¥12.00' },
  is_giftable: true, requires_base_game: true, requires_recipient_quote: false,
  included_items: [], purchasable: true, purchase_block_reason: null,
})
const pageOf = (
  groups: Partial<GameStorePageOptions['groups']>,
  hydration?: GameStorePageOptions['hydration'],
  overrides: Partial<GameStorePageOptions> = {},
): GameStorePageOptions => ({
  app_id: 400, name: 'Portal', header_image: 'https://img.example/400.jpg',
  short_description: '阶段简介', store_url: 'https://store.steampowered.com/app/400/',
  is_multi_option: true, default_option_key: 'package:515', preselected_option_key: null,
  hydration, groups: { editions: [editionOption()], bundles: [], dlcs: [], ...groups }, ...overrides,
})
const quoteOf = (): GameGiftQuote => ({
  giftable: true, block_reason: null, block_message: null, required_app_id: null,
  quote_id: 'q-1', expires_at: future, price: null,
  base_cents: null, discount_cents: null, list_price_cents: null, deducted_cents: null,
  included_packages: [], purchasable: true, purchase_block_reason: null,
})
function makePicker(overrides: Partial<Parameters<typeof useGameOptionPicker>[0]> = {}) {
  return useGameOptionPicker({
    providerId: () => null, canQuote: () => false, onUnauthorized: vi.fn(),
    shouldAutoQuote: () => false, ...overrides,
  })
}

describe('useGameOptionPicker progressive hydration', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const auth = useAuthStore()
    auth.session = { accessToken: 'tok-a', username: 'tok-a', expiresAt: future }
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    auth.sessionEpoch = 1
    vi.spyOn(gamesApi, 'fetchGameOptions').mockRejectedValue(new Error('unexpected fetchGameOptions'))
    vi.spyOn(gamesApi, 'resolveStoreInput').mockRejectedValue(new Error('unexpected resolveStoreInput'))
    vi.spyOn(gamesApi, 'quoteGameOption').mockResolvedValue(quoteOf())
  })
  afterEach(() => vi.restoreAllMocks())

  it('enters the options view immediately with a shell page before Stage 1 resolves', async () => {
    const stage1 = deferred<GameStorePageOptions>()
    vi.mocked(gamesApi.fetchGameOptions).mockImplementation(() => stage1.promise)
    const picker = makePicker()
    const task = picker.inspectGame(gameOf())

    expect(picker.isInOptionsView.value).toBe(true)
    expect(picker.storePageStatus.value).toBe('loading')
    expect(picker.activeStorePage.value).toMatchObject({
      app_id: 400, name: 'Portal', header_image: 'https://img.example/400.jpg',
      groups: { editions: [], bundles: [], dlcs: [] },
      hydration: { bundles: 'pending', dlcs: 'pending' },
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

  it('keeps Stage-1 editions usable, auto-runs Stage 2, and preserves the user selection on merge', async () => {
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
    expect(picker.activeStorePage.value?.groups.bundles).toHaveLength(1)
    expect(picker.activeStorePage.value?.groups.bundles[0]?.included_items).toEqual([])
    expect(picker.activeStorePage.value?.groups.dlcs).toEqual([])
    expect(gamesApi.fetchGameOptions).toHaveBeenNthCalledWith(
      2, 'tok-a', 400, null, expect.objectContaining({ progressive: false, signal: expect.any(AbortSignal) }),
    )

    const bundle = picker.activeStorePage.value?.groups.bundles[0]
    expect(bundle).toBeDefined()
    if (bundle) picker.selectOption(bundle)
    expect(picker.selectedOptionKey.value).toBe('bundle:234')

    stage2.resolve(pageOf(
      {
        editions: [editionOption()],
        bundles: [bundleOption([{ app_id: 400, package_id: 515, name: 'Portal' }])],
        dlcs: [dlcOption()],
      },
      { bundles: 'ready', dlcs: 'ready' },
    ))
    await flush()

    expect(picker.activeStorePage.value?.groups.bundles[0]?.included_items).toEqual([
      { app_id: 400, package_id: 515, name: 'Portal' },
    ])
    expect(picker.activeStorePage.value?.groups.dlcs).toHaveLength(1)
    expect(picker.activeStorePage.value?.hydration).toEqual({ bundles: 'ready', dlcs: 'ready' })
    expect(picker.selectedOptionKey.value).toBe('bundle:234')
    expect(picker.selectedOption.value?.option_key).toBe('bundle:234')
    expect(gamesApi.fetchGameOptions).toHaveBeenCalledTimes(2)
  })

  it('caches a warm response for 1 call and serves repeated entry with 0 calls until cleared', async () => {
    const warm = pageOf(
      { editions: [editionOption()], dlcs: [dlcOption()] },
      { bundles: 'ready', dlcs: 'ready' },
    )
    vi.mocked(gamesApi.fetchGameOptions).mockResolvedValue(warm)
    const picker = makePicker()
    await picker.inspectGame(gameOf())
    await flush()
    expect(gamesApi.fetchGameOptions).toHaveBeenCalledTimes(1)

    picker.exitOptionsView()
    expect(picker.isInOptionsView.value).toBe(false)
    await picker.inspectGame(gameOf())
    expect(gamesApi.fetchGameOptions).toHaveBeenCalledTimes(1)
    expect(picker.isInOptionsView.value).toBe(true)
    expect(picker.activeStorePage.value?.groups.dlcs).toHaveLength(1)

    picker.exitOptionsView()
    picker.clearStorePageCache()
    await picker.inspectGame(gameOf())
    expect(gamesApi.fetchGameOptions).toHaveBeenCalledTimes(2)
  })

  it('keeps Stage-1 data when Stage 2 fails and recovers through retryHydration', async () => {
    vi.mocked(gamesApi.fetchGameOptions)
      .mockResolvedValueOnce(pageOf(
        { editions: [editionOption()], bundles: [] },
        { bundles: 'ready', dlcs: 'pending' },
      ))
      .mockRejectedValueOnce(new ApiError('读取可下载内容失败，请重试。', 502))
      .mockResolvedValueOnce(pageOf(
        { editions: [editionOption()], dlcs: [dlcOption()] },
        { bundles: 'ready', dlcs: 'ready' },
      ))
    const picker = makePicker()
    await picker.inspectGame(gameOf())
    await flush()

    expect(picker.storePageStatus.value).toBe('ready')
    expect(picker.activeStorePage.value?.groups.editions).toHaveLength(1)
    expect(picker.activeStorePage.value?.hydration).toEqual({ bundles: 'ready', dlcs: 'error' })
    expect(picker.hydrationError.value).toBe('读取可下载内容失败，请重试。')
    expect(picker.isInOptionsView.value).toBe(true)
    expect(gamesApi.fetchGameOptions).toHaveBeenNthCalledWith(
      2, 'tok-a', 400, null, expect.objectContaining({ progressive: false, signal: expect.any(AbortSignal) }),
    )

    await picker.retryHydration()
    await flush()
    expect(gamesApi.fetchGameOptions).toHaveBeenNthCalledWith(
      3, 'tok-a', 400, null, expect.objectContaining({ progressive: false, retry: true, signal: expect.any(AbortSignal) }),
    )
    expect(picker.activeStorePage.value?.hydration).toEqual({ bundles: 'ready', dlcs: 'ready' })
    expect(picker.activeStorePage.value?.groups.dlcs).toHaveLength(1)
    expect(picker.hydrationError.value).toBe('')
    expect(picker.storePageStatus.value).toBe('ready')
  })

  it('aborts in-flight requests on exit or game switch and ignores stale responses', async () => {
    const first = deferred<GameStorePageOptions>()
    const second = deferred<GameStorePageOptions>()
    const signals: AbortSignal[] = []
    vi.mocked(gamesApi.fetchGameOptions)
      .mockImplementationOnce((_token, _appId, _provider, config) => {
        if (config?.signal) signals.push(config.signal)
        return first.promise
      })
      .mockImplementationOnce((_token, _appId, _provider, config) => {
        if (config?.signal) signals.push(config.signal)
        return second.promise
      })
    const picker = makePicker()
    const firstTask = picker.inspectGame(gameOf(400, 'Portal'))
    picker.exitOptionsView()
    expect(signals[0]?.aborted).toBe(true)
    first.resolve(pageOf({}, { bundles: 'ready', dlcs: 'ready' }))
    await firstTask
    await flush()
    expect(picker.isInOptionsView.value).toBe(false)
    expect(picker.storePageStatus.value).toBe('idle')

    const stale = deferred<GameStorePageOptions>()
    const fresh = deferred<GameStorePageOptions>()
    const switchSignals: AbortSignal[] = []
    vi.mocked(gamesApi.fetchGameOptions).mockReset()
    vi.mocked(gamesApi.fetchGameOptions)
      .mockImplementationOnce((_token, _appId, _provider, config) => {
        if (config?.signal) switchSignals.push(config.signal)
        return stale.promise
      })
      .mockImplementationOnce((_token, _appId, _provider, config) => {
        if (config?.signal) switchSignals.push(config.signal)
        return fresh.promise
      })
    const staleTask = picker.inspectGame(gameOf(400, 'Portal'))
    const freshTask = picker.inspectGame(gameOf(401, 'Portal 2'))
    expect(switchSignals[0]?.aborted).toBe(true)
    expect(switchSignals[1]?.aborted).toBe(false)
    expect(picker.activeStorePage.value?.app_id).toBe(401)
    stale.reject(new DOMException('aborted', 'AbortError'))
    fresh.resolve(pageOf({}, { bundles: 'ready', dlcs: 'ready' }, { app_id: 401, name: 'Portal 2' }))
    await Promise.all([staleTask, freshTask])
    await flush()
    expect(picker.storePageStatus.value).toBe('ready')
    expect(picker.activeStorePage.value?.app_id).toBe(401)
    expect(picker.storePageError.value).toBe('')
  })
})
