import { computed, nextTick, ref, useId, useTemplateRef, watch } from 'vue'

import { useProgressiveList } from '@/composables/useProgressiveList'
import { useScrollCue } from '@/composables/useScrollCue'
import type { GameSummary, ListStatus, ShopMode } from '@/types/games'

const INITIAL_GAME_COUNT = 6
const GAME_BATCH_SIZE = 6
const GAME_SCROLL_THRESHOLD_PX = 180
const GAME_SCROLL_THROTTLE_MS = 200

export interface GameSelectionPanelProps {
  items: GameSummary[]
  status: ListStatus
  error: string
  mode: ShopMode
  query: string
  statusLine: string
  selectedId: number | null
  /** 嵌入社区荣誉工作台时隐藏重复标题。 */
  embedded?: boolean
  /** 未登录时在列表区内提示登录。 */
  requiresAuth?: boolean
  /** 游戏商店功能开关加载中。 */
  shopPending?: boolean
  /** 游戏商店功能已关闭。 */
  shopClosed?: boolean
}

export interface GameSelectionPanelEmits {
  (event: 'search', query: string): void
  (event: 'show-featured'): void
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

  const scrollBodyElement = useTemplateRef<HTMLElement>('scrollBodyElement')
  const {
    overflowing: isScrollOverflowing,
    canScrollUp,
    canScrollDown,
    thumbStyle: scrollThumbStyle,
    update: updateScrollCue,
  } = useScrollCue(scrollBodyElement)

  const listItems = computed(() => props.items)
  const listResetKey = computed(() => `${props.mode}:${props.query}`)
  const selectedGameIndex = computed(() =>
    props.selectedId === null
      ? -1
      : props.items.findIndex((game) => game.app_id === props.selectedId),
  )

  const {
    visibleItems: visibleGames,
    remainingCount: remainingGameCount,
    hasMore: hasMoreGames,
    loadMore: loadMoreGames,
  } = useProgressiveList({
    items: listItems,
    container: scrollBodyElement,
    initialCount: INITIAL_GAME_COUNT,
    batchSize: GAME_BATCH_SIZE,
    thresholdPx: GAME_SCROLL_THRESHOLD_PX,
    throttleMs: GAME_SCROLL_THROTTLE_MS,
    resetKey: listResetKey,
    ensureVisibleIndex: selectedGameIndex,
    observeWindow: true,
  })

  watch(
    () => [visibleGames.value.length, hasMoreGames.value] as const,
    async () => {
      await nextTick()
      updateScrollCue()
    },
  )

  function handleSearchSubmit(): void {
    emit('search', searchInput.value)
  }

  function handleShowFeatured(): void {
    if (props.mode === 'featured') return
    emit('show-featured')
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

  function handleLoadMoreGames(): void {
    loadMoreGames()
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
    visibleGames,
    remainingGameCount,
    hasMoreGames,
    isScrollOverflowing,
    canScrollUp,
    canScrollDown,
    scrollThumbStyle,
    handleSearchSubmit,
    handleShowFeatured,
    handleSelectGame,
    handleRetry,
    handleLogin,
    handleRecheckFeatures,
    handleLoadMoreGames,
  }
}
