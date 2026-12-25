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

const FUTURE = '2099-01-01T00:00:00.000Z'
const sessionOf = (token: string) => ({ accessToken: token, username: token, expiresAt: FUTURE })
const awardOrder = (id: number): AwardOrder => ({ id, status: 'pending_payment', items: [] } as unknown as AwardOrder)
const gameOrder = (id: number): GameOrder => ({ id, status: 'pending_payment' } as unknown as GameOrder)
const flush = async (): Promise<void> => {
  for (let i = 0; i < 8; i += 1) await Promise.resolve()
  await nextTick()
  for (let i = 0; i < 4; i += 1) await Promise.resolve()
}

describe('useAccountCenterPageLogic', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    route.query = {}
    gate.handleUnauthorized.mockClear()
    vi.spyOn(awardsApi, 'fetchAwardOrders').mockResolvedValue([])
    vi.spyOn(ordersApi, 'fetchGameOrders').mockResolvedValue([])
    vi.spyOn(steamApi, 'fetchSteamBinding').mockResolvedValue({ bound: false, steam_account: null })
  })

  afterEach(() => vi.restoreAllMocks())

  it('waits for a validated session before fetching binding or order data', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'validating'
    auth.restored = false
    vi.mocked(awardsApi.fetchAwardOrders).mockResolvedValue([awardOrder(1)])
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
    expect(awardsApi.fetchAwardOrders).toHaveBeenCalledTimes(1)
    expect(awardsApi.fetchAwardOrders).toHaveBeenCalledWith('tok-a')
    expect(steamApi.fetchSteamBinding).not.toHaveBeenCalled()
    expect(logic.awardOrders.value.map((order) => order.id)).toEqual([1])
  })

  it('clears old orders and dialogs before loading a switched account', async () => {
    const auth = useAuthStore()
    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'authenticated'
    auth.restored = true
    auth.sessionEpoch = 1
    const binding = useSteamBindingStore()
    binding.setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    vi.mocked(awardsApi.fetchAwardOrders).mockImplementation(async (token: string) =>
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

  it('reuses the bound profile projection and avatar fallback', async () => {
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

    useAwardAssetsStore().users = {
      '76561198000000001': { name: '清单昵称', path: 'users/76561198000000001.jpg' },
    }
    binding.setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z', personaname: null, avatar_url: null })
    expect(logic.targetProfile.value).toEqual({
      steam_id: '76561198000000001', personaname: '清单昵称',
      avatar_url: '/avatars/users/76561198000000001.jpg', profile_public: true,
    })
  })

  it('locks orders while anonymous and fetches only the selected order tab once authenticated', async () => {
    const auth = useAuthStore()
    auth.session = null
    auth.sessionStatus = 'anonymous'
    auth.restored = true
    route.query = { orders: 'game' }
    vi.mocked(ordersApi.fetchGameOrders).mockResolvedValue([gameOrder(7)])
    const logic = useAccountCenterPageLogic()
    await flush()
    expect(logic.areOrdersLocked.value).toBe(true)
    expect(logic.awardOrdersStatusLine.value).toBe('登录后查看订单')
    expect(ordersApi.fetchGameOrders).not.toHaveBeenCalled()
    expect(awardsApi.fetchAwardOrders).not.toHaveBeenCalled()

    auth.session = sessionOf('tok-a')
    auth.sessionStatus = 'authenticated'
    auth.sessionEpoch = 1
    useSteamBindingStore().setBound({ steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z' })
    await flush()
    expect(ordersApi.fetchGameOrders).toHaveBeenCalledWith('tok-a')
    expect(awardsApi.fetchAwardOrders).not.toHaveBeenCalled()
    expect(logic.gameOrders.value.map((order) => order.id)).toEqual([7])
  })
})
