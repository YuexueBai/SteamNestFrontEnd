import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, useTemplateRef, watch } from 'vue'

import { useProgressiveList } from '@/composables/useProgressiveList'
import { useScrollCue } from '@/composables/useScrollCue'
import type { GameGiftQuote, GamePurchaseOption, GameStorePageOptions, GameSummary, ListStatus, ShopMode } from '@/types/games'
import type { GameOrder } from '@/types/orders'
import { safeImageUrl } from '@/utils/games'

const INITIAL_GAME_COUNT = 6
const GAME_BATCH_SIZE = 6
const GAME_SCROLL_THRESHOLD_PX = 240
const GAME_SCROLL_THROTTLE_MS = 200

export interface GameSelectionPanelProps {
  items: GameSummary[]; status: ListStatus; error: string; mode: ShopMode; query: string
  activeStorePage?: GameStorePageOptions | null; activeCoverUrl?: string | null; isInOptionsView?: boolean
  storePageStatus?: ListStatus; storePageError?: string; hydrationError?: string
  selectedOptionKey?: string | null; quote?: GameGiftQuote | null; quoteStatus?: ListStatus; quoteError?: string
  orders?: readonly GameOrder[]; recipientSteamId?: string | null; ownedAppIds?: ReadonlySet<number> | null
  embedded?: boolean; requiresAuth?: boolean; shopPending?: boolean; shopClosed?: boolean
}
export interface GameSelectionPanelEmits {
  (event: 'search', query: string): void; (event: 'show-featured'): void; (event: 'select', game: GameSummary): void
  (event: 'exit-options'): void; (event: 'select-option', option: GamePurchaseOption): void; (event: 'retry-quote'): void
  (event: 'retry-page'): void; (event: 'retry-hydration'): void
  (event: 'retry'): void; (event: 'login'): void; (event: 'recheck-features'): void
}

