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

const future = '2099-01-01T00:00:00.000Z'
const sessionOf = (token: string) => ({ accessToken: token, username: token, expiresAt: future })
const gameOrder = (id: number): GameOrder => ({ id, status: 'pending_payment' } as unknown as GameOrder)
const ELIGIBILITY: GiftEligibility = {
  eligible: false, reason: 'eligible', service_steam_id: null, friend_since: null,
  friendship_days: null, required_friend_days: 0, source: 'unknown', eligible_at: null, checked_at: '',
}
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
  steam_id: steamId, nickname: `Fallback ${steamId}`, avatar_url: null, points: null, available_points: null,
  selectable: true, reason: 'ok', reserved_points: null, personalized: true,
  ordered_reactionids: null, giftable_reactionids: null, gifted_reactionids: null,
})
const purchaseOption = (): GamePurchaseOption => ({
  option_key: 'package:515', item_type: 'package', option_kind: 'game_edition',
  package_id: 515, bundle_id: null, target_app_id: 400, parent_app_id: 400,
  name: 'Portal', image_url: null,
  price: { currency: 'CNY', initial_cents: 3500, final_cents: 3500, discount_percent: 0, initial_formatted: null, final_formatted: '¥35.00' },
  is_giftable: true, requires_base_game: false, requires_recipient_quote: false,
  purchasable: true, purchase_block_reason: null,
})
const storePage = (option: GamePurchaseOption): GameStorePageOptions => ({
  app_id: 400, name: 'Portal', header_image: null, short_description: null, store_url: null,
  is_multi_option: false, default_option_key: option.option_key, preselected_option_key: null,
  groups: { editions: [option], bundles: [], dlcs: [] },
})
const giftQuote = (): GameGiftQuote => ({
  giftable: true, block_reason: null, block_message: null, required_app_id: null,
  quote_id: 'q-1', expires_at: future,
  price: { currency: 'CNY', initial_cents: 3500, final_cents: 3500, discount_percent: 0, initial_formatted: null, final_formatted: '¥35.00' },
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
  vi.mocked(gamesApi.fetchGiftProviders).mockImplementation((token?: string | null) => new Promise<GiftProvider[]>((resolve, reject) => {
    calls.push({ token: token ?? null, resolve, reject })
  }))
  return calls
}

describe('useGameWorkspace session gating', () => {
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
    vi.spyOn(ordersApi, 'cancelGameOrder').mockRejectedValue(new Error('unexpected cancelGameOrder'))
    vi.spyOn(ordersApi, 'giftGameOrder').mockRejectedValue(new Error('unexpected giftGameOrder'))
    vi.spyOn(steamApi, 'fetchSteamBinding').mockResolvedValue({ bound: false, steam_account: null })
    vi.spyOn(steamApi, 'fetchSteamOwnedGames').mockResolvedValue({ steam_id: 'steam-a', public: true, app_ids: [], checked_at: '' })
    vi.spyOn(steamApi, 'fetchServiceFriendRequest').mockResolvedValue(null)
  })
  afterEach(() => vi.restoreAllMocks())

  it('会话 validating 期间只走匿名服务账号列表，不触发任何受保护接口', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'validating'
    auth.restored = false
    const workspace = useGameWorkspace({ isActive: () => true, fallbackProviders: () => [] })
    await workspace.ensureLoaded()
    await flush()
    expect(gamesApi.fetchGiftProviders).toHaveBeenCalledWith(null)
    expect(gamesApi.fetchGiftEligibility).not.toHaveBeenCalled()
    expect(gamesApi.fetchFeaturedGames).toHaveBeenCalledWith(null, null)
    expect(gamesApi.fetchGamePricing).toHaveBeenCalledTimes(1)
    expect(steamApi.fetchSteamBinding).not.toHaveBeenCalled()
    expect(steamApi.fetchServiceFriendRequest).not.toHaveBeenCalled()
    expect(steamApi.fetchSteamOwnedGames).not.toHaveBeenCalled()
    expect(ordersApi.fetchGameOrders).not.toHaveBeenCalled()
    expect(workspace.accessState.value).toBe('loading')

    useSteamBindingStore().setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    await flush()
    expect(gamesApi.fetchGiftEligibility).toHaveBeenCalledWith('tok-a', false, null)
    expect(ordersApi.fetchGameOrders).toHaveBeenCalledWith('tok-a')
    expect(steamApi.fetchServiceFriendRequest).toHaveBeenCalledWith('tok-a')
    expect(steamApi.fetchSteamBinding).not.toHaveBeenCalled()
  })

  it('User A -> User B 切换先清空旧账号订单与资格状态，再用 B 的 token 重载', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    auth.sessionEpoch = 1
    const binding = useSteamBindingStore()
    binding.setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    vi.spyOn(ordersApi, 'fetchGameOrders').mockImplementation(async (token: string) =>
      token === 'tok-a' ? [gameOrder(1)] : [gameOrder(2)])
    const workspace = useGameWorkspace({ isActive: () => true, fallbackProviders: () => [] })
    await flush()
    expect(workspace.gameOrders.value.map((order) => order.id)).toEqual([1])
    expect(gamesApi.fetchGiftEligibility).toHaveBeenLastCalledWith('tok-a', false, null)

    auth.session = sessionOf('tok-b')
    auth.sessionStatus = 'validating'
    auth.sessionEpoch = 2
    binding.clear()
    await flush()
    expect(workspace.isAuthenticated.value).toBe(false)
    expect(workspace.accessState.value).toBe('loading')
    expect(workspace.gameOrders.value).toEqual([])
    expect(gamesApi.fetchGiftProviders).toHaveBeenLastCalledWith(null)

    vi.mocked(gamesApi.fetchGiftEligibility).mockClear()
    vi.mocked(ordersApi.fetchGameOrders).mockClear()
    vi.mocked(steamApi.fetchServiceFriendRequest).mockClear()
    binding.setBound({ steam_id: '76561198000000002', bound_at: '2026-01-01T00:00:00Z' })
    auth.sessionStatus = 'authenticated'
    await flush()
    expect(ordersApi.fetchGameOrders).toHaveBeenCalledWith('tok-b')
    expect(ordersApi.fetchGameOrders).not.toHaveBeenCalledWith('tok-a')
    expect(workspace.gameOrders.value.map((order) => order.id)).toEqual([2])
    expect(gamesApi.fetchGiftEligibility).toHaveBeenCalledWith('tok-b', false, null)
    expect(steamApi.fetchServiceFriendRequest).toHaveBeenCalledWith('tok-b')
  })

  it('直接保持 authenticated 的 A -> B token 变更也会重置并重载', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    auth.sessionEpoch = 1
    useSteamBindingStore().setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    vi.spyOn(ordersApi, 'fetchGameOrders').mockImplementation(async (token: string) =>
      token === 'tok-a' ? [gameOrder(1)] : [gameOrder(2)])
    const workspace = useGameWorkspace({ isActive: () => true, fallbackProviders: () => [] })
    await flush()
    expect(workspace.gameOrders.value.map((order) => order.id)).toEqual([1])

    auth.session = sessionOf('tok-b')
    auth.sessionEpoch = 2
    await flush()
    expect(ordersApi.fetchGameOrders).toHaveBeenLastCalledWith('tok-b')
    expect(workspace.gameOrders.value.map((order) => order.id)).toEqual([2])
  })

  it('匿名列表在途时完成登录与绑定会按鉴权上下文重新拉取，未核验账号绝不显示已是好友', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'validating'
    auth.restored = false
    const calls = deferredProviders()
    const workspace = useGameWorkspace({ isActive: () => true, fallbackProviders: () => [] })
    await workspace.ensureLoaded()
    await flush()
    expect(calls.map((call) => call.token)).toEqual([null])
    const anonymous = calls[0]
    expect(anonymous).toBeDefined()
    if (!anonymous) return

    useSteamBindingStore().setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    await flush()
    expect(calls.map((call) => call.token)).toEqual([null, 'tok-a'])
    const authed = calls[1]
    expect(authed).toBeDefined()
    if (!authed) return
    expect(workspace.gameSettle.value.rowContents).toEqual({})

    anonymous.resolve([
      providerOf('76561198000000101', 'Svc1'),
      providerOf('76561198000000102', 'Svc2'),
    ])
    await flush()
    expect(workspace.gameSettle.value.rowContents).toEqual({})
    for (const content of Object.values(workspace.gameSettle.value.rowContents)) {
      expect(content.friendAction?.label).not.toBe('已是好友')
    }
    expect(workspace.gameSettle.value.providers).toEqual([])

    authed.resolve([
      providerOf('76561198000000101', 'Svc1', { reason: 'not_friend' }),
      providerOf('76561198000000102', 'Svc2', { reason: 'not_friend' }),
    ])
    await flush()
    const contents = workspace.gameSettle.value.rowContents
    expect(contents['76561198000000101']?.friendAction?.label).toBe('添加好友')
    expect(contents['76561198000000102']?.friendAction?.label).toBe('添加好友')
    expect(Object.values(contents).every((content) => content.friendAction?.label === '添加好友')).toBe(true)
    expect(contents['76561198000000101']?.dotState).toBe('unavailable')
    expect(contents['76561198000000102']?.dotState).toBe('unavailable')
  })

  it('服务账号缺昵称时回退头像清单中的 providerName，再回退 SteamID', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    auth.sessionEpoch = 1
    useSteamBindingStore().setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    const steamId = '76561198000000101'
    const assets = useAwardAssetsStore()
    assets.providers = { [steamId]: { name: '清单中的服务账号', path: '' } }
    vi.mocked(gamesApi.fetchGiftProviders).mockResolvedValue([providerOf(steamId, '', { reason: 'not_friend' })])
    const workspace = useGameWorkspace({ isActive: () => true, fallbackProviders: () => [] })
    await workspace.ensureLoaded()
    await flush()
    const content = workspace.gameSettle.value.rowContents[steamId]
    expect(content?.displayName).toBe('清单中的服务账号')
    expect(content?.tooltip).toContain('清单中的服务账号：')
    expect(content?.ariaLabel.startsWith('清单中的服务账号，')).toBe(true)

    assets.providers = {}
    expect(workspace.gameSettle.value.rowContents[steamId]?.displayName).toBe(steamId)
  })

  it('公开库点击订购到确认订购只携带库存快照下单，不触发实时试算', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    auth.sessionEpoch = 1
    useSteamBindingStore().setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    gate.promptBind.mockResolvedValueOnce({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    vi.mocked(steamApi.fetchSteamOwnedGames).mockResolvedValue({
      steam_id: '76561198000000001', public: true, app_ids: [730], checked_at: '', snapshot_id: 'snap-public',
    })
    const provider = providerOf('76561198000000101', 'Svc1', { eligible: true, reason: 'eligible' })
    vi.mocked(gamesApi.fetchGiftProviders).mockResolvedValue([provider])
    vi.mocked(gamesApi.fetchGiftEligibility).mockResolvedValue({
      ...ELIGIBILITY, eligible: true, reason: 'eligible', service_steam_id: provider.steam_id,
    })
    vi.mocked(gamesApi.fetchGameOptions).mockResolvedValue(storePage(purchaseOption()))
    const quoteSpy = vi.spyOn(gamesApi, 'quoteGameOption').mockRejectedValue(new Error('unexpected quoteGameOption'))
    const createSpy = vi.mocked(ordersApi.createGameOrder).mockResolvedValue(gameOrder(7))
    const workspace = useGameWorkspace({ isActive: () => true, fallbackProviders: () => [] })
    await workspace.ensureLoaded()
    await flush()
    await workspace.handleSelectGame({ app_id: 400, name: 'Portal', image_url: null, price: null, category: null })
    await flush()
    expect(workspace.selectedGameOption.value?.option_key).toBe('package:515')
    await workspace.startGamePurchase()
    expect(workspace.isPurchaseDialogOpen.value).toBe(true)
    expect(workspace.dialogRequiresQuote.value).toBe(false)
    await workspace.submitPurchase(null)
    expect(createSpy).toHaveBeenCalledTimes(1)
    expect(createSpy.mock.calls[0]?.[1]).toMatchObject({
      packageId: 515, targetAppId: 400, quoteId: null, ownedSnapshotId: 'snap-public',
    })
    expect(quoteSpy).not.toHaveBeenCalled()
  })

  it('私密库实时试算与下单请求都携带当前库存快照 ID', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    auth.sessionEpoch = 1
    useSteamBindingStore().setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    gate.promptBind.mockResolvedValueOnce({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    vi.mocked(steamApi.fetchSteamOwnedGames).mockResolvedValue({
      steam_id: '76561198000000001', public: false, app_ids: [], checked_at: '', snapshot_id: 'snap-private',
    })
    const provider = providerOf('76561198000000101', 'Svc1', { eligible: true, reason: 'eligible' })
    vi.mocked(gamesApi.fetchGiftProviders).mockResolvedValue([provider])
    vi.mocked(gamesApi.fetchGiftEligibility).mockResolvedValue({
      ...ELIGIBILITY, eligible: true, reason: 'eligible', service_steam_id: provider.steam_id,
    })
    vi.mocked(gamesApi.fetchGameOptions).mockResolvedValue(storePage(purchaseOption()))
    const quote = giftQuote()
    const quoteSpy = vi.spyOn(gamesApi, 'quoteGameOption').mockResolvedValue(quote)
    const createSpy = vi.mocked(ordersApi.createGameOrder).mockResolvedValue(gameOrder(8))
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
    expect(createSpy).toHaveBeenCalledTimes(1)
    expect(createSpy.mock.calls[0]?.[1]).toMatchObject({
      packageId: 515, quoteId: 'q-1', ownedSnapshotId: 'snap-private',
    })
  })

  it('已鉴权服务账号列表失败时不显示已是好友，也不出现不可用红点与登录提示', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'validating'
    auth.restored = false
    const calls = deferredProviders()
    const workspace = useGameWorkspace({
      isActive: () => true,
      fallbackProviders: () => [fallbackProviderOf('76561198000000101')],
    })
    await workspace.ensureLoaded()
    await flush()
    expect(calls.map((call) => call.token)).toEqual([null])
    const anonymous = calls[0]
    expect(anonymous).toBeDefined()
    if (!anonymous) return
    anonymous.resolve([
      providerOf('76561198000000101', 'Svc1'),
      providerOf('76561198000000102', 'Svc2'),
    ])
    await flush()
    expect(Object.values(workspace.gameSettle.value.rowContents).every((content) => content.friendAction === null)).toBe(true)
    expect(workspace.gameSettle.value.rowContents['76561198000000101']?.tooltip).toContain('正在读取…')

    useSteamBindingStore().setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    await flush()
    expect(calls.map((call) => call.token)).toEqual([null, 'tok-a'])
    const authed = calls[1]
    expect(authed).toBeDefined()
    if (!authed) return
    authed.reject(new Error('network down'))
    await flush()

    const contents = workspace.gameSettle.value.rowContents
    expect(Object.values(contents).every((content) => content.friendAction === null)).toBe(true)
    expect(contents['76561198000000101']?.dotState).toBe('unknown')
    expect(contents['76561198000000101']?.tooltip).toContain('读取好友状态失败')
    expect(contents['76561198000000101']?.tooltip).not.toContain('绑定 Steam 后查看好友状态')
    for (const content of Object.values(contents)) {
      expect(content.friendAction?.label).not.toBe('已是好友')
    }
  })

  it('点击游戏卡片立即进入详情视图并显示读取提示，Stage 1 返回后选中默认项', async () => {
    let resolveOptions: (page: GameStorePageOptions) => void = () => {}
    const pending = new Promise<GameStorePageOptions>((resolve) => { resolveOptions = resolve })
    vi.mocked(gamesApi.fetchGameOptions).mockImplementation(() => pending)
    const workspace = useGameWorkspace({ isActive: () => true, fallbackProviders: () => [] })
    await flush()
    const task = workspace.handleSelectGame({ app_id: 400, name: 'Portal', image_url: null, price: null, category: null })
    expect(workspace.selectedGame.value?.app_id).toBe(400)
    expect(workspace.isInOptionsView.value).toBe(true)
    expect(workspace.storePageStatus.value).toBe('loading')
    expect(workspace.activeStorePage.value?.name).toBe('Portal')
    expect(workspace.activeStorePage.value?.groups.editions).toEqual([])
    expect(workspace.gameStatusHint.value).toBe('正在读取游戏版本…')
    resolveOptions(storePage(purchaseOption()))
    await task
    await flush()
    expect(workspace.storePageStatus.value).toBe('ready')
    expect(workspace.selectedGameOption.value?.option_key).toBe('package:515')
  })

  it('clearAuthenticatedState 清空客户端商店页缓存并重新请求', async () => {
    vi.mocked(gamesApi.fetchGameOptions).mockResolvedValue(storePage(purchaseOption()))
    const workspace = useGameWorkspace({ isActive: () => true, fallbackProviders: () => [] })
    const game = { app_id: 400, name: 'Portal', image_url: null, price: null, category: null }
    await workspace.handleSelectGame(game)
    await flush()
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
