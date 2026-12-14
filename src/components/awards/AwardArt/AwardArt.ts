import { computed, onMounted, ref } from 'vue'

import { useAwardAssetsStore } from '@/stores/awardAssets'
import { awardImageUrl } from '@/utils/awards'

export interface AwardArtProps {
  reactionid: string
  label: string
  animated?: boolean
  muted?: boolean
  veiled?: boolean
  size?: number
  hovered?: boolean | null
}
/**
 * 荣誉图标（基于框架层 SmartImage）：清单版本就绪后加载，回退链为动态图 → 带版本静态图 → 首字母。
 */
export function useAwardArtLogic(props: Readonly<Required<AwardArtProps>>) {
  const awardAssetsStore = useAwardAssetsStore()
  const isSelfHovered = ref(false)
  const isPlaying = computed(() => props.hovered ?? isSelfHovered.value)
  onMounted(() => void awardAssetsStore.ensureLoaded())
  const imageSources = computed(() => {
    if (!props.reactionid) return []
    const iconVersion = awardAssetsStore.iconVersion
    const candidates: string[] = []
    if (props.animated && isPlaying.value) candidates.push(awardImageUrl(props.reactionid, true, iconVersion))
    candidates.push(awardImageUrl(props.reactionid, false, iconVersion))
    if (iconVersion) candidates.push(awardImageUrl(props.reactionid, false, ''))
    return candidates
  })
  return {
    imageSources,
    fallbackText: computed(() => props.label || '·'),
    isAssetsReady: computed(() => awardAssetsStore.loaded),
    containerStyle: computed(() => ({ '--sn-art-box': `${props.size}px` })),
    handleMouseEnter: () => {
      isSelfHovered.value = true
    },
    handleMouseLeave: () => {
      isSelfHovered.value = false
    },
  }
}