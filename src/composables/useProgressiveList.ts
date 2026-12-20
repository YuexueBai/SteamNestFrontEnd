import { computed, getCurrentScope, nextTick, onScopeDispose, ref, watch, type ComputedRef, type Ref } from 'vue'

export interface UseProgressiveListOptions<T> {
  items: Readonly<Ref<readonly T[]>>
  container: Readonly<Ref<HTMLElement | null>>
  initialCount: number
  batchSize: number
  thresholdPx?: number
  throttleMs?: number
  resetKey?: Readonly<Ref<string>>
  ensureVisibleIndex?: Readonly<Ref<number>>
  observeWindow?: boolean
}
export interface ProgressiveListResult<T> {
  visibleItems: ComputedRef<readonly T[]>
  visibleCount: ComputedRef<number>
  totalCount: ComputedRef<number>
  remainingCount: ComputedRef<number>
  hasMore: ComputedRef<boolean>
  loadMore: (force?: boolean) => void
  reset: () => void
}
const MAX_AUTO_FILL_STEPS = 3
/** 列表分批渲染与下滑查看更多节流；高分辨率下容器未溢出时自动补足一批。 */
export function useProgressiveList<T>(options: UseProgressiveListOptions<T>): ProgressiveListResult<T> {
  const safeInitial = Math.max(1, Math.floor(options.initialCount))
  const safeBatch = Math.max(1, Math.floor(options.batchSize))
  const thresholdPx = Math.max(0, options.thresholdPx ?? 180)
  const throttleMs = Math.max(0, options.throttleMs ?? 200)
  const observeWindow = options.observeWindow ?? true
  const renderedLimit = ref(safeInitial)
  const totalCount = computed(() => options.items.value.length)
  const visibleCount = computed(() => Math.min(renderedLimit.value, totalCount.value))
  const visibleItems = computed<readonly T[]>(() => options.items.value.slice(0, visibleCount.value))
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
  function clearTimer(timer: ReturnType<typeof setTimeout> | null): null {
    if (timer !== null) clearTimeout(timer)
    return null
  }
  function clearTimers(): void {
    trailingTimer = clearTimer(trailingTimer)
    fillTimer = clearTimer(fillTimer)
  }
  function ensureIndexVisible(index: number): void {
    if (index < 0 || index < renderedLimit.value || totalCount.value === 0) return
    const target = safeInitial + Math.max(0, Math.ceil((index + 1 - safeInitial) / safeBatch)) * safeBatch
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
    if (scrollHeight > clientHeight + 1) return scrollHeight - (scrollTop + clientHeight) <= thresholdPx
    if (!observeWindow || typeof window === 'undefined') return false
    const rect = el.getBoundingClientRect()
    return rect.height > 0 && rect.bottom <= window.innerHeight + thresholdPx
  }
  function isUnderflowing(): boolean {
    const el = options.container.value
    if (!el || typeof window === 'undefined' || el.clientHeight <= 0 || el.scrollHeight > el.clientHeight + 1) return false
    const rect = el.getBoundingClientRect()
    if (rect.height <= 0 || rect.top >= window.innerHeight) return false
    const style = window.getComputedStyle(el)
    if (style.overflowY === 'auto' || style.overflowY === 'scroll') return rect.bottom <= window.innerHeight + 1
    // 移动端释放为整页原生滚动后容器不再内部溢出，按容器底边距视口底部的阈值补批，首屏才能自然延伸出屏外。
    return observeWindow && rect.bottom <= window.innerHeight + thresholdPx
  }
  function scheduleUnderflowCheck(): void {
    fillTimer = clearTimer(fillTimer)
    if (disposed || !hasMore.value || autoFillSteps >= MAX_AUTO_FILL_STEPS) return
    void nextTick().then(() => {
      if (disposed || !hasMore.value || !isUnderflowing()) return
      fillTimer = clearTimer(fillTimer)
      const elapsed = Date.now() - lastLoadAt
      const delay = lastLoadAt === 0 || elapsed >= throttleMs ? 0 : throttleMs - elapsed
      fillTimer = setTimeout(() => {
        fillTimer = null
        if (disposed || !hasMore.value || autoFillSteps >= MAX_AUTO_FILL_STEPS || !isUnderflowing()) return
        autoFillSteps += 1
        appendBatch()
        scheduleUnderflowCheck()
      }, delay)
    })
  }
  function requestBatch(requireNearBottom: boolean): void {
    if (disposed || !hasMore.value) return
    if (requireNearBottom && !isNearBottom()) return
    const elapsed = Date.now() - lastLoadAt
    if (lastLoadAt === 0 || elapsed >= throttleMs) {
      trailingTimer = clearTimer(trailingTimer)
      appendBatch()
      return
    }
    if (trailingTimer !== null) return
    trailingTimer = setTimeout(() => {
      trailingTimer = null
      if (disposed || !hasMore.value) return
      if (!requireNearBottom || isNearBottom()) appendBatch()
    }, throttleMs - elapsed)
  }
  function checkAndLoadThrottled(): void { requestBatch(true) }
  function loadMore(force = false): void {
    if (force) {
      if (disposed || !hasMore.value) return
      trailingTimer = clearTimer(trailingTimer)
      appendBatch()
      return
    }
    requestBatch(false)
  }
  function reset(): void {
    clearTimers()
    lastLoadAt = 0
    autoFillSteps = 0
    renderedLimit.value = safeInitial
    const el = options.container.value
    if (el) el.scrollTop = 0
    if (options.ensureVisibleIndex) ensureIndexVisible(options.ensureVisibleIndex.value)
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
  watch(options.container, attachContainer, { immediate: true, flush: 'post' })
  if (options.resetKey) watch(options.resetKey, reset)
  if (options.ensureVisibleIndex) {
    watch([options.ensureVisibleIndex, totalCount], ([index]) => ensureIndexVisible(index), { immediate: true })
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
  return { visibleItems, visibleCount, totalCount, remainingCount, hasMore, loadMore, reset }
}