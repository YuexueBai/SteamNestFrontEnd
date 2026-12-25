import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as awardsApi from '@/api/awards'
import * as featuresApi from '@/api/features'
import * as gamesApi from '@/api/games'
import * as ordersApi from '@/api/orders'
import * as steamApi from '@/api/steam'
import { useToast } from '@/framework'
import { useAuthStore } from '@/stores/auth'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { AwardOffer, AwardOrder, AwardShowcase } from '@/types/awards'
import type { GiftEligibility } from '@/types/gifts'

const mountedHooks = vi.hoisted(() => ({ callbacks: [] as Array<() => void> }))
vi.mock('vue', async () => {
  const actual = await vi.importActual<typeof import('vue')>('vue')
  return {
    ...actual,
    onMounted: (hook: () => void) => mountedHooks.callbacks.push(hook),
    onBeforeUnmount: () => {},
  }
})
const gate = vi.hoisted(() => ({
  promptBind: vi.fn(async (): Promise<{ steam_id: string; bound_at: string } | null> => null),
  openLogin: vi.fn(async () => false),
  handleUnauthorized: vi.fn(),
}))
vi.mock('@/composables/useIdentityGate', () => ({ useIdentityGate: () => gate }))

import { useCommunityAwardsPageLogic } from './CommunityAwardsPage'

