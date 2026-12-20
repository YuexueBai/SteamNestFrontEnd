import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as awardsApi from '@/api/awards'
import * as featuresApi from '@/api/features'
import * as gamesApi from '@/api/games'
import * as ordersApi from '@/api/orders'
import * as steamApi from '@/api/steam'
import { useAuthStore } from '@/stores/auth'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { AwardOffer, AwardOrder, AwardShowcase } from '@/types/awards'
import type { GiftEligibility } from '@/types/gifts'

const mountedHooks = vi.hoisted(() => ({ callbacks: [] as Array<() => void> }))
vi.mock('vue', async () => {
  const actual = await vi.importActual<typeof import('vue')>('vue')
  return {
    ...actual,
    onMounted: (hook: () => void) => { mountedHooks.callbacks.push(hook) },
    onBeforeUnmount: () => {},
  }
})
const gate = vi.hoisted(() => ({
  promptBind: vi.fn(async () => null),
  openLogin: vi.fn(async () => false),
  handleUnauthorized: vi.fn(),
}))
vi.mock('@/composables/useIdentityGate', () => ({ useIdentityGate: () => gate }))

import { useCommunityAwardsPageLogic } from './CommunityAwardsPage'

function makeOffer(label: string): AwardOffer {
  return {
    product_key: label, target: null,
    awards: [], award_catalog: [], total_points: 0, pricing: null, currency: 'CNY',
    price_cents_per_1000_points: 100, list_price_cents: 0, price_cents: 0,
    price_formatted: '', list_price_formatted: '', providers: [],
  } as unknown as AwardOffer
}
const PROVIDER_A = '76561198000000001'
const PROVIDER_B = '76561198000000002'
function makeProviderOffer(): AwardOffer {
  const award = { reactionid: '1', title: 'A1', points_cost: 100 }
  const provider = (steamId: string, overrides: Record<string, unknown> = {}) => ({
    steam_id: steamId, nickname: steamId, avatar_url: null, points: 5000, available_points: 5000,
    selectable: true, reason: 'ok', reserved_points: 0, ordered_reactionids: [], giftable_reactionids: ['1'], gifted_reactionids: [],
    ...overrides,
  })
  return {
    product_key: 'providers',
    target: { steam_id: '76561198000000099', personaname: 'Buyer', avatar_url: null, profile_public: true },
    awards: [award], award_catalog: [award], total_points: 100,
    pricing: { product_key: 'awards', currency: 'CNY', price_cents_per_1000_points: 100, updated_at: '' },
    currency: 'CNY', price_cents_per_1000_points: 100, list_price_cents: 10, price_cents: 10,
    price_formatted: '¥0.10', list_price_formatted: '¥0.10',
    providers: [provider(PROVIDER_A), provider(PROVIDER_B)],
  } as unknown as AwardOffer
}
const SHOWCASE = {
  product_key: 'awards', pricing: { product_key: 'awards', currency: 'CNY', price_cents_per_1000_points: 100, updated_at: '' },
  award_catalog: [], providers: [], updated_at: '',
} as unknown as AwardShowcase
const ELIGIBILITY: GiftEligibility = {
  eligible: false, reason: 'eligible', service_steam_id: null, friend_since: null,
  friendship_days: null, required_friend_days: 0, source: 'unknown', eligible_at: null, checked_at: '',
}
const future = '2099-01-01T00:00:00.000Z'
const sessionOf = (token: string) => ({ accessToken: token, username: token, expiresAt: future })
const flush = async (): Promise<void> => {
  for (let i = 0; i < 8; i += 1) await Promise.resolve()
  await nextTick()
  for (let i = 0; i < 4; i += 1) await Promise.resolve()
}
const propsOf = (initialTab: 'awards' | 'games') => ({ enabled: true, initialTab })
const emit = vi.fn()

