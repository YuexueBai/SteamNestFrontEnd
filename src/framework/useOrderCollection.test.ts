import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('vue', async () => {
  const actual = await vi.importActual<typeof import('vue')>('vue')
  return {
    ...actual,
    onBeforeUnmount: vi.fn(),
  }
})

import { useOrderCollection } from './useOrderCollection'

interface FakeOrder {
  id: number
  status: 'paid' | 'gifted' | 'refunding'
}

describe('useOrderCollection', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('背景轮询按退避序列递进 [1500, 2500, 4000, 6000] 而不会被静默 tick 重置', async () => {
    const fetchList = vi.fn(async (): Promise<FakeOrder[]> => [{ id: 1, status: 'paid' }])
    const collection = useOrderCollection<FakeOrder, 'cancel'>({
      getToken: () => 'tok-1',
      fetchList,
      onUnauthorized: vi.fn(),
      shouldPoll: (list) => list.some((o) => o.status === 'paid' || o.status === 'refunding'),
    })

    await collection.load(false)
    expect(fetchList).toHaveBeenCalledTimes(1)

    // 第 1 跳：1500ms 后触发
    await vi.advanceTimersByTimeAsync(1499)
    expect(fetchList).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetchList).toHaveBeenCalledTimes(2)

    // 第 2 跳：必须等 2500ms（不能被静默刷新重置回 1500ms）
    await vi.advanceTimersByTimeAsync(2499)
    expect(fetchList).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetchList).toHaveBeenCalledTimes(3)

    // 第 3 跳：必须等 4000ms
    await vi.advanceTimersByTimeAsync(3999)
    expect(fetchList).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetchList).toHaveBeenCalledTimes(4)

    // 订单进入终态后自动停止轮询
    fetchList.mockResolvedValueOnce([{ id: 1, status: 'gifted' }])
    await vi.advanceTimersByTimeAsync(6000)
    expect(fetchList).toHaveBeenCalledTimes(5)

    await vi.advanceTimersByTimeAsync(20_000)
    expect(fetchList).toHaveBeenCalledTimes(5)
  })

  it('前台显式刷新进行中时，静默轮询复用同一请求而不覆盖结果', async () => {
    const resolvers: Array<(orders: FakeOrder[]) => void> = []
    const fetchList = vi.fn(
      () =>
        new Promise<FakeOrder[]>((resolve) => {
          resolvers.push(resolve)
        }),
    )

    const collection = useOrderCollection<FakeOrder, 'cancel'>({
      getToken: () => 'tok-1',
      fetchList,
      onUnauthorized: vi.fn(),
    })

    const foreground = collection.load(false)
    const silent = collection.load(true)

    expect(fetchList).toHaveBeenCalledTimes(1)
    expect(collection.loading.value).toBe(true)

    resolvers[0]?.([{ id: 42, status: 'gifted' }])
    await Promise.all([foreground, silent])

    expect(collection.loading.value).toBe(false)
    expect(collection.orders.value).toEqual([{ id: 42, status: 'gifted' }])
  })
})
