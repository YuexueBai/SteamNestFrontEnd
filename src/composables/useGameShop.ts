import { computed, onBeforeUnmount, ref } from 'vue'

import { fetchFeaturedGames, fetchGameList } from '@/api/games'
import { ApiError } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import type { GameSummary, ListStatus, ShopMode } from '@/types/games'

export interface UseGameShopOptions {
  onUnauthorized: () => void
  /** 浏览中开关被关闭时由页面重新读取 /features。 */
  onForbidden?: () => void
}

/**
 * 游戏目录：推荐 / 搜索 / 全部游戏 / 分页。
 * 每次请求带代次号，快速切换模式时只接受最后一次响应。
 */
export function useGameShop(options: UseGameShopOptions) {
  const auth = useAuthStore()

  const mode = ref<ShopMode>('featured')
  const query = ref('')
  const page = ref(1)
  const pageSize = ref(20)
  const items = ref<GameSummary[]>([])
  const total = ref(0)
  const source = ref<'steam' | 'catalog'>('steam')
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
  const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)))
  const showPager = computed(() => source.value === 'catalog' && total.value > pageSize.value)

  const statusLine = computed(() => {
    if (mode.value === 'catalog') {
      const origin = source.value === 'catalog' ? '本地目录' : 'Steam 商店'
      return `全部游戏 · 共 ${total.value} 个（${origin}）`
    }
    if (mode.value === 'search') {
      const origin = source.value === 'steam' ? 'Steam 商店' : '本地目录'
      return `搜索「${query.value}」 · ${total.value} 个结果（${origin}）`
    }
    return `推荐游戏 · ${total.value} 个结果`
  })

  function messageOf(caught: unknown): string {
    return caught instanceof ApiError ? caught.message : '读取游戏目录失败，请稍后重试。'
  }

  function requestKey(): string {
    if (mode.value === 'featured') return 'featured'
    if (mode.value === 'search') return `search:${query.value}`
    return `catalog:${page.value}`
  }

  async function run(silent: boolean, mySequence: number): Promise<void> {
    const token = auth.session?.accessToken
    if (!token) return

    if (!silent) {
      status.value = 'loading'
      error.value = ''
    }

    try {
      const data =
        mode.value === 'featured'
          ? await fetchFeaturedGames(token)
          : await fetchGameList(token, {
              query: mode.value === 'search' ? query.value : '',
              page: page.value,
              pageSize: pageSize.value,
            })

      if (disposed || mySequence !== sequence) return

      items.value = data.games
      total.value = data.total
      source.value = data.source
      if (data.page_size > 0) pageSize.value = data.page_size
      if (mode.value === 'featured') page.value = 1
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
    page.value = 1
    return request(false)
  }

  function search(value: string): Promise<void> {
    const trimmed = value.trim()
    if (!trimmed) return loadCatalog(1)
    mode.value = 'search'
    query.value = trimmed
    page.value = 1
    return request(false)
  }

  function loadCatalog(targetPage = 1): Promise<void> {
    mode.value = 'catalog'
    query.value = ''
    page.value = Math.max(1, Math.floor(targetPage) || 1)
    return request(false)
  }

  function goToPage(targetPage: number): Promise<void> {
    const next = Math.min(totalPages.value, Math.max(1, Math.floor(targetPage) || 1))
    if (next === page.value) return Promise.resolve()
    page.value = next
    return request(false)
  }

  function retry(): Promise<void> {
    return request(false)
  }

  /** 订单动作后静默刷新当前列表库存，不显示骨架。 */
  function reloadCurrent(): Promise<void> {
    if (status.value !== 'ready' || loading.value) return Promise.resolve()
    return request(true)
  }

  function reset(): void {
    sequence += 1
    active = null
    mode.value = 'featured'
    query.value = ''
    page.value = 1
    pageSize.value = 20
    items.value = []
    total.value = 0
    source.value = 'steam'
    status.value = 'idle'
    error.value = ''
  }

  return {
    mode,
    query,
    page,
    pageSize,
    items,
    total,
    source,
    status,
    error,
    loading,
    totalPages,
    showPager,
    statusLine,
    loadFeatured,
    search,
    loadCatalog,
    goToPage,
    retry,
    reloadCurrent,
    reset,
  }
}