describe('useCommunityAwardsPageLogic session gating', () => {
  let offerByToken: Record<string, AwardOffer>
  beforeEach(() => {
    setActivePinia(createPinia())
    mountedHooks.callbacks.length = 0
    gate.promptBind.mockClear()
    gate.openLogin.mockClear()
    gate.handleUnauthorized.mockClear()
    emit.mockClear()
    offerByToken = { 'tok-a': makeOffer('a'), 'tok-b': makeOffer('b') }
    vi.spyOn(featuresApi, 'fetchFeatures').mockResolvedValue({ features: { game_shop: true, community_rewards: true } })
    vi.spyOn(awardsApi, 'fetchAwardShowcase').mockResolvedValue(SHOWCASE)
    vi.spyOn(awardsApi, 'fetchAwardOffer').mockImplementation(async (token: string) => offerByToken[token] ?? makeOffer(token))
    vi.spyOn(awardsApi, 'fetchAwardOrders').mockResolvedValue([] as AwardOrder[])
    vi.spyOn(awardsApi, 'fetchAwardOrder').mockRejectedValue(new Error('unexpected fetchAwardOrder'))
    vi.spyOn(awardsApi, 'createAwardOrder').mockRejectedValue(new Error('unexpected createAwardOrder'))
    vi.spyOn(awardsApi, 'cancelAwardOrder').mockRejectedValue(new Error('unexpected cancelAwardOrder'))
    vi.spyOn(awardsApi, 'retryAwardOrder').mockRejectedValue(new Error('unexpected retryAwardOrder'))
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

  it('会话 validating 期间不发起任何受保护请求，校验完成后才加载 offer 与奖励订单', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'validating'
    auth.restored = false
    const logic = useCommunityAwardsPageLogic(propsOf('awards'), emit)
    mountedHooks.callbacks.at(-1)?.()
    await flush()
    expect(awardsApi.fetchAwardShowcase).toHaveBeenCalledTimes(1)
    expect(awardsApi.fetchAwardOrders).not.toHaveBeenCalled()
    expect(awardsApi.fetchAwardOffer).not.toHaveBeenCalled()
    expect(steamApi.fetchSteamBinding).not.toHaveBeenCalled()
    expect(steamApi.fetchSteamOwnedGames).not.toHaveBeenCalled()
    expect(gamesApi.fetchGiftEligibility).not.toHaveBeenCalled()
    expect(gamesApi.fetchGiftProviders).not.toHaveBeenCalled()
    expect(logic.accessState.value).toBe('loading')

    const binding = useSteamBindingStore()
    binding.setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    await flush()
    expect(awardsApi.fetchAwardOffer).toHaveBeenCalledTimes(1)
    expect(awardsApi.fetchAwardOffer).toHaveBeenCalledWith('tok-a')
    expect(awardsApi.fetchAwardOrders).toHaveBeenCalledTimes(1)
    expect(awardsApi.fetchAwardOrders).toHaveBeenCalledWith('tok-a')
    expect(steamApi.fetchSteamBinding).not.toHaveBeenCalled()
    expect(logic.offer.value?.product_key).toBe('a')
  })

  it('直达 /games 时不加载社区荣誉目录、offer 与奖励订单，切回荣誉页签才加载', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    auth.sessionEpoch = 1
    useSteamBindingStore().setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    const logic = useCommunityAwardsPageLogic(propsOf('games'), emit)
    mountedHooks.callbacks.at(-1)?.()
    await flush()
    expect(awardsApi.fetchAwardShowcase).not.toHaveBeenCalled()
    expect(awardsApi.fetchAwardOffer).not.toHaveBeenCalled()
    expect(awardsApi.fetchAwardOrders).not.toHaveBeenCalled()
    expect(gamesApi.fetchGiftEligibility).toHaveBeenCalledWith('tok-a', false, null)

    logic.setActiveTab('awards')
    await flush()
    expect(awardsApi.fetchAwardShowcase).toHaveBeenCalledTimes(1)
    expect(awardsApi.fetchAwardOrders).toHaveBeenCalledWith('tok-a')
    expect(awardsApi.fetchAwardOffer).toHaveBeenCalledWith('tok-a')
  })

  it('直达 /games 不请求 offer，targetProfile 来自绑定账号并在荣誉页与游戏页保持一致', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    auth.sessionEpoch = 1
    useSteamBindingStore().setBound({
      steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z',
      personaname: '绑定昵称', avatar_url: 'https://avatars.example/bound.png',
    })
    const logic = useCommunityAwardsPageLogic(propsOf('games'), emit)
    mountedHooks.callbacks.at(-1)?.()
    await flush()
    expect(awardsApi.fetchAwardOffer).not.toHaveBeenCalled()
    expect(logic.targetProfile.value).toEqual({
      steam_id: '76561198000000001', personaname: '绑定昵称',
      avatar_url: 'https://avatars.example/bound.png', profile_public: true,
    })

    const offer = makeProviderOffer()
    offer.target = {
      steam_id: '76561198000000001', personaname: 'Offer 最新昵称',
      avatar_url: 'https://avatars.example/offer.png', profile_public: true,
    }
    offerByToken['tok-a'] = offer
    logic.setActiveTab('awards')
    await flush()
    expect(awardsApi.fetchAwardOffer).toHaveBeenCalledWith('tok-a')
    const rewardsProfile = logic.targetProfile.value
    expect(rewardsProfile).toEqual(offer.target)

    logic.setActiveTab('games')
    await flush()
    expect(logic.targetProfile.value).toEqual(rewardsProfile)
  })

  it('User A -> User B 切换先清空旧 offer 与订单，再以新 token 加载', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    auth.sessionEpoch = 1
    const binding = useSteamBindingStore()
    binding.setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    const logic = useCommunityAwardsPageLogic(propsOf('awards'), emit)
    mountedHooks.callbacks.at(-1)?.()
    await flush()
    expect(logic.offer.value?.product_key).toBe('a')
    expect(awardsApi.fetchAwardOrders).toHaveBeenLastCalledWith('tok-a')

    auth.session = sessionOf('tok-b')
    auth.sessionStatus = 'validating'
    auth.sessionEpoch = 2
    binding.clear()
    await flush()
    expect(logic.offer.value).toBeNull()
    expect(logic.accessState.value).toBe('loading')

    binding.setBound({ steam_id: '76561198000000002', bound_at: '2026-01-01T00:00:00Z' })
    auth.sessionStatus = 'authenticated'
    await flush()
    expect(logic.offer.value?.product_key).toBe(offerByToken['tok-b'].product_key)
    expect(awardsApi.fetchAwardOffer).toHaveBeenLastCalledWith('tok-b')
    expect(awardsApi.fetchAwardOrders).toHaveBeenLastCalledWith('tok-b')
  })

  it('服务账号 A 下单后只更新 A 的已下单集合，切到 B 仍可继续选择', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    auth.sessionEpoch = 1
    useSteamBindingStore().setBound({ steam_id: '76561198000000099', bound_at: '2026-01-01T00:00:00Z' })
    const initial = makeProviderOffer()
    offerByToken['tok-a'] = initial
    vi.mocked(awardsApi.fetchAwardOffer).mockResolvedValueOnce(initial).mockRejectedValueOnce(new Error('refresh failed'))
    vi.mocked(awardsApi.createAwardOrder).mockResolvedValue({
      id: 1, status: 'pending_payment', provider_steam_id: PROVIDER_A, target_steam_id: '76561198000000099',
      items: [{ id: 1, reactionid: '1', title: 'A1', points_cost: 100, status: 'pending', error: null, attempted_at: null, sent_at: null }],
    } as unknown as AwardOrder)
    const logic = useCommunityAwardsPageLogic(propsOf('awards'), emit)
    mountedHooks.callbacks.at(-1)?.()
    await flush()
    expect(logic.currentProvider.value?.steam_id).toBe(PROVIDER_A)
    expect(logic.awardStates.value['1']).toBe('enabled')
    // offer 首次到达会自动预选可负担项；先清空再验证手动勾选与服务账号隔离。
    logic.clearSelection()
    logic.toggleAward('1')
    expect(logic.selected.value.has('1')).toBe(true)
    await logic.confirmOrder()
    await flush()
    const providers = logic.offer.value?.providers ?? []
    const providerA = providers.find((provider) => provider.steam_id === PROVIDER_A)
    const providerB = providers.find((provider) => provider.steam_id === PROVIDER_B)
    expect(providerA?.ordered_reactionids).toEqual(['1'])
    expect(providerA?.giftable_reactionids).toEqual([])
    expect(providerB?.ordered_reactionids).toEqual([])
    expect(providerB?.giftable_reactionids).toEqual(['1'])
    expect(logic.awardStates.value['1']).toBe('ordered')
    logic.handleSelectSettleProvider(PROVIDER_B)
    await flush()
    expect(logic.currentProvider.value?.steam_id).toBe(PROVIDER_B)
    expect(logic.awardStates.value['1']).toBe('enabled')
  })

  it('全部已下单的服务账号显示 all_ordered 圆点状态', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    auth.sessionEpoch = 1
    useSteamBindingStore().setBound({ steam_id: '76561198000000099', bound_at: '2026-01-01T00:00:00Z' })
    const offer = makeProviderOffer()
    offer.providers[0] = {
      ...offer.providers[0], reason: 'all_ordered', selectable: false,
      ordered_reactionids: ['1'], giftable_reactionids: [],
    }
    offerByToken['tok-a'] = offer
    const logic = useCommunityAwardsPageLogic(propsOf('awards'), emit)
    mountedHooks.callbacks.at(-1)?.()
    await flush()
    expect(logic.settle.value.rowContents[PROVIDER_A]?.dotState).toBe('all_ordered')
    expect(logic.settle.value.rowContents[PROVIDER_B]?.dotState).toBe('available')
  })
})
