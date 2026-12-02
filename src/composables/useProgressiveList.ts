import {
  computed,
  getCurrentScope,
  nextTick,
  onScopeDispose,
  ref,
  watch,
  type ComputedRef,
  type Ref,
} from 'vue'

export interface UseProgressiveListOptions<T> {
  /** 全量列表来源（前端本地切片渲染，不改动接口请求）。 */
  items: Readonly<Ref<readonly T[]>>
  /** 内部滚动容器 ref。 */
  container: Readonly<Ref<HTMLElement | null>>
  /** 首屏渲染条数。 */
  initialCount: number
  /** 每次下滑触底追加的条数。 */
  batchSize: number
  /** 距离底部多少像素触发追加（默认 180px）。 */
  thresholdPx?: number
  /** 滚动查看更多的节流间隔（ms，默认 200ms）。 */
  throttleMs?: number
  /** 数据源语义切换键（例如推荐/搜索切换）；变化时重置首屏条数并回到顶部。 */
  resetKey?: Readonly<Ref<string>>
  /** 必须保持可见的项索引（如当前已选项在靠后位置时自动展开至覆盖该项）。 */
  ensureVisibleIndex?: Readonly<Ref<number>>
  /** 容器在文档流未内滚（如移动端 <1200px）时，是否监听 window 滚动触底（默认 true）。 */
  observeWindow?: boolean
}

export interface ProgressiveListResult<T> {
  /** 当前已渲染的列表切片。 */
  visibleItems: ComputedRef<readonly T[]>
  /** 当前已渲染条数。 */
  visibleCount: ComputedRef<number>
  /** 总条数。 */
  totalCount: ComputedRef<number>
  /** 尚未渲染的剩余条数。 */
  remainingCount: ComputedRef<number>
  /** 是否还有更多可渲染项。 */
  hasMore: ComputedRef<boolean>
  /** 加载下一批（默认受节流窗口约束，避免连点或高频触发一次性渲染全量）。 */
  loadMore: (force?: boolean) => void
  /** 重置为首屏条数。 */
  reset: () => void
}

const MAX_AUTO_FILL_STEPS = 3

/**
 * 列表分批渲染与下滑查看更多节流：
 * - 首屏只挂载首批卡片/行，降低初始 DOM 与图片并发加载压力；
 * - 下滑接近底部时按 leading + trailing 节流分批追加，避免高频滚动一次展开全量；
 * - 兼容桌面端容器内滚与移动端文档流滚动，并自动保证选中项可见。
 */
