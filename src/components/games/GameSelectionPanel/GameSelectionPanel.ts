import { computed, nextTick, ref, useId, useTemplateRef, watch } from 'vue'

import { useScrollCue } from '@/composables/useScrollCue'
import type { GameSummary, ListStatus, ShopMode } from '@/types/games'

export interface GameSelectionPanelProps {
  items: GameSummary[]
  status: ListStatus
  error: string
  mode: ShopMode
  query: string
  page: number
  totalPages: number
  showPager: boolean
  statusLine: string
  selectedId: number | null
  /** 嵌入社区荣誉工作台时隐藏重复标题，并用滚动加载替代底部分页。 */
  embedded?: boolean
  /** 滚动到底部可继续加载更多游戏。 */
  hasMore?: boolean
  /** 正在追加下一页。 */
  loadingMore?: boolean
  /** 未登录时在列表区内提示登录。 */
  requiresAuth?: boolean
  /** 游戏商店功能开关加载中。 */
  shopPending?: boolean
  /** 游戏商店功能已关闭。 */
  shopClosed?: boolean
}

export interface GameSelectionPanelEmits {
  (event: 'search', query: string): void
  (event: 'set-mode', mode: 'featured' | 'catalog'): void
  (event: 'change-page', page: number): void
  (event: 'load-more'): void
  (event: 'select', game: GameSummary): void
  (event: 'retry'): void
  (event: 'login'): void
  (event: 'recheck-features'): void
}

export function useGameSelectionPanelLogic(
  props: Readonly<GameSelectionPanelProps>,
  emit: GameSelectionPanelEmits,
) {
  const headingId = `${useId()}-game-select-title`
  const searchInput = ref('')

  watch(
    () => [props.mode, props.query] as const,
    ([mode, query]) => {
      searchInput.value = mode === 'search' ? query : ''
    },
    { immediate: true },
  )

  const isLoading = computed(() => props.status === 'loading')
  const isInitialLoading = computed(() => isLoading.value && props.items.length === 0)
  const isEmptyError = computed(() => props.status === 'error' && props.items.length === 0)
  const isEmpty = computed(() => props.status === 'ready' && props.items.length === 0)
  const hasIncrementalError = computed(() => props.status === 'error' && props.items.length > 0)
  const formattedStatusLine = computed(() =>
    isLoading.value && props.items.length > 0
      ? `${props.statusLine} · 更新中…`
      : props.statusLine,
  )
  const emptyMessage = computed(() =>
    props.mode === 'search' ? '没有找到相关游戏。' : '暂无可赠送的游戏。',
  )

  const visiblePageNumbers = computed(() => {
    const total = Math.max(1, props.totalPages)
    const current = Math.min(total, Math.max(1, props.page))
    const startPage = Math.max(1, Math.min(current - 1, total - 2))
    const endPage = Math.min(total, startPage + 2)
    const pages: number[] = []
    for (let pageNumber = startPage; pageNumber <= endPage; pageNumber += 1) {
      pages.push(pageNumber)
    }
    return pages
  })

  const scrollBodyElement = useTemplateRef<HTMLElement>('scrollBodyElement')
  const {
    overflowing: isScrollOverflowing,
    canScrollUp,
    canScrollDown,
    thumbStyle: scrollThumbStyle,
    update: updateScrollCue,
  } = useScrollCue(scrollBodyElement)

  watch(
    () => props.items.length,
    async () => {
      await nextTick()
      updateScrollCue()
    },
  )

  function handleScroll(): void {
    if (!props.embedded || !props.hasMore || props.loadingMore || isLoading.value) return
    const element = scrollBodyElement.value
    if (!element) return
    const distanceToBottom = element.scrollHeight - element.scrollTop - element.clientHeight
    if (distanceToBottom <= 140) {
      emit('load-more')
    }
  }

  function handleSearchSubmit(): void {
    emit('search', searchInput.value)
  }

  function handleModeChange(mode: 'featured' | 'catalog'): void {
    if (props.mode === mode) return
    emit('set-mode', mode)
  }

  function handlePageChange(targetPage: number): void {
    emit('change-page', targetPage)
  }

  function handleSelectGame(game: GameSummary): void {
    emit('select', game)
  }

  function handleRetry(): void {
    emit('retry')
  }

  function handleLogin(): void {
    emit('login')
  }

  function handleRecheckFeatures(): void {
    emit('recheck-features')
  }

  return {
    headingId,
    searchInput,
    isInitialLoading,
    isEmptyError,
    isEmpty,
    hasIncrementalError,
    formattedStatusLine,
    emptyMessage,
    visiblePageNumbers,
    isScrollOverflowing,
    canScrollUp,
    canScrollDown,
    scrollThumbStyle,
    handleScroll,
    handleSearchSubmit,
    handleModeChange,
    handlePageChange,
    handleSelectGame,
    handleRetry,
    handleLogin,
    handleRecheckFeatures,
  }
}
