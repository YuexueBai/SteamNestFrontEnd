import { computed, ref, watch } from 'vue'

export interface SmartImageProps {
  sources: readonly string[]
  fallbackText?: string
  ready?: boolean
  fit?: 'cover' | 'contain'
  alt?: string
}

/**
 * 多级回退媒体加载逻辑：
 * 按 `sources` 顺序尝试加载图片，失败自动降级下一项，全部失败后显示首字母占位；
 * `ready=false` 时等待清单就绪再触发首次加载，避免产生无版本号 + 有版本号的双次请求。
 */
export function useSmartImageLogic(props: Readonly<SmartImageProps>) {
  const deduplicatedSources = computed(() => {
    const uniqueUrls: string[] = []
    for (const rawSource of props.sources) {
      const normalizedUrl = (rawSource ?? '').trim()
      if (normalizedUrl && !uniqueUrls.includes(normalizedUrl)) {
        uniqueUrls.push(normalizedUrl)
      }
    }
    return uniqueUrls
  })

  const currentSourceIndex = ref(0)
  const isImageLoaded = ref(false)

  watch(
    () => deduplicatedSources.value.join('\n'),
    () => {
      currentSourceIndex.value = 0
      isImageLoaded.value = false
    },
  )

  const currentImageUrl = computed(() => {
    if (!props.ready) return ''
    return deduplicatedSources.value[currentSourceIndex.value] ?? ''
  })

  const fallbackInitial = computed(() => {
    const trimmedText = (props.fallbackText ?? '').trim()
    return trimmedText ? trimmedText.slice(0, 1).toUpperCase() : '?'
  })

  function handleImageLoad(): void {
    isImageLoaded.value = true
  }

  function handleImageError(): void {
    isImageLoaded.value = false
    currentSourceIndex.value += 1
  }

  return {
    isImageLoaded,
    currentImageUrl,
    fallbackInitial,
    handleImageLoad,
    handleImageError,
  }
}
