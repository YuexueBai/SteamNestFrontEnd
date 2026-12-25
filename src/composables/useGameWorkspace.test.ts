import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as featuresApi from '@/api/features'
import * as gamesApi from '@/api/games'
import * as ordersApi from '@/api/orders'
import * as steamApi from '@/api/steam'
import { useAwardAssetsStore } from '@/stores/awardAssets'
import { useAuthStore } from '@/stores/auth'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { AwardProviderView } from '@/types/awards'
import type { GameGiftQuote, GamePurchaseOption, GameStorePageOptions } from '@/types/games'
import type { GiftEligibility, GiftProvider } from '@/types/gifts'
import type { GameOrder } from '@/types/orders'

vi.mock('vue', async () => {
  const actual = await vi.importActual<typeof import('vue')>('vue')
  return { ...actual, onMounted: () => {}, onBeforeUnmount: () => {} }
})
const gate = vi.hoisted(() => ({
  promptBind: vi.fn(async (): Promise<{ steam_id: string; bound_at: string } | null> => null),
  openLogin: vi.fn(async () => false),
  handleUnauthorized: vi.fn(),
}))
vi.mock('@/composables/useIdentityGate', () => ({ useIdentityGate: () => gate }))

import { useGameWorkspace } from '@/composables/useGameWorkspace'

const FUTURE = '2099-01-01T00:00:00.000Z'
const BOUND_ID = '76561198000000001'
const PROVIDER_ID = '76561198000000101'
const ELIGIBILITY: GiftEligibility = {
  eligible: false, reason: 'eligible', service_steam_id: null, friend_since: null,
  friendship_days: null, required_friend_days: 0, source: 'unknown', eligible_at: null, checked_at: '',
}
const sessionOf = (token: string) => ({ accessToken: token, username: token, expiresAt: FUTURE })
const gameOrder = (id: number): GameOrder => ({ id, status: 'pending_payment' } as unknown as GameOrder)
const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve()
  await nextTick()
  for (let i = 0; i < 6; i += 1) await Promise.resolve()
}
const providerOf = (steamId: string, nickname: string, overrides: Partial<GiftProvider> = {}): GiftProvider => ({
  steam_id: steamId, nickname, avatar_url: null, eligible: false, reason: 'unchecked',
  friendship_days: null, required_friend_days: 0, error: null, ...overrides,
})
const fallbackProviderOf = (steamId: string): AwardProviderView => ({
  steam_id: steamId, nickname: `Fallback ${steamId}`, avatar_url: null, points: null,
  available_points: null, selectable: true, reason: 'ok', reserved_points: null, personalized: true,
  ordered_reactionids: null, giftable_reactionids: null, gifted_reactionids: null,
})
const optionOf = (): GamePurchaseOption => ({
  option_key: 'package:515', item_type: 'package', option_kind: 'game_edition', package_id: 515,
  bundle_id: null, target_app_id: 400, parent_app_id: 400, name: 'Portal', image_url: null,
  price: { currency: 'CNY', initial_cents: 3500, final_cents: 3500, discount_percent: 0, initial_formatted: null, final_formatted: '¥35.00' },
  is_giftable: true, requires_base_game: false, requires_recipient_quote: false,
  purchasable: true, purchase_block_reason: null,
})
const pageOf = (option = optionOf()): GameStorePageOptions => ({
  app_id: 400, name: 'Portal', header_image: null, short_description: null, store_url: null,
  is_multi_option: false, default_option_key: option.option_key, preselected_option_key: null,
  groups: { editions: [option], bundles: [], dlcs: [] },
})
const quoteOf = (): GameGiftQuote => ({
  giftable: true, block_reason: null, block_message: null, required_app_id: null, quote_id: 'q-1',
  expires_at: FUTURE, price: { currency: 'CNY', initial_cents: 3500, final_cents: 3500, discount_percent: 0, initial_formatted: null, final_formatted: '¥35.00' },
  base_cents: 3500, discount_cents: 0, list_price_cents: 3500, deducted_cents: null,
  included_packages: [], purchasable: true, purchase_block_reason: null,
})
interface PendingProvidersCall {
  token: string | null
  resolve: (value: GiftProvider[]) => void
  reject: (reason: unknown) => void
}
function deferredProviders(): PendingProvidersCall[] {
  const calls: PendingProvidersCall[] = []
  vi.mocked(gamesApi.fetchGiftProviders).mockImplementation((token?: string | null) =>
    new Promise<GiftProvider[]>((resolve, reject) => {
      calls.push({ token: token ?? null, resolve, reject })
    }))
  return calls
}
function prepareAuthenticated(token = 'tok-a', epoch = 1): void {
  const auth = useAuthStore()
  auth.session = sessionOf(token)
  auth.sessionStatus = 'authenticated'
  auth.restored = true
  auth.sessionEpoch = epoch
  useSteamBindingStore().setBound({ steam_id: BOUND_ID, bound_at: '2026-01-01T00:00:00Z' })
}