const PROVIDER_A = '76561198000000001'
const PROVIDER_B = '76561198000000002'
const FUTURE = '2099-01-01T00:00:00.000Z'
const sessionOf = (token: string) => ({ accessToken: token, username: token, expiresAt: FUTURE })
const flush = async (): Promise<void> => {
  for (let i = 0; i < 8; i += 1) await Promise.resolve()
  await nextTick()
  for (let i = 0; i < 4; i += 1) await Promise.resolve()
}
const propsOf = (initialTab: 'awards' | 'games') => ({ enabled: true, initialTab })
const emit = vi.fn()
const makeOffer = (label: string): AwardOffer => ({
  product_key: label, target: null, awards: [], award_catalog: [], total_points: 0, pricing: null,
  currency: 'CNY', price_cents_per_1000_points: 100, list_price_cents: 0, price_cents: 0,
  price_formatted: '', list_price_formatted: '', providers: [],
} as unknown as AwardOffer)
const makeProviderOffer = (): AwardOffer => {
  const award = { reactionid: '1', title: 'A1', points_cost: 100 }
  const provider = (steamId: string) => ({
    steam_id: steamId, nickname: steamId, avatar_url: null, points: 5000, available_points: 5000,
    selectable: true, reason: 'ok', reserved_points: 0, ordered_reactionids: [],
    giftable_reactionids: ['1'], gifted_reactionids: [],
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
  product_key: 'awards',
  pricing: { product_key: 'awards', currency: 'CNY', price_cents_per_1000_points: 100, updated_at: '' },
  award_catalog: [], providers: [], updated_at: '',
} as unknown as AwardShowcase
const ELIGIBILITY: GiftEligibility = {
  eligible: false, reason: 'eligible', service_steam_id: null, friend_since: null,
  friendship_days: null, required_friend_days: 0, source: 'unknown', eligible_at: null, checked_at: '',
}
function stubMobile(): void {
  vi.stubGlobal('window', {
    matchMedia: vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    setTimeout: vi.fn(),
    clearTimeout: vi.fn(),
  })
}

describe('useCommunityAwardsPageLogic', () => {
  let offerByToken: Record<string, AwardOffer>

  beforeEach(() => {
    setActivePinia(createPinia())
    mountedHooks.callbacks.length = 0
    gate.handleUnauthorized.mockClear()
    emit.mockClear()
    offerByToken = { 'tok-a': makeOffer('a'), 'tok-b': makeOffer('b') }
    vi.spyOn(featuresApi, 'fetchFeatures').mockResolvedValue({ features: { game_shop: true, community_rewards: true } })
    vi.spyOn(awardsApi, 'fetchAwardShowcase').mockResolvedValue(SHOWCASE)
    vi.spyOn(awardsApi, 'fetchAwardOffer').mockImplementation(async (token: string) => offerByToken[token] ?? makeOffer(token))
    vi.spyOn(awardsApi, 'fetchAwardOrders').mockResolvedValue([] as AwardOrder[])
    vi.spyOn(awardsApi, 'createAwardOrder').mockRejectedValue(new Error('unexpected createAwardOrder'))
    vi.spyOn(gamesApi, 'fetchGamePricing').mockResolvedValue({ rate_bps: 0, rate: 1, label: '' })
    vi.spyOn(gamesApi, 'fetchFeaturedGames').mockResolvedValue({ games: [], total: 0, source: 'steam' })
    vi.spyOn(gamesApi, 'fetchGameOptions').mockRejectedValue(new Error('unexpected fetchGameOptions'))
    vi.spyOn(gamesApi, 'fetchGiftProviders').mockResolvedValue([])
    vi.spyOn(gamesApi, 'fetchGiftEligibility').mockResolvedValue(ELIGIBILITY)
    vi.spyOn(ordersApi, 'fetchGameOrders').mockResolvedValue([])
    vi.spyOn(steamApi, 'fetchSteamBinding').mockResolvedValue({ bound: false, steam_account: null })
    vi.spyOn(steamApi, 'fetchSteamOwnedGames').mockResolvedValue({ steam_id: 'steam-a', public: true, app_ids: [], checked_at: '' })
    vi.spyOn(steamApi, 'fetchServiceFriendRequest').mockResolvedValue(null)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('loads only public data while validating and protected offer data after validation', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'validating'
    auth.restored = false
    const logic = useCommunityAwardsPageLogic(propsOf('awards'), emit)
    mountedHooks.callbacks.at(-1)?.()
    await flush()

    expect(awardsApi.fetchAwardShowcase).toHaveBeenCalledTimes(1)
    expect(awardsApi.fetchAwardOffer).not.toHaveBeenCalled()
    expect(awardsApi.fetchAwardOrders).not.toHaveBeenCalled()
    expect(steamApi.fetchSteamBinding).not.toHaveBeenCalled()
    expect(gamesApi.fetchGiftEligibility).not.toHaveBeenCalled()
    expect(logic.accessState.value).toBe('loading')

    useSteamBindingStore().setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    await flush()
    expect(awardsApi.fetchAwardOffer).toHaveBeenCalledWith('tok-a')
    expect(awardsApi.fetchAwardOrders).toHaveBeenCalledWith('tok-a')
    expect(steamApi.fetchSteamBinding).not.toHaveBeenCalled()
    expect(logic.offer.value?.product_key).toBe('a')
  })

  it('keeps the games tab independent and loads awards only when switching tabs', async () => {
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
    expect(awardsApi.fetchAwardOffer).toHaveBeenCalledWith('tok-a')
    expect(awardsApi.fetchAwardOrders).toHaveBeenCalledWith('tok-a')
  })

  it('projects the bound profile on games and keeps the latest offer target across tabs', async () => {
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
    const rewardsProfile = logic.targetProfile.value
    expect(rewardsProfile).toEqual(offer.target)
    logic.setActiveTab('games')
    await flush()
    expect(logic.targetProfile.value).toEqual(rewardsProfile)
  })

  it('clears offer and orders before loading switched account data', async () => {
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
    expect(logic.offer.value?.product_key).toBe('b')
    expect(awardsApi.fetchAwardOffer).toHaveBeenLastCalledWith('tok-b')
    expect(awardsApi.fetchAwardOrders).toHaveBeenLastCalledWith('tok-b')
  })

  it('updates only the ordering provider and leaves the other provider selectable', async () => {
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

    logic.clearSelection()
    logic.toggleAward('1')
    await logic.confirmOrder()
    await flush()
    const providerA = logic.offer.value?.providers.find((provider) => provider.steam_id === PROVIDER_A)
    const providerB = logic.offer.value?.providers.find((provider) => provider.steam_id === PROVIDER_B)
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

  it('explains disabled mobile taps and opens checkout once the offer becomes purchasable', async () => {
    stubMobile()
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    auth.sessionEpoch = 1
    useSteamBindingStore().setBound({ steam_id: '76561198000000099', bound_at: '2026-01-01T00:00:00Z' })
    let resolveOffer: ((offer: AwardOffer) => void) | undefined
    vi.mocked(awardsApi.fetchAwardOffer).mockReturnValueOnce(new Promise<AwardOffer>((resolve) => {
      resolveOffer = resolve
    }))
    const logic = useCommunityAwardsPageLogic(propsOf('awards'), emit)
    mountedHooks.callbacks.at(-1)?.()
    await flush()
    expect(logic.mobileProviderLoading.value).toBe(true)
    logic.openProviderSheet()
    expect(logic.isProviderSheetOpen.value).toBe(false)
    logic.handleMobileBuyClick()
    expect(useToast().toast.value?.text).toBeTruthy()

    resolveOffer?.(makeProviderOffer())
    await flush()
    expect(logic.isBuyButtonDisabled.value).toBe(false)
    logic.handleMobileBuyClick()
    await flush()
    expect(logic.isDialogOpen.value).toBe(true)
  })

  it('closes the mobile provider sheet after selecting a shared service provider', async () => {
    stubMobile()
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    auth.sessionEpoch = 1
    useSteamBindingStore().setBound({ steam_id: '76561198000000099', bound_at: '2026-01-01T00:00:00Z' })
    offerByToken['tok-a'] = makeProviderOffer()
    const logic = useCommunityAwardsPageLogic(propsOf('awards'), emit)
    mountedHooks.callbacks.at(-1)?.()
    await flush()

    expect(logic.isMobileLayout.value).toBe(true)
    logic.openProviderSheet()
    expect(logic.isProviderSheetOpen.value).toBe(true)
    logic.handleMobileProviderSelect(PROVIDER_B)
    expect(logic.isProviderSheetOpen.value).toBe(false)
    expect(logic.currentProvider.value?.steam_id).toBe(PROVIDER_B)
  })

  it('marks fully ordered providers with all_ordered while leaving peers available', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    auth.sessionEpoch = 1
    useSteamBindingStore().setBound({ steam_id: '76561198000000099', bound_at: '2026-01-01T00:00:00Z' })
    const offer = makeProviderOffer()
    offer.providers[0] = {
      ...offer.providers[0],
      reason: 'all_ordered',
      selectable: false,
      ordered_reactionids: ['1'],
      giftable_reactionids: [],
    }
    offerByToken['tok-a'] = offer
    const logic = useCommunityAwardsPageLogic(propsOf('awards'), emit)
    mountedHooks.callbacks.at(-1)?.()
    await flush()
    expect(logic.settle.value.rowContents[PROVIDER_A]?.dotState).toBe('all_ordered')
    expect(logic.settle.value.rowContents[PROVIDER_B]?.dotState).toBe('available')
  })
})
