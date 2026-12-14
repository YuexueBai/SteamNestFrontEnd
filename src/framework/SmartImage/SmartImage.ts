import { computed, ref, watch } from 'vue'

export interface SmartImageProps {
  sources: readonly string[]
  fallbackText?: string
  placeholder?: 'initial' | 'loader'
  ready?: boolean
  fit?: 'cover' | 'contain'
  alt?: string
}
/**
 * 多级回退媒体加载：按顺序尝试候选图，全部失败后回落首字母；
 * 候选图在后台预加载，就绪前保留当前已展示图片，避免切换瞬间回落占位。
 */
export function useSmartImageLogic(props: Readonly<SmartImageProps>) {
  const deduplicatedSources = computed(() => {
    const uniqueUrls: string[] = []
    for (const rawSource of props.sources) {
      const normalizedUrl = (rawSource ?? '').trim()
      if (normalizedUrl && !uniqueUrls.includes(normalizedUrl)) uniqueUrls.push(normalizedUrl)
    }
    return uniqueUrls
  })
  const displayedUrl = ref('')
  const pendingUrl = ref('')
  const attemptIndex = ref(0)
  function attemptNextSource(): void {
    pendingUrl.value = ''
    if (!props.ready) return
    const sourceList = deduplicatedSources.value
    while (attemptIndex.value < sourceList.length) {
      const candidateUrl = sourceList[attemptIndex.value]
      if (candidateUrl === displayedUrl.value) return
      pendingUrl.value = candidateUrl
      return
    }
  }
  watch(
    () => [deduplicatedSources.value.join('\n'), props.ready] as const,
    () => {
      attemptIndex.value = 0
      if (!deduplicatedSources.value.length) {
        displayedUrl.value = ''
        pendingUrl.value = ''
        return
      }
      attemptNextSource()
    },
    { immediate: true },
  )
  const fallbackInitial = computed(() => {
    const trimmedText = (props.fallbackText ?? '').trim()
    return trimmedText ? trimmedText.slice(0, 1).toUpperCase() : '?'
  })
  const isAwaitingImage = computed(() => {
    if (displayedUrl.value) return false
    if (pendingUrl.value) return true
    return !props.ready && deduplicatedSources.value.length > 0
  })
  const showLoaderPlaceholder = computed(() => props.placeholder === 'loader' && isAwaitingImage.value)
  function readEventSource(event: Event): string { return (event.currentTarget as HTMLImageElement | null)?.getAttribute('src') ?? '' }
  function handleImageLoad(event: Event): void {
    // 丢弃已被替换的候选图迟到的 load 事件，避免展示错误的图片。
    if (!pendingUrl.value || readEventSource(event) !== pendingUrl.value) return
    displayedUrl.value = pendingUrl.value
    pendingUrl.value = ''
  }
  function handleImageError(event: Event): void {
    if (readEventSource(event) !== pendingUrl.value) return
    pendingUrl.value = ''
    attemptIndex.value += 1
    attemptNextSource()
  }
  return { displayedUrl, pendingUrl, fallbackInitial, showLoaderPlaceholder, handleImageLoad, handleImageError }
}