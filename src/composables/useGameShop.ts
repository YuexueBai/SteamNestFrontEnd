import { computed, onBeforeUnmount, ref } from 'vue'

import { fetchFeaturedGames, searchGames } from '@/api/games'
import { ApiError } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import type { GameSummary, ListStatus, ShopMode } from '@/types/games'

export interface UseGameShopOptions {
  onUnauthorized: () => void
  /** 浏览中开关被关闭时由页面重新读取 /features。 */
  onForbidden?: () => void
  /** 当前选中的服务账号；列表用它计算可购状态。 */
  providerId?: () => string | null
}

/**
 * 游戏列表：推荐与 Steam 商店实时搜索。
 * 每次请求带代次号，快速切换时只接受最后一次响应。
 */
export function useGameShop(options: UseGameShopOptions) {
  const auth = useAuthStore()

  const mode = ref<ShopMode>('featured')
  const query = ref('')
  const items = ref<GameSummary[]>([])
  const total = ref(0)
  const status = ref<ListStatus>('idle')
  const error = ref('')

  let sequence = 0
  let disposed = false
  let active: { key: string; promise: Promise<void> } | null = null

  onBeforeUnmount(() => {
    disposed = true
    sequence += 1
  })

  const loading = computed(() => status.value === 'loading')

  const statusLine = computed(() => {
    if (mode.value === 'search') {
      return `搜索「${query.value}」 · ${total.value} 个结果`
    }
    return `推荐游戏 · ${total.value} 个结果`
  })

  function messageOf(caught: unknown): string {
    return caught instanceof ApiError ? caught.message : '读取游戏列表失败，请稍后重试。'
  }

  function requestKey(): string {
    // 服务账号影响可购状态；切换账号时即使查询参数相同也要重新查询。
    const provider = options.providerId?.() ?? ''
    const suffix = provider ? `|provider:${provider}` : ''
    if (mode.value === 'search') return `search:${query.value}${suffix}`
    return `featured${suffix}`
  }

  async function run(silent: boolean, mySequence: number): Promise<void> {
    const token = auth.session?.accessToken
    if (!token) return

    if (!silent) {
      status.value = 'loading'
      error.value = ''
    }

    try {
      const providerId = options.providerId?.() ?? null
      const data =
        mode.value === 'search'
          ? await searchGames(token, { query: query.value, providerId })
          : await fetchFeaturedGames(token, providerId)

      if (disposed || mySequence !== sequence) return

      items.value = data.games
      total.value = data.total
      status.value = 'ready'
      error.value = ''
    } catch (caught) {
      if (disposed || mySequence !== sequence) return
      if (caught instanceof ApiError && caught.status === 401) {
        status.value = 'idle'
        options.onUnauthorized()
        return
      }
      if (caught instanceof ApiError && caught.status === 403) {
        // 开关可能在浏览期间被关闭；交给页面刷新 /features。
        options.onForbidden?.()
      }
      // 静默刷新失败时保留上一次列表，不把页面推进错误态。
      if (!silent) {
        error.value = messageOf(caught)
        status.value = 'error'
      }
    }
  }

  function request(silent = false): Promise<void> {
    if (!auth.session?.accessToken) return Promise.resolve()

    const key = requestKey()
    if (active && active.key === key) return active.promise

    const mySequence = ++sequence
    const promise = run(silent, mySequence)
    active = { key, promise }
    void promise.finally(() => {
      if (active?.promise === promise) active = null
    })
    return promise
  }

  function loadFeatured(): Promise<void> {
    mode.value = 'featured'
    query.value = ''
    return request(false)
  }

  function search(value: string): Promise<void> {
    const trimmed = value.trim()
    if (!trimmed) return loadFeatured()
    mode.value = 'search'
    query.value = trimmed
    return request(false)
  }

  function retry(): Promise<void> {
    return request(false)
  }

  /** 订单动作或切换服务账号后静默刷新当前列表的可购状态，不显示骨架。 */
  function reloadCurrent(): Promise<void> {
    if (status.value !== 'ready' || loading.value) return Promise.resolve()
    return request(true)
  }

  function reset(): void {
    sequence += 1
    active = null
    mode.value = 'featured'
    query.value = ''
    items.value = []
    total.value = 0
    status.value = 'idle'
    error.value = ''
  }

  return {
    mode,
    query,
    items,
    total,
    status,
    error,
    loading,
    statusLine,
    loadFeatured,
    search,
    retry,
    reloadCurrent,
    reset,
  }
}
