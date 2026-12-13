import { onBeforeUnmount, ref, type Ref } from 'vue'

import { ApiError } from '@/api/http'

import { useBackoffPolling } from './useBackoffPolling'

export type OrderActionResult<TOrder> =
  | { ok: true; order: TOrder }
  | { ok: false; kind: 'unauthorized' | 'error'; message: string }

export interface OrderCollectionOptions<TOrder extends { id: number }> {
  getToken: () => string | null
  fetchList: (token: string) => Promise<TOrder[]>
  onUnauthorized: () => void
  genericLoadError?: string
  genericActionError?: string
  /** 返回 true 时启用轻量退避轮询（用于后台异步履约/退款中的订单）。 */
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
  let loadIsForeground = false

  const poller = useBackoffPolling({
    delays: POLL_BACKOFF_MS,
    shouldContinue: () =>
      !disposed && Boolean(options.shouldPoll && options.shouldPoll(orders.value)),
    onTick: () => load(true),
  })

  function stopPolling(): void {
    poller.stop()
  }

  /**
   * 仅在需要时启动或停止轮询；背景刷新绝不重置已推进的退避步数，
   * 只有用户操作或 replace() 明确写入新状态时才重置退避回初始间隔。
   */
  function syncPolling(resetBackoff = false): void {
    const active = !disposed && Boolean(options.shouldPoll && options.shouldPoll(orders.value))
    if (!active) {
      poller.stop()
      return
    }
    if (resetBackoff) {
      poller.resetStep()
    }
    if (!poller.isActive()) {
      poller.start()
    }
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
    syncPolling(true)
  }

  function reset(): void {
    sequence += 1
    loadPromise = null
    loadIsForeground = false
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
    // 前台显式加载期间，静默轮询复用同一请求，避免递增 sequence 把用户的显式刷新吞掉。
    if (loadPromise && (!silent || loadIsForeground)) {
      return loadPromise
    }

    const mySeq = ++sequence
    if (!silent) {
      loading.value = true
      error.value = ''
      loadIsForeground = true
    }

    const task = (async () => {
      try {
        const data = await options.fetchList(token)
        if (disposed || mySeq !== sequence) return
        orders.value = Array.isArray(data) ? data : []
        loaded.value = true
        error.value = ''
        syncPolling(!silent)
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
        if (mySeq === sequence) {
          loading.value = false
          loadIsForeground = false
        }
      }
    })()

    loadPromise = task
    void task.finally(() => {
      if (loadPromise === task) {
        loadPromise = null
        loadIsForeground = false
      }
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