describe('useGameWorkspace', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    gate.handleUnauthorized.mockClear()
    vi.spyOn(featuresApi, 'fetchFeatures').mockResolvedValue({ features: { game_shop: true, community_rewards: true } })
    vi.spyOn(gamesApi, 'fetchGamePricing').mockResolvedValue({ rate_bps: 0, rate: 1, label: '' })
    vi.spyOn(gamesApi, 'fetchFeaturedGames').mockResolvedValue({ games: [], total: 0, source: 'steam' })
    vi.spyOn(gamesApi, 'searchGames').mockRejectedValue(new Error('unexpected searchGames'))
    vi.spyOn(gamesApi, 'fetchGameOptions').mockRejectedValue(new Error('unexpected fetchGameOptions'))
    vi.spyOn(gamesApi, 'resolveStoreInput').mockRejectedValue(new Error('unexpected resolveStoreInput'))
    vi.spyOn(gamesApi, 'quoteGameOption').mockRejectedValue(new Error('unexpected quoteGameOption'))
    vi.spyOn(gamesApi, 'fetchGiftProviders').mockResolvedValue([])
    vi.spyOn(gamesApi, 'fetchGiftEligibility').mockResolvedValue(ELIGIBILITY)
    vi.spyOn(ordersApi, 'fetchGameOrders').mockResolvedValue([])
    vi.spyOn(ordersApi, 'createGameOrder').mockRejectedValue(new Error('unexpected createGameOrder'))
    vi.spyOn(steamApi, 'fetchSteamBinding').mockResolvedValue({ bound: false, steam_account: null })
    vi.spyOn(steamApi, 'fetchSteamOwnedGames').mockResolvedValue({ steam_id: BOUND_ID, public: true, app_ids: [], checked_at: '' })
    vi.spyOn(steamApi, 'fetchServiceFriendRequest').mockResolvedValue(null)
  })

  afterEach(() => vi.restoreAllMocks())

  it('uses only public endpoints while validating and loads protected state after authentication', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'validating'
    auth.restored = false
    const workspace = useGameWorkspace({ isActive: () => true, fallbackProviders: () => [] })
    await workspace.ensureLoaded()
    await flush()

    expect(gamesApi.fetchGiftProviders).toHaveBeenCalledWith(null)
    expect(gamesApi.fetchGiftEligibility).not.toHaveBeenCalled()
    expect(steamApi.fetchSteamBinding).not.toHaveBeenCalled()
    expect(steamApi.fetchSteamOwnedGames).not.toHaveBeenCalled()
    expect(steamApi.fetchServiceFriendRequest).not.toHaveBeenCalled()
    expect(ordersApi.fetchGameOrders).not.toHaveBeenCalled()
    expect(workspace.accessState.value).toBe('loading')

    useSteamBindingStore().setBound({ steam_id: BOUND_ID, bound_at: '2026-01-01T00:00:00Z' })
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    await flush()
    expect(gamesApi.fetchGiftEligibility).toHaveBeenCalledWith('tok-a', false, null)
    expect(ordersApi.fetchGameOrders).toHaveBeenCalledWith('tok-a')
    expect(steamApi.fetchServiceFriendRequest).toHaveBeenCalledWith('tok-a')
    expect(steamApi.fetchSteamBinding).not.toHaveBeenCalled()
  })

  it('clears account state before reloading a switched validating session', async () => {
    prepareAuthenticated('tok-a')
    vi.mocked(ordersApi.fetchGameOrders).mockImplementation(async (token: string) =>
      token === 'tok-a' ? [gameOrder(1)] : [gameOrder(2)])
    const workspace = useGameWorkspace({ isActive: () => true, fallbackProviders: () => [] })
    await flush()
    expect(workspace.gameOrders.value.map((order) => order.id)).toEqual([1])

    const auth = useAuthStore()
    auth.session = sessionOf('tok-b')
    auth.sessionStatus = 'validating'
    auth.sessionEpoch = 2
    useSteamBindingStore().clear()
    await flush()
    expect(workspace.isAuthenticated.value).toBe(false)
    expect(workspace.accessState.value).toBe('loading')
    expect(workspace.gameOrders.value).toEqual([])
    expect(gamesApi.fetchGiftProviders).toHaveBeenLastCalledWith(null)

    vi.mocked(gamesApi.fetchGiftEligibility).mockClear()
    vi.mocked(ordersApi.fetchGameOrders).mockClear()
    vi.mocked(steamApi.fetchServiceFriendRequest).mockClear()
    useSteamBindingStore().setBound({ steam_id: '76561198000000002', bound_at: '2026-01-01T00:00:00Z' })
    auth.sessionStatus = 'authenticated'
    await flush()
    expect(ordersApi.fetchGameOrders).toHaveBeenCalledWith('tok-b')
    expect(ordersApi.fetchGameOrders).not.toHaveBeenCalledWith('tok-a')
    expect(workspace.gameOrders.value.map((order) => order.id)).toEqual([2])
    expect(gamesApi.fetchGiftEligibility).toHaveBeenCalledWith('tok-b', false, null)
    expect(steamApi.fetchServiceFriendRequest).toHaveBeenCalledWith('tok-b')
  })

  it('clears account state when an authenticated token changes directly', async () => {
    prepareAuthenticated('tok-a')
    vi.mocked(ordersApi.fetchGameOrders).mockImplementation(async (token: string) =>
      token === 'tok-a' ? [gameOrder(1)] : [gameOrder(2)])
    const workspace = useGameWorkspace({ isActive: () => true, fallbackProviders: () => [] })
    await flush()
    expect(workspace.gameOrders.value.map((order) => order.id)).toEqual([1])

    const auth = useAuthStore()
    auth.session = sessionOf('tok-b')
    auth.sessionEpoch = 2
    await flush()
    expect(ordersApi.fetchGameOrders).toHaveBeenLastCalledWith('tok-b')
    expect(workspace.gameOrders.value.map((order) => order.id)).toEqual([2])
  })

  it('ignores an in-flight anonymous provider list after authentication and projects the new list', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'validating'
    auth.restored = false
    const calls = deferredProviders()
    const workspace = useGameWorkspace({ isActive: () => true, fallbackProviders: () => [] })
    await workspace.ensureLoaded()
    await flush()
    expect(calls.map((call) => call.token)).toEqual([null])

    useSteamBindingStore().setBound({ steam_id: BOUND_ID, bound_at: '2026-01-01T00:00:00Z' })
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    await flush()
    expect(calls.map((call) => call.token)).toEqual([null, 'tok-a'])

    calls[0]?.resolve([providerOf(PROVIDER_ID, 'Svc1')])
    await flush()
    expect(workspace.gameSettle.value.rowContents).toEqual({})

    calls[1]?.resolve([
      providerOf(PROVIDER_ID, 'Svc1', { reason: 'not_friend' }),
      providerOf('76561198000000102', 'Svc2', { reason: 'not_friend' }),
    ])
    await flush()
    const contents = workspace.gameSettle.value.rowContents
    expect(contents[PROVIDER_ID]?.friendAction?.label).toBe('添加好友')
    expect(contents[PROVIDER_ID]?.dotState).toBe('unavailable')
  })

  it('fails closed instead of showing friendship or login prompts when authenticated providers fail', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'validating'
    auth.restored = false
    const calls = deferredProviders()
    const workspace = useGameWorkspace({
      isActive: () => true,
      fallbackProviders: () => [fallbackProviderOf(PROVIDER_ID)],
    })
    await workspace.ensureLoaded()
    await flush()
    calls[0]?.resolve([providerOf(PROVIDER_ID, 'Svc1')])
    await flush()
    expect(workspace.gameSettle.value.rowContents[PROVIDER_ID]?.friendAction).toBeNull()

    useSteamBindingStore().setBound({ steam_id: BOUND_ID, bound_at: '2026-01-01T00:00:00Z' })
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    await flush()
    calls[1]?.reject(new Error('network down'))
    await flush()
    const content = workspace.gameSettle.value.rowContents[PROVIDER_ID]
    expect(content).toMatchObject({ dotState: 'unknown', friendAction: null })
    expect(content?.tooltip).toContain('读取好友状态失败')
    expect(content?.tooltip).not.toContain('绑定 Steam 后查看好友状态')
  })

  it('falls back from provider nickname to avatar manifest and finally the SteamID', async () => {
    prepareAuthenticated()
    const assets = useAwardAssetsStore()
    assets.providers = { [PROVIDER_ID]: { name: '清单中的服务账号', path: '' } }
    vi.mocked(gamesApi.fetchGiftProviders).mockResolvedValue([
      providerOf(PROVIDER_ID, '', { reason: 'not_friend' }),
    ])
    const workspace = useGameWorkspace({ isActive: () => true, fallbackProviders: () => [] })
    await workspace.ensureLoaded()
    await flush()
    expect(workspace.gameSettle.value.rowContents[PROVIDER_ID]?.displayName).toBe('清单中的服务账号')
    assets.providers = {}
    expect(workspace.gameSettle.value.rowContents[PROVIDER_ID]?.displayName).toBe(PROVIDER_ID)
  })

  it('orders a public-library item with the snapshot only and never runs a live quote', async () => {
    prepareAuthenticated()
    gate.promptBind.mockResolvedValueOnce({ steam_id: BOUND_ID, bound_at: '2026-01-01T00:00:00Z' })
    vi.mocked(steamApi.fetchSteamOwnedGames).mockResolvedValue({
      steam_id: BOUND_ID, public: true, app_ids: [730], checked_at: '', snapshot_id: 'snap-public',
    })
    const provider = providerOf(PROVIDER_ID, 'Svc1', { eligible: true, reason: 'eligible' })
    vi.mocked(gamesApi.fetchGiftProviders).mockResolvedValue([provider])
    vi.mocked(gamesApi.fetchGiftEligibility).mockResolvedValue({
      ...ELIGIBILITY, eligible: true, reason: 'eligible', service_steam_id: provider.steam_id,
    })
    vi.mocked(gamesApi.fetchGameOptions).mockResolvedValue(pageOf())
    const quoteSpy = vi.spyOn(gamesApi, 'quoteGameOption').mockRejectedValue(new Error('unexpected quoteGameOption'))
    vi.mocked(ordersApi.createGameOrder).mockResolvedValue(gameOrder(7))
    const workspace = useGameWorkspace({ isActive: () => true, fallbackProviders: () => [] })
    await workspace.ensureLoaded()
    await flush()
    await workspace.handleSelectGame({ app_id: 400, name: 'Portal', image_url: null, price: null, category: null })
    await flush()

    await workspace.startGamePurchase()
    expect(workspace.isPurchaseDialogOpen.value).toBe(true)
    expect(workspace.dialogRequiresQuote.value).toBe(false)
    await workspace.submitPurchase(null)
    expect(quoteSpy).not.toHaveBeenCalled()
    expect(ordersApi.createGameOrder).toHaveBeenCalledTimes(1)
    expect(vi.mocked(ordersApi.createGameOrder).mock.calls[0]?.[1]).toMatchObject({
      packageId: 515, targetAppId: 400, quoteId: null, ownedSnapshotId: 'snap-public',
    })
  })

  it('sends the current snapshot through both private-library quote and order creation', async () => {
    prepareAuthenticated()
    gate.promptBind.mockResolvedValueOnce({ steam_id: BOUND_ID, bound_at: '2026-01-01T00:00:00Z' })
    vi.mocked(steamApi.fetchSteamOwnedGames).mockResolvedValue({
      steam_id: BOUND_ID, public: false, app_ids: [], checked_at: '', snapshot_id: 'snap-private',
    })
    const provider = providerOf(PROVIDER_ID, 'Svc1', { eligible: true, reason: 'eligible' })
    vi.mocked(gamesApi.fetchGiftProviders).mockResolvedValue([provider])
    vi.mocked(gamesApi.fetchGiftEligibility).mockResolvedValue({
      ...ELIGIBILITY, eligible: true, reason: 'eligible', service_steam_id: provider.steam_id,
    })
    vi.mocked(gamesApi.fetchGameOptions).mockResolvedValue(pageOf())
    const quote = quoteOf()
    const quoteSpy = vi.spyOn(gamesApi, 'quoteGameOption').mockResolvedValue(quote)
    vi.mocked(ordersApi.createGameOrder).mockResolvedValue(gameOrder(8))
    const workspace = useGameWorkspace({ isActive: () => true, fallbackProviders: () => [] })
    await workspace.ensureLoaded()
    await flush()
    await workspace.handleSelectGame({ app_id: 400, name: 'Portal', image_url: null, price: null, category: null })
    await flush()

    await workspace.startGamePurchase()
    await flush()
    expect(workspace.isPurchaseDialogOpen.value).toBe(true)
    expect(workspace.dialogRequiresQuote.value).toBe(true)
    expect(quoteSpy).toHaveBeenCalledWith('tok-a', expect.objectContaining({
      packageId: 515, ownedSnapshotId: 'snap-private',
    }))
    await workspace.submitPurchase(quote)
    expect(vi.mocked(ordersApi.createGameOrder).mock.calls[0]?.[1]).toMatchObject({
      packageId: 515, quoteId: 'q-1', ownedSnapshotId: 'snap-private',
    })
  })

  it('enters the options shell immediately, selects the default, and invalidates its page cache on clear', async () => {
    let resolveOptions: (page: GameStorePageOptions) => void = () => {}
    const pending = new Promise<GameStorePageOptions>((resolve) => {
      resolveOptions = resolve
    })
    vi.mocked(gamesApi.fetchGameOptions).mockImplementation(() => pending)
    const workspace = useGameWorkspace({ isActive: () => true, fallbackProviders: () => [] })
    await flush()
    const game = { app_id: 400, name: 'Portal', image_url: null, price: null, category: null }
    const task = workspace.handleSelectGame(game)
    expect(workspace.selectedGame.value?.app_id).toBe(400)
    expect(workspace.isInOptionsView.value).toBe(true)
    expect(workspace.storePageStatus.value).toBe('loading')
    expect(workspace.activeStorePage.value?.name).toBe('Portal')
    expect(workspace.activeStorePage.value?.groups.editions).toEqual([])
    expect(workspace.gameStatusHint.value).toBe('正在读取游戏版本…')

    resolveOptions(pageOf())
    await task
    await flush()
    expect(workspace.storePageStatus.value).toBe('ready')
    expect(workspace.selectedGameOption.value?.option_key).toBe('package:515')
    workspace.handleExitOptions()
    await workspace.handleSelectGame(game)
    await flush()
    expect(gamesApi.fetchGameOptions).toHaveBeenCalledTimes(1)

    workspace.clearAuthenticatedState()
    workspace.handleExitOptions()
    await workspace.handleSelectGame(game)
    await flush()
    expect(gamesApi.fetchGameOptions).toHaveBeenCalledTimes(2)
  })
})
