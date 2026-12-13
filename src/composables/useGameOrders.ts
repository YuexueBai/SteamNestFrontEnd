import { computed, ref } from 'vue'

import {
  cancelGameOrder,
  createGameOrder,
  fetchGameOrders,
  giftGameOrder,
} from '@/api/orders'
import { ApiError } from '@/api/http'
import { useOrderCollection, type OrderActionResult } from '@/framework'
import { useAuthStore } from '@/stores/auth'
import type { ListStatus } from '@/types/games'
import type { CreateGameOrderPayload, GameOrder, GameOrderActionKind } from '@/types/orders'
import { orderErrorText } from '@/utils/games'

export interface UseGameOrdersOptions {
  onUnauthorized: () => void
}

export type CreateOrderResult =
  | { ok: true; order: GameOrder }
  | { ok: false; kind: 'unauthorized' | 'forbidden' | 'conflict' | 'error'; message: string }

export type GameOrderActionResult = OrderActionResult<GameOrder>

const GENERIC_LOAD_ERROR = '读取游戏订单失败，请稍后重试。'
const GENERIC_CREATE_ERROR = '下单失败，请稍后重试。'
const GENERIC_ACTION_ERROR = '订单操作失败，请稍后重试。'

function shouldPollGameOrders(list: GameOrder[]): boolean {
  return list.some((order) => {
    if (order.status === 'refunding') return true
    if (order.status !== 'paid') return false
    const ps = order.purchase_status ?? 'none'
    if (ps === 'purchasing' || ps === 'unconfirmed' || ps === 'purchased') return true
    return !order.error && !order.purchase_error
  })
}

/** 游戏订单列表与动作（基于框架层 `useOrderCollection`，内置退避轮询与单动作互斥）。 */
export function useGameOrders(options: UseGameOrdersOptions) {
  const auth = useAuthStore()
  const actionError = ref('')

  const collection = useOrderCollection<GameOrder, GameOrderActionKind>({
    getToken: () => auth.session?.accessToken ?? null,
    fetchList: fetchGameOrders,
    onUnauthorized: options.onUnauthorized,
    genericLoadError: GENERIC_LOAD_ERROR,
    genericActionError: GENERIC_ACTION_ERROR,
    shouldPoll: shouldPollGameOrders,
  })

  const status = computed<ListStatus>(() => {
    if (collection.loading.value) return 'loading'
    if (collection.error.value) return 'error'
    if (collection.loaded.value) return 'ready'
    return 'idle'
  })

  const busy = computed<{ orderId: number; action: GameOrderActionKind } | null>(() => {
    const current = collection.busy.value
    return current ? { orderId: current.orderId, action: current.kind } : null
  })

  async function create(
    payloadOrAppId: CreateGameOrderPayload | number,
    providerSteamId: string | null = null,
  ): Promise<CreateOrderResult> {
    const token = auth.session?.accessToken
    if (!token) return { ok: false, kind: 'unauthorized', message: '' }

    const payload: CreateGameOrderPayload =
      typeof payloadOrAppId === 'number'
        ? { appId: payloadOrAppId, providerSteamId }
        : payloadOrAppId

    try {
      const order = await createGameOrder(token, payload)
      collection.replace(order)
      return { ok: true, order }
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        return { ok: false, kind: 'unauthorized', message: caught.message }
      }
      if (caught instanceof ApiError && caught.status === 403) {
        return { ok: false, kind: 'forbidden', message: caught.message }
      }
      if (caught instanceof ApiError && caught.status === 409) {
        return { ok: false, kind: 'conflict', message: caught.message }
      }
      return {
        ok: false,
        kind: 'error',
        message: caught instanceof ApiError ? caught.message : GENERIC_CREATE_ERROR,
      }
    }
  }

  async function runAction(
    order: GameOrder,
    action: GameOrderActionKind,
  ): Promise<GameOrderActionResult> {
    actionError.value = ''
    const executor = action === 'cancel' ? cancelGameOrder : giftGameOrder
    const result = await collection.runAction(order, action, executor)
    if (!result.ok && result.kind === 'error' && result.message) {
      const refreshed = collection.orders.value.find((item) => item.id === order.id)
      const cardMessage = refreshed
        ? orderErrorText(refreshed.purchase_error || refreshed.error)
        : ''
      if (cardMessage !== result.message) {
        actionError.value = result.message
      }
    }
    return result
  }

  function cancel(order: GameOrder): Promise<GameOrderActionResult> {
    return runAction(order, 'cancel')
  }

  function retry(order: GameOrder): Promise<GameOrderActionResult> {
    return runAction(order, 'retry')
  }

  function clear(): void {
    actionError.value = ''
    collection.reset()
  }

  return {
    items: collection.orders,
    status,
    error: collection.error,
    actionError,
    busy,
    loaded: collection.loaded,
    load: collection.load,
    create,
    cancel,
    retry,
    clear,
  }
}