export function useGameSelectionPanelLogic(props: Readonly<GameSelectionPanelProps>, emit: GameSelectionPanelEmits) {
  const headingId = `${useId()}-game-select-title`
  const searchInput = ref('')
  const searchInputElement = useTemplateRef<HTMLInputElement>('searchInputElement')
  const hasSearchInput = computed(() => searchInput.value.length > 0)
  const isSearchKeyboardFocus = ref(false)
  let lastNavModality: 'pointer' | 'keyboard' = 'pointer'
  function handleWindowKeydown(event: KeyboardEvent): void { if (event.key === 'Tab') lastNavModality = 'keyboard' }
  function handleWindowPointerdown(): void { lastNavModality = 'pointer' }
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
  function handleSearchFocus(): void { isSearchKeyboardFocus.value = lastNavModality === 'keyboard' }
  function handleSearchBlur(): void { isSearchKeyboardFocus.value = false }
  function handleSearchPointerdown(): void {
    lastNavModality = 'pointer'
    isSearchKeyboardFocus.value = false
  }
  watch(() => [props.mode, props.query] as const, ([mode, query]) => {
    searchInput.value = mode === 'search' ? query : ''
  }, { immediate: true })

  const isLoading = computed(() => props.status === 'loading')
  const isInitialLoading = computed(() => isLoading.value && props.items.length === 0)
  const isEmptyError = computed(() => props.status === 'error' && props.items.length === 0)
  const isEmpty = computed(() => props.status === 'ready' && props.items.length === 0)
  const hasIncrementalError = computed(() => props.status === 'error' && props.items.length > 0)
  const emptyMessage = computed(() => (props.mode === 'search' ? '没有找到相关游戏。' : '暂无可赠送的游戏。'))
  const listItems = computed(() => props.items)
  const listResetKey = computed(() => `${props.mode}:${props.query}`)
  const scrollBodyElement = useTemplateRef<HTMLElement>('scrollBodyElement')
  const { overflowing: isScrollOverflowing, canScrollUp, canScrollDown, thumbStyle: scrollThumbStyle, update: updateScrollCue } = useScrollCue(scrollBodyElement)
  const { visibleItems: visibleGames, remainingCount: remainingGameCount, hasMore: hasMoreGames, loadMore: loadMoreGames } = useProgressiveList({
    items: listItems, container: scrollBodyElement, initialCount: INITIAL_GAME_COUNT, batchSize: GAME_BATCH_SIZE,
    thresholdPx: GAME_SCROLL_THRESHOLD_PX, throttleMs: GAME_SCROLL_THROTTLE_MS, resetKey: listResetKey, observeWindow: true,
  })
  const isResolvingUrl = computed(() => props.storePageStatus === 'loading' && !props.isInOptionsView)
  const optionsCoverUrl = computed(() => {
    const preferred = safeImageUrl(props.activeCoverUrl)
    if (preferred) return preferred
    const appId = props.activeStorePage?.app_id
    if (appId == null) return ''
    return safeImageUrl(props.items.find((item) => item.app_id === appId)?.image_url)
  })
  const savedListScrollTop = ref(0)
  const savedWindowScrollY = ref(0)
  const showBackToTop = ref(false)
  const showEndOfListHint = computed(() => !hasMoreGames.value && props.items.length > INITIAL_GAME_COUNT)
  function updateShowBackToTop(): void {
    if (typeof window === 'undefined') return
    showBackToTop.value = !props.isInOptionsView && window.scrollY > 360
  }
  function handleWindowScroll(): void { updateShowBackToTop() }
  function handleBackToTop(): void {
    if (typeof window === 'undefined') return
    const prefersReducedMotion = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' })
  }
  watch(() => [visibleGames.value.length, hasMoreGames.value] as const, async () => {
    await nextTick()
    updateScrollCue()
  })
  watch(() => [props.isInOptionsView, props.activeStorePage?.app_id] as const, async ([inOptions], [wasInOptions]) => {
    const el = scrollBodyElement.value
    if (inOptions && !wasInOptions && el) {
      savedListScrollTop.value = el.scrollTop
      if (typeof window !== 'undefined' && el.scrollHeight <= el.clientHeight + 1) {
        savedWindowScrollY.value = window.scrollY
        await nextTick()
        window.scrollTo({ top: 0, behavior: 'auto' })
      } else {
        await nextTick()
      }
      el.scrollTop = 0
    } else if (!inOptions && wasInOptions && el) {
      await nextTick()
      el.scrollTop = savedListScrollTop.value
      if (typeof window !== 'undefined' && el.scrollHeight <= el.clientHeight + 1) {
        window.scrollTo({ top: savedWindowScrollY.value, behavior: 'auto' })
      }
    } else await nextTick()
    updateScrollCue()
    updateShowBackToTop()
  })
  watch(listResetKey, async () => {
    savedListScrollTop.value = 0
    savedWindowScrollY.value = 0
    await nextTick()
    if (scrollBodyElement.value) scrollBodyElement.value.scrollTop = 0
    updateScrollCue()
  })
  onMounted(() => {
    if (typeof window === 'undefined') return
    window.addEventListener('scroll', handleWindowScroll, { passive: true })
    updateShowBackToTop()
  })
  onBeforeUnmount(() => {
    if (typeof window === 'undefined') return
    window.removeEventListener('scroll', handleWindowScroll)
  })

  function handleSearchSubmit(): void { emit('search', searchInput.value) }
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
      emit('show-featured')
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

  return {
    headingId, searchInput, hasSearchInput, isSearchKeyboardFocus, isInitialLoading, isResolvingUrl, optionsCoverUrl,
    isEmptyError, isEmpty, hasIncrementalError, emptyMessage, visibleGames, remainingGameCount, hasMoreGames,
    showEndOfListHint, showBackToTop, isScrollOverflowing, canScrollUp, canScrollDown, scrollThumbStyle,
    handleSearchFocus, handleSearchBlur,
    handleSearchPointerdown, handleSearchSubmit, handleClearSearchInput, handleSearchKeydown, handleShowFeatured,
    handleSelectGame: (game: GameSummary) => emit('select', game), handleExitOptions: () => emit('exit-options'),
    handleSelectOption: (option: GamePurchaseOption) => emit('select-option', option),
    handleRetryQuote: () => emit('retry-quote'), handleRetryPage: () => emit('retry-page'),
    handleRetryHydration: () => emit('retry-hydration'), handleRetry: () => emit('retry'),
    handleLogin: () => emit('login'), handleRecheckFeatures: () => emit('recheck-features'),
    handleLoadMoreGames: () => loadMoreGames(), handleBackToTop,
  }
}
