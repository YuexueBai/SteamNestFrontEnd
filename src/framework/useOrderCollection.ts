import { onBeforeUnmount, ref, type Ref } from 'vue'

import { ApiError } from '@/api/http'

export type OrderActionResult<TOrder> =
  | { ok: true; order: TOrder }
  | { ok: false; kind: 'unauthorized' | 'error'; message: string }

export interface OrderCollectionOptions<TOrder extends { id: number }> {
  getToken: () => string | null
  fetchList: (token: string) => Promise<TOrder[]>
  onUnauthorized: () => void
  genericLoadError?: string
  genericActionError?: string
  /** 返回 true 时启用轻量退避轮询（用于后台异步履约中的订单）。 */
  shouldPoll?: (orders: TOrder[]) => boolean
}

const POLL_BACKOFF_MS = [1500, 2500, 4000, 6000] as const

/**
 * 泛型订单集合引擎：
 * 统一封装列表拉取、并发合并、单动作互斥锁 `busy`、原地更新、失败静默补拉与活跃态退避轮询。
 */
export function useOrderCollection<TOrder extends { id: number }, TAction extends string>(
  options: OrderCollectionOptions<TOrder>,
) {
  const orders = ref<TOrder[]>([]) as Ref<TOrder[]>
  const loaded = ref(false)
  const loading = ref(false)
  const error = ref('')
  const busy = ref<{ orderId: number; kind: TAction } | null>(null)

  let disposed = false
  let sequence = 0
  let loadPromise: Promise<void> | null = null
  let pollTimer: number | undefined
  let pollStep = 0

  function stopPolling(): void {
    if (pollTimer !== undefined) {
      window.clearTimeout(pollTimer)
      pollTimer = undefined
    }
    pollStep = 0
  }

  function schedulePollIfNeeded(): void {
    stopPolling()
    if (disposed || !options.shouldPoll || !options.shouldPoll(orders.value)) return
    const delay = POLL_BACKOFF_MS[Math.min(pollStep, POLL_BACKOFF_MS.length - 1)]
    pollStep += 1
    pollTimer = window.setTimeout(() => {
      pollTimer = undefined
      if (disposed) return
      if (document.hidden) {
        schedulePollIfNeeded()
        return
      }
      void load(true)
    }, delay)
  }

  onBeforeUnmount(() => {
    disposed = true
    sequence += 1
    stopPolling()
  })

  function messageOf(caught: unknown, fallback: string): string {
    return caught instanceof ApiError ? caught.message : fallback
  }

  function replace(updated: TOrder): void {
    const index = orders.value.findIndex((item) => item.id === updated.id)
    if (index >= 0) {
      orders.value[index] = updated
    } else {
      orders.value = [updated, ...orders.value]
    }
    loaded.value = true
    schedulePollIfNeeded()
  }

  function reset(): void {
    sequence += 1
    loadPromise = null
    stopPolling()
    orders.value = []
    loaded.value = false
    loading.value = false
    error.value = ''
    busy.value = null
  }

  function load(silent = false): Promise<void> {
    const token = options.getToken()
    if (!token) {
      reset()
      return Promise.resolve()
    }
    if (loadPromise && !silent) return loadPromise

    const mySeq = ++sequence
    if (!silent) {
      loading.value = true
      error.value = ''
    }

    const task = (async () => {
      try {
        const data = await options.fetchList(token)
        if (disposed || mySeq !== sequence) return
        orders.value = Array.isArray(data) ? data : []
        loaded.value = true
        error.value = ''
        schedulePollIfNeeded()
      } catch (caught) {
        if (disposed || mySeq !== sequence) return
        if (caught instanceof ApiError && caught.status === 401) {
          reset()
          options.onUnauthorized()
          return
        }
        if (!silent) {
          error.value = messageOf(
            caught,
            options.genericLoadError ?? '读取订单失败，请稍后重试。',
          )
        }
      } finally {
        if (mySeq === sequence) loading.value = false
      }
    })()

    loadPromise = task
    void task.finally(() => {
      if (loadPromise === task) loadPromise = null
    })
    return task
  }

  async function runAction(
    order: TOrder,
    kind: TAction,
    executor: (token: string, orderId: number) => Promise<TOrder>,
  ): Promise<OrderActionResult<TOrder>> {
    if (busy.value) return { ok: false, kind: 'error', message: '' }

    const token = options.getToken()
    if (!token) return { ok: false, kind: 'unauthorized', message: '' }

    busy.value = { orderId: order.id, kind }
    error.value = ''

    try {
      const updated = await executor(token, order.id)
      if (disposed) return { ok: false, kind: 'error', message: '' }
      replace(updated)
      return { ok: true, order: updated }
    } catch (caught) {
      if (disposed) return { ok: false, kind: 'error', message: '' }
      if (caught instanceof ApiError && caught.status === 401) {
        reset()
        return { ok: false, kind: 'unauthorized', message: caught.message }
      }
      const message = messageOf(
        caught,
        options.genericActionError ?? '订单操作失败，请稍后重试。',
      )
      await load(true)
      return { ok: false, kind: 'error', message }
    } finally {
      busy.value = null
    }
  }

  return {
    orders,
    loaded,
    loading,
    error,
    busy,
    load,
    replace,
    reset,
    runAction,
  }
}