export function useProgressiveList<T>(
  options: UseProgressiveListOptions<T>,
): ProgressiveListResult<T> {
  const safeInitial = Math.max(1, Math.floor(options.initialCount))
  const safeBatch = Math.max(1, Math.floor(options.batchSize))
  const thresholdPx = Math.max(0, options.thresholdPx ?? 180)
  const throttleMs = Math.max(0, options.throttleMs ?? 200)
  const observeWindow = options.observeWindow ?? true

  const renderedLimit = ref(safeInitial)

  const totalCount = computed(() => options.items.value.length)
  const visibleCount = computed(() => Math.min(renderedLimit.value, totalCount.value))
  const visibleItems = computed<readonly T[]>(() =>
    options.items.value.slice(0, visibleCount.value),
  )
  const remainingCount = computed(() => Math.max(0, totalCount.value - visibleCount.value))
  const hasMore = computed(() => remainingCount.value > 0)

  let disposed = false
  let lastLoadAt = 0
  let trailingTimer: ReturnType<typeof setTimeout> | null = null
  let fillTimer: ReturnType<typeof setTimeout> | null = null
  let autoFillSteps = 0
  let listeningContainer: HTMLElement | null = null
  let resizeObserver: ResizeObserver | null = null
  let windowBound = false

  function clearTrailingTimer(): void {
    if (trailingTimer !== null) {
      clearTimeout(trailingTimer)
      trailingTimer = null
    }
  }

  function clearFillTimer(): void {
    if (fillTimer !== null) {
      clearTimeout(fillTimer)
      fillTimer = null
    }
  }

  function clearTimers(): void {
    clearTrailingTimer()
    clearFillTimer()
  }

  function ensureIndexVisible(index: number): void {
    if (index < 0 || index < renderedLimit.value || totalCount.value === 0) return
    const extraBatches = Math.ceil((index + 1 - safeInitial) / safeBatch)
    const target = safeInitial + Math.max(0, extraBatches) * safeBatch
    renderedLimit.value = Math.min(totalCount.value, Math.max(renderedLimit.value, target))
  }

  function appendBatch(): boolean {
    if (disposed || !hasMore.value) return false
    renderedLimit.value = Math.min(totalCount.value, renderedLimit.value + safeBatch)
    lastLoadAt = Date.now()
    return true
  }

  function isNearBottom(): boolean {
    const el = options.container.value
    if (!el) return false

    const { scrollTop, scrollHeight, clientHeight } = el
    if (scrollHeight > clientHeight + 1) {
      return scrollHeight - (scrollTop + clientHeight) <= thresholdPx
    }

    if (observeWindow && typeof window !== 'undefined') {
      const rect = el.getBoundingClientRect()
      if (rect.height <= 0) return false
      return rect.bottom <= window.innerHeight + thresholdPx
    }

    return false
  }

  /**
   * 仅当容器具备固定高度内滚能力、尚未产生滚动条且底部完全落在视口内时，
   * 按节流节奏补足到可滚动状态，避免高分辨率屏上无法通过滚动触发加载。
   */
  function isUnderflowing(): boolean {
    const el = options.container.value
    if (!el || typeof window === 'undefined') return false
    if (el.clientHeight <= 0 || el.scrollHeight > el.clientHeight + 1) return false

    const style = window.getComputedStyle(el)
    if (style.overflowY !== 'auto' && style.overflowY !== 'scroll') return false

    const rect = el.getBoundingClientRect()
    return rect.height > 0 && rect.top < window.innerHeight && rect.bottom <= window.innerHeight + 1
  }

  function scheduleUnderflowCheck(): void {
    clearFillTimer()
    if (disposed || !hasMore.value || autoFillSteps >= MAX_AUTO_FILL_STEPS) return

    void nextTick(() => {
      if (disposed || !hasMore.value || !isUnderflowing()) return
      clearFillTimer()
      const elapsed = Date.now() - lastLoadAt
      const delay = lastLoadAt === 0 || elapsed >= throttleMs ? 0 : throttleMs - elapsed
      fillTimer = setTimeout(() => {
        fillTimer = null
        if (disposed || !hasMore.value || autoFillSteps >= MAX_AUTO_FILL_STEPS) return
        if (!isUnderflowing()) return
        autoFillSteps += 1
        appendBatch()
        scheduleUnderflowCheck()
      }, delay)
    })
  }

  function checkAndLoadThrottled(): void {
    if (disposed || !hasMore.value) return
    if (!isNearBottom()) return

    const now = Date.now()
    const elapsed = now - lastLoadAt

    if (lastLoadAt === 0 || elapsed >= throttleMs) {
      clearTrailingTimer()
      appendBatch()
      return
    }

    if (trailingTimer !== null) return
    trailingTimer = setTimeout(() => {
      trailingTimer = null
      if (disposed || !hasMore.value) return
      if (isNearBottom()) {
        appendBatch()
      }
    }, throttleMs - elapsed)
  }

  function loadMore(force = false): void {
    if (disposed || !hasMore.value) return
    if (force) {
      clearTrailingTimer()
      appendBatch()
      return
    }

    const now = Date.now()
    const elapsed = now - lastLoadAt
    if (lastLoadAt === 0 || elapsed >= throttleMs) {
      clearTrailingTimer()
      appendBatch()
      return
    }

    if (trailingTimer !== null) return
    trailingTimer = setTimeout(() => {
      trailingTimer = null
      appendBatch()
    }, throttleMs - elapsed)
  }

  function reset(): void {
    clearTimers()
    lastLoadAt = 0
    autoFillSteps = 0
    renderedLimit.value = safeInitial
    const el = options.container.value
    if (el) el.scrollTop = 0
    if (options.ensureVisibleIndex) {
      ensureIndexVisible(options.ensureVisibleIndex.value)
    }
    scheduleUnderflowCheck()
  }

  function detachContainer(): void {
    listeningContainer?.removeEventListener('scroll', checkAndLoadThrottled)
    listeningContainer = null
    resizeObserver?.disconnect()
    resizeObserver = null
  }

  function attachContainer(el: HTMLElement | null): void {
    detachContainer()
    if (!el || disposed) return

    listeningContainer = el
    el.addEventListener('scroll', checkAndLoadThrottled, { passive: true })

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        autoFillSteps = 0
        scheduleUnderflowCheck()
      })
      resizeObserver.observe(el)
    }

    autoFillSteps = 0
    scheduleUnderflowCheck()
  }

  function attachWindow(): void {
    if (!observeWindow || windowBound || typeof window === 'undefined') return
    window.addEventListener('scroll', checkAndLoadThrottled, { passive: true })
    windowBound = true
  }

  function detachWindow(): void {
    if (!windowBound || typeof window === 'undefined') return
    window.removeEventListener('scroll', checkAndLoadThrottled)
    windowBound = false
  }

  attachWindow()

  watch(
    options.container,
    (el) => {
      attachContainer(el)
    },
    { immediate: true, flush: 'post' },
  )

  if (options.resetKey) {
    watch(options.resetKey, () => {
      reset()
    })
  }

  if (options.ensureVisibleIndex) {
    watch(
      [options.ensureVisibleIndex, totalCount],
      ([index]) => {
        ensureIndexVisible(index)
      },
      { immediate: true },
    )
  }

  watch(totalCount, (nextTotal, previousTotal) => {
    if (nextTotal === 0) {
      clearTimers()
      lastLoadAt = 0
      autoFillSteps = 0
      renderedLimit.value = safeInitial
      return
    }
    if (previousTotal === 0 || nextTotal > visibleCount.value) {
      autoFillSteps = 0
      scheduleUnderflowCheck()
    }
  })

  if (getCurrentScope()) {
    onScopeDispose(() => {
      disposed = true
      clearTimers()
      detachContainer()
      detachWindow()
    })
  }

  return {
    visibleItems,
    visibleCount,
    totalCount,
    remainingCount,
    hasMore,
    loadMore,
    reset,
  }
}
