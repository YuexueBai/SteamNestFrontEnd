import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, useTemplateRef, watch } from 'vue'

import { useProgressiveList } from '@/composables/useProgressiveList'
import { useScrollCue } from '@/composables/useScrollCue'
import type {
  GameGiftQuote,
  GamePurchaseOption,
  GameStorePageOptions,
  GameSummary,
  ListStatus,
  ShopMode,
} from '@/types/games'
import type { GameOrder } from '@/types/orders'
import { safeImageUrl } from '@/utils/games'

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
  /** 当前下钻的商店页全购买项数据。 */
  activeStorePage?: GameStorePageOptions | null
  /** 下钻前列表卡片已展示的封面图，用于优先复用避免重复拉取。 */
  activeCoverUrl?: string | null
  /** 是否处于左侧「购买项视图」。 */
  isInOptionsView?: boolean
  storePageStatus?: ListStatus
  storePageError?: string
  inspectingAppId?: number | null
  selectedOptionKey?: string | null
  quote?: GameGiftQuote | null
  quoteStatus?: ListStatus
  quoteError?: string
  orders?: readonly GameOrder[]
  recipientSteamId?: string | null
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
  (event: 'exit-options'): void
  (event: 'select-option', option: GamePurchaseOption): void
  (event: 'retry-quote'): void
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
  const searchInputElement = useTemplateRef<HTMLInputElement>('searchInputElement')
  const hasSearchInput = computed(() => searchInput.value.length > 0)
  const isSearchKeyboardFocus = ref(false)
  let lastNavModality: 'pointer' | 'keyboard' = 'pointer'

  function handleWindowKeydown(event: KeyboardEvent): void {
    if (event.key === 'Tab') {
      lastNavModality = 'keyboard'
    }
  }

  function handleWindowPointerdown(): void {
    lastNavModality = 'pointer'
  }

  onMounted(() => {
    if (typeof window === 'undefined') return
    window.addEventListener('keydown', handleWindowKeydown, true)
    window.addEventListener('pointerdown', handleWindowPointerdown, true)
  })

  onBeforeUnmount(() => {
    if (typeof window === 'undefined') return
    window.removeEventListener('keydown', handleWindowKeydown, true)
    window.removeEventListener('pointerdown', handleWindowPointerdown, true)
  })

  function handleSearchFocus(): void {
    isSearchKeyboardFocus.value = lastNavModality === 'keyboard'
  }

  function handleSearchBlur(): void {
    isSearchKeyboardFocus.value = false
  }

  function handleSearchPointerdown(): void {
    lastNavModality = 'pointer'
    isSearchKeyboardFocus.value = false
  }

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
    observeWindow: true,
  })

  const isResolvingUrl = computed(
    () => props.storePageStatus === 'loading' && props.inspectingAppId == null && !props.isInOptionsView,
  )
  const optionsCoverUrl = computed(() => {
    const preferred = safeImageUrl(props.activeCoverUrl)
    if (preferred) return preferred
    const appId = props.activeStorePage?.app_id
    if (appId == null) return ''
    const matched = props.items.find((item) => item.app_id === appId)
    return safeImageUrl(matched?.image_url)
  })
  const savedListScrollTop = ref(0)

  watch(
    () => [visibleGames.value.length, hasMoreGames.value] as const,
    async () => {
      await nextTick()
      updateScrollCue()
    },
  )

  watch(
    () => [props.isInOptionsView, props.activeStorePage?.app_id] as const,
    async ([inOptions], [wasInOptions]) => {
      const el = scrollBodyElement.value
      if (inOptions && !wasInOptions && el) {
        savedListScrollTop.value = el.scrollTop
        await nextTick()
        el.scrollTop = 0
      } else if (!inOptions && wasInOptions && el) {
        await nextTick()
        el.scrollTop = savedListScrollTop.value
      } else {
        await nextTick()
      }
      updateScrollCue()
    },
  )

  watch(listResetKey, async () => {
    savedListScrollTop.value = 0
    await nextTick()
    if (scrollBodyElement.value) {
      scrollBodyElement.value.scrollTop = 0
    }
    updateScrollCue()
  })

  function handleSearchSubmit(): void {
    emit('search', searchInput.value)
  }

  function handleClearSearchInput(): void {
    searchInput.value = ''
    searchInputElement.value?.focus()
  }

  function handleSearchKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return
    if (searchInput.value.length > 0 && searchInput.value !== props.query) {
      event.preventDefault()
      searchInput.value = ''
      return
    }
    if (props.mode === 'search') {
      event.preventDefault()
      handleShowFeatured()
      searchInputElement.value?.blur()
    } else if (searchInput.value.length > 0) {
      event.preventDefault()
      searchInput.value = ''
    }
  }

  function handleShowFeatured(): void {
    if (props.mode === 'featured' && !props.isInOptionsView) return
    emit('show-featured')
  }

  function handleSelectGame(game: GameSummary): void {
    emit('select', game)
  }

  function handleExitOptions(): void {
    emit('exit-options')
  }

  function handleSelectOption(option: GamePurchaseOption): void {
    emit('select-option', option)
  }

  function handleRetryQuote(): void {
    emit('retry-quote')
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
    hasSearchInput,
    isSearchKeyboardFocus,
    isInitialLoading,
    isResolvingUrl,
    optionsCoverUrl,
    isEmptyError,
    isEmpty,
    hasIncrementalError,
    emptyMessage,
    visibleGames,
    remainingGameCount,
    hasMoreGames,
    isScrollOverflowing,
    canScrollUp,
    canScrollDown,
    scrollThumbStyle,
    handleSearchFocus,
    handleSearchBlur,
    handleSearchPointerdown,
    handleSearchSubmit,
    handleClearSearchInput,
    handleSearchKeydown,
    handleShowFeatured,
    handleSelectGame,
    handleExitOptions,
    handleSelectOption,
    handleRetryQuote,
    handleRetry,
    handleLogin,
    handleRecheckFeatures,
    handleLoadMoreGames,
  }
}
