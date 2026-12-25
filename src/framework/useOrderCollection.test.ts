import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('vue', async () => {
  const actual = await vi.importActual<typeof import('vue')>('vue')
  return { ...actual, onBeforeUnmount: vi.fn() }
})

import { useOrderCollection } from './useOrderCollection'

interface FakeOrder {
  id: number
  status: 'paid' | 'gifted' | 'refunding'
}

describe('useOrderCollection', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('backs off at [1500, 2500, 4000, 6000] ms and stops once orders are terminal', async () => {
    const fetchList = vi.fn(async (): Promise<FakeOrder[]> => [{ id: 1, status: 'paid' }])
    const collection = useOrderCollection<FakeOrder, 'cancel'>({
      getToken: () => 'tok-1',
      fetchList,
      onUnauthorized: vi.fn(),
      shouldPoll: (orders) => orders.some((order) => order.status === 'paid' || order.status === 'refunding'),
    })
    await collection.load(false)
    expect(fetchList).toHaveBeenCalledTimes(1)

    for (const delay of [1500, 2500, 4000]) {
      await vi.advanceTimersByTimeAsync(delay - 1)
      const callsBefore = fetchList.mock.calls.length
      await vi.advanceTimersByTimeAsync(1)
      expect(fetchList).toHaveBeenCalledTimes(callsBefore + 1)
    }

    fetchList.mockResolvedValueOnce([{ id: 1, status: 'gifted' }])
    await vi.advanceTimersByTimeAsync(6000)
    expect(fetchList).toHaveBeenCalledTimes(5)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(fetchList).toHaveBeenCalledTimes(5)
  })

  it('deduplicates a silent poll while a foreground refresh is in flight', async () => {
    const resolvers: Array<(orders: FakeOrder[]) => void> = []
    const fetchList = vi.fn(() => new Promise<FakeOrder[]>((resolve) => {
      resolvers.push(resolve)
    }))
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
