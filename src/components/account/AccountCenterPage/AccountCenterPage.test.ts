import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as awardsApi from '@/api/awards'
import * as ordersApi from '@/api/orders'
import * as steamApi from '@/api/steam'
import { useAwardAssetsStore } from '@/stores/awardAssets'
import { useAuthStore } from '@/stores/auth'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { AwardOrder } from '@/types/awards'
import type { GameOrder } from '@/types/orders'

const route = vi.hoisted(() => ({ query: {} as Record<string, string> }))
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('vue', async () => {
  const actual = await vi.importActual<typeof import('vue')>('vue')
  return { ...actual, onBeforeUnmount: () => {}, useTemplateRef: () => ({ value: null }) }
})
const gate = vi.hoisted(() => ({
  promptBind: vi.fn(async () => null),
  openLogin: vi.fn(async () => false),
  handleUnauthorized: vi.fn(),
}))
vi.mock('@/composables/useIdentityGate', () => ({ useIdentityGate: () => gate }))

import { useAccountCenterPageLogic } from './AccountCenterPage'

const future = '2099-01-01T00:00:00.000Z'
const sessionOf = (token: string) => ({ accessToken: token, username: token, expiresAt: future })
const awardOrder = (id: number): AwardOrder => ({ id, status: 'pending_payment', items: [] } as unknown as AwardOrder)
const gameOrder = (id: number): GameOrder => ({ id, status: 'pending_payment' } as unknown as GameOrder)
const flush = async (): Promise<void> => {
  for (let i = 0; i < 8; i += 1) await Promise.resolve()
  await nextTick()
  for (let i = 0; i < 4; i += 1) await Promise.resolve()
}

describe('useAccountCenterPageLogic session gating', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    route.query = {}
    gate.handleUnauthorized.mockClear()
    vi.spyOn(awardsApi, 'fetchAwardOrders').mockResolvedValue([])
    vi.spyOn(awardsApi, 'fetchAwardOrder').mockRejectedValue(new Error('unexpected fetchAwardOrder'))
    vi.spyOn(awardsApi, 'cancelAwardOrder').mockRejectedValue(new Error('unexpected cancelAwardOrder'))
    vi.spyOn(awardsApi, 'retryAwardOrder').mockRejectedValue(new Error('unexpected retryAwardOrder'))
    vi.spyOn(ordersApi, 'fetchGameOrders').mockResolvedValue([])
    vi.spyOn(ordersApi, 'cancelGameOrder').mockRejectedValue(new Error('unexpected cancelGameOrder'))
    vi.spyOn(ordersApi, 'giftGameOrder').mockRejectedValue(new Error('unexpected giftGameOrder'))
    vi.spyOn(ordersApi, 'createGameOrder').mockRejectedValue(new Error('unexpected createGameOrder'))
    vi.spyOn(steamApi, 'fetchSteamBinding').mockResolvedValue({ bound: false, steam_account: null })
    vi.spyOn(steamApi, 'unbindSteamAccount').mockResolvedValue(undefined)
  })
  afterEach(() => vi.restoreAllMocks())

  it('会话 validating 期间不发起绑定 / 订单请求，校验后按已验证会话加载', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'validating'
    auth.restored = false
    vi.spyOn(awardsApi, 'fetchAwardOrders').mockResolvedValue([awardOrder(1)])
    const logic = useAccountCenterPageLogic()
    await flush()
    expect(awardsApi.fetchAwardOrders).not.toHaveBeenCalled()
    expect(ordersApi.fetchGameOrders).not.toHaveBeenCalled()
    expect(steamApi.fetchSteamBinding).not.toHaveBeenCalled()
    expect(logic.areOrdersLocked.value).toBe(false)
    expect(logic.awardOrdersStatusLine.value).toBe('正在读取…')

    useSteamBindingStore().setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    await flush()
    expect(awardsApi.fetchAwardOrders).toHaveBeenCalledWith('tok-a')
    expect(awardsApi.fetchAwardOrders).toHaveBeenCalledTimes(1)
    expect(steamApi.fetchSteamBinding).not.toHaveBeenCalled()
    expect(logic.awardOrders.value.map((order) => order.id)).toEqual([1])
  })

  it('User A -> User B 切换清空旧订单与解绑弹层，再加载新账号订单', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    auth.sessionEpoch = 1
    const binding = useSteamBindingStore()
    binding.setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    vi.spyOn(awardsApi, 'fetchAwardOrders').mockImplementation(async (token: string) =>
      token === 'tok-a' ? [awardOrder(1)] : [awardOrder(2)])
    const logic = useAccountCenterPageLogic()
    await flush()
    expect(logic.awardOrders.value.map((order) => order.id)).toEqual([1])
    logic.openUnbindDialog()
    expect(logic.isUnbindDialogOpen.value).toBe(true)

    auth.session = sessionOf('tok-b')
    auth.sessionStatus = 'validating'
    auth.sessionEpoch = 2
    binding.clear()
    await flush()
    expect(logic.awardOrders.value).toEqual([])
    expect(logic.isUnbindDialogOpen.value).toBe(false)
    expect(logic.awardOrdersStatusLine.value).toBe('正在读取…')

    binding.setBound({ steam_id: '76561198000000002', bound_at: '2026-01-01T00:00:00Z' })
    auth.sessionStatus = 'authenticated'
    await flush()
    expect(awardsApi.fetchAwardOrders).toHaveBeenLastCalledWith('tok-b')
    expect(logic.awardOrders.value.map((order) => order.id)).toEqual([2])
  })

  it('账号中心 targetProfile 复用绑定账号资料投影并回退头像清单', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    auth.sessionEpoch = 1
    const binding = useSteamBindingStore()
    binding.setBound({
      steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z',
      personaname: '绑定昵称', avatar_url: 'https://avatars.example/bound.png',
    })
    const logic = useAccountCenterPageLogic()
    await flush()
    expect(logic.targetProfile.value).toEqual({
      steam_id: '76561198000000001', personaname: '绑定昵称',
      avatar_url: 'https://avatars.example/bound.png', profile_public: true,
    })

    useAwardAssetsStore().users = { '76561198000000001': { name: '清单昵称', path: 'users/76561198000000001.jpg' } }
    binding.setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z', personaname: null, avatar_url: null })
    expect(logic.targetProfile.value).toEqual({
      steam_id: '76561198000000001', personaname: '清单昵称',
      avatar_url: '/avatars/users/76561198000000001.jpg', profile_public: true,
    })
  })

  it('游戏订单页签只加载游戏订单，不请求奖励订单；未登录时锁定', async () => {
    const auth = useAuthStore()
    auth.session = null
    auth.sessionStatus = 'anonymous'
    auth.restored = true
    route.query = { orders: 'game' }
    vi.spyOn(ordersApi, 'fetchGameOrders').mockResolvedValue([gameOrder(7)])
    const anonymousLogic = useAccountCenterPageLogic()
    await flush()
    expect(anonymousLogic.areOrdersLocked.value).toBe(true)
    expect(anonymousLogic.awardOrdersStatusLine.value).toBe('登录后查看订单')
    expect(ordersApi.fetchGameOrders).not.toHaveBeenCalled()
    expect(awardsApi.fetchAwardOrders).not.toHaveBeenCalled()

    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'authenticated'
    auth.sessionEpoch = 1
    useSteamBindingStore().setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    await flush()
    expect(ordersApi.fetchGameOrders).toHaveBeenCalledWith('tok-a')
    expect(awardsApi.fetchAwardOrders).not.toHaveBeenCalled()
    expect(anonymousLogic.gameOrders.value.map((order) => order.id)).toEqual([7])
  })
})
