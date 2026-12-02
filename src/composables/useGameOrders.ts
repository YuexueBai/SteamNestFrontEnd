import { computed, onBeforeUnmount, ref } from 'vue'

import {
  cancelGameOrder,
  createGameOrder,
  fetchGameOrders,
  giftGameOrder,
  payGameOrder,
} from '@/api/orders'
import { ApiError } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import type { ListStatus } from '@/types/games'
import type { GameOrder, GameOrderActionKind } from '@/types/orders'
import { orderErrorText } from '@/utils/games'

export interface UseGameOrdersOptions {
  onUnauthorized: () => void
}

export type CreateOrderResult =
  | { ok: true; order: GameOrder }
  | { ok: false; kind: 'unauthorized' | 'forbidden' | 'conflict' | 'error'; message: string }

export type OrderActionResult =
  | { ok: true; order: GameOrder }
  | { ok: false; kind: 'unauthorized' | 'error'; message: string }

const GENERIC_LOAD_ERROR = '读取游戏订单失败，请稍后重试。'
const GENERIC_CREATE_ERROR = '下单失败，请稍后重试。'
const GENERIC_ACTION_ERROR = '订单操作失败，请稍后重试。'

/** 游戏订单列表与动作；每笔订单同一时间只允许一个动作。 */
export function useGameOrders(options: UseGameOrdersOptions) {
  const auth = useAuthStore()

  const items = ref<GameOrder[]>([])
  const status = ref<ListStatus>('idle')
  const error = ref('')
  const actionError = ref('')
  const busy = ref<{ orderId: number; action: GameOrderActionKind } | null>(null)

  let sequence = 0
  let disposed = false
  let loadPromise: Promise<void> | null = null

  onBeforeUnmount(() => {
    disposed = true
    sequence += 1
  })

  const loaded = computed(() => status.value === 'ready')

  function messageOf(caught: unknown, fallback: string): string {
    return caught instanceof ApiError ? caught.message : fallback
  }

  function replace(updated: GameOrder): void {
    const index = items.value.findIndex((order) => order.id === updated.id)
    if (index >= 0) {
      items.value[index] = updated
    } else {
      items.value = [updated, ...items.value]
    }
    status.value = 'ready'
  }

  function load(silent = false): Promise<void> {
    const token = auth.session?.accessToken
    if (!token) return Promise.resolve()
    if (loadPromise && !silent) return loadPromise

    const mySequence = ++sequence
    if (!silent) {
      status.value = 'loading'
      error.value = ''
    }

    const task = (async () => {
      try {
        const data = await fetchGameOrders(token)
        if (disposed || mySequence !== sequence) return
        items.value = Array.isArray(data) ? data : []
        status.value = 'ready'
        error.value = ''
      } catch (caught) {
        if (disposed || mySequence !== sequence) return
        if (caught instanceof ApiError && caught.status === 401) {
          status.value = 'idle'
          options.onUnauthorized()
          return
        }
        if (!silent) {
          error.value = messageOf(caught, GENERIC_LOAD_ERROR)
          status.value = 'error'
        }
      }
    })()

    loadPromise = task
    void task.finally(() => {
      if (loadPromise === task) loadPromise = null
    })
    return task
  }

  async function create(
    appId: number,
    message: string,
    providerSteamId: string | null = null,
  ): Promise<CreateOrderResult> {
    const token = auth.session?.accessToken
    if (!token) return { ok: false, kind: 'unauthorized', message: '' }

    try {
      const order = await createGameOrder(token, {
        appId,
        message: message.trim() || undefined,
        providerSteamId,
      })
      if (disposed) return { ok: false, kind: 'error', message: '' }
      replace(order)
      return { ok: true, order }
    } catch (caught) {
      if (disposed) return { ok: false, kind: 'error', message: '' }
      if (caught instanceof ApiError && caught.status === 401) {
        return { ok: false, kind: 'unauthorized', message: caught.message }
      }
      if (caught instanceof ApiError && caught.status === 403) {
        return { ok: false, kind: 'forbidden', message: caught.message }
      }
      if (caught instanceof ApiError && caught.status === 409) {
        return { ok: false, kind: 'conflict', message: caught.message }
      }
      return { ok: false, kind: 'error', message: messageOf(caught, GENERIC_CREATE_ERROR) }
    }
  }

  async function runAction(
    order: GameOrder,
    action: GameOrderActionKind,
  ): Promise<OrderActionResult> {
    if (busy.value) return { ok: false, kind: 'error', message: '' }

    const token = auth.session?.accessToken
    if (!token) return { ok: false, kind: 'unauthorized', message: '' }

    busy.value = { orderId: order.id, action }
    actionError.value = ''

    try {
      const updated =
        action === 'pay'
          ? await payGameOrder(token, order.id)
          : action === 'cancel'
            ? await cancelGameOrder(token, order.id)
            : await giftGameOrder(token, order.id)

      if (disposed) return { ok: false, kind: 'error', message: '' }
      replace(updated)
      return { ok: true, order: updated }
    } catch (caught) {
      if (disposed) return { ok: false, kind: 'error', message: '' }
      if (caught instanceof ApiError && caught.status === 401) {
        // 返回 unauthorized，由页面统一调用 gate.handleUnauthorized()。
        return { ok: false, kind: 'unauthorized', message: caught.message }
      }
      const message = messageOf(caught, GENERIC_ACTION_ERROR)
      actionError.value = message
      // 后端可能已改变订单状态（超时、释放预扣余额），静默重拉一次。
      await load(true)
      // 如果订单卡片已经显示同一原因，就不再在分区顶部重复。
      const refreshed = items.value.find((item) => item.id === order.id)
      if (refreshed && orderErrorText(refreshed.error) === message) {
        actionError.value = ''
      }
      return { ok: false, kind: 'error', message }
    } finally {
      busy.value = null
    }
  }

  function pay(order: GameOrder): Promise<OrderActionResult> {
    return runAction(order, 'pay')
  }

  function cancel(order: GameOrder): Promise<OrderActionResult> {
    return runAction(order, 'cancel')
  }

  function retry(order: GameOrder): Promise<OrderActionResult> {
    return runAction(order, 'retry')
  }

  function clear(): void {
    sequence += 1
    loadPromise = null
    items.value = []
    status.value = 'idle'
    error.value = ''
    actionError.value = ''
    busy.value = null
  }

  return {
    items,
    status,
    error,
    actionError,
    busy,
    loaded,
    load,
    create,
    pay,
    cancel,
    retry,
    clear,
  }
}
