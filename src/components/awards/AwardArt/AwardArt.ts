import { computed, onMounted, ref } from 'vue'

import { useAwardAssetsStore } from '@/stores/awardAssets'
import { awardImageUrl } from '@/utils/awards'

export interface AwardArtProps {
  reactionid: string
  label: string
  animated?: boolean
  muted?: boolean
  /** 在保留图标固有色的前提下覆盖中性石墨灰蒙版，用于已赠送/已购态。 */
  veiled?: boolean
  size?: number
  /**
   * 外部控制的播放状态（如整张卡片悬停）。未传时退回图标自身悬停，
   * 避免影响确认弹窗等只用静态图的位置。
   */
  hovered?: boolean | null
}

/**
 * 荣誉图标（基于框架层 `SmartImage`）：
 * 等清单版本号就绪后加载，避免无版本号 + 有版本号双次请求；
 * 回退链：动态图（悬停）→ 带版本号静态图 → 无版本号静态图 → 首字母。
 */
export function useAwardArtLogic(props: Readonly<Required<AwardArtProps>>) {
  const awardAssetsStore = useAwardAssetsStore()
  const isSelfHovered = ref(false)
  const isPlaying = computed(() => props.hovered ?? isSelfHovered.value)

  onMounted(() => {
    void awardAssetsStore.ensureLoaded()
  })

  const imageSources = computed(() => {
    if (!props.reactionid) return []
    const iconVersion = awardAssetsStore.iconVersion
    const candidates: string[] = []
    if (props.animated && isPlaying.value) {
      candidates.push(awardImageUrl(props.reactionid, true, iconVersion))
    }
    candidates.push(awardImageUrl(props.reactionid, false, iconVersion))
    if (iconVersion) {
      candidates.push(awardImageUrl(props.reactionid, false, ''))
    }
    return candidates
  })

  const fallbackText = computed(() => props.label || '·')
  const isAssetsReady = computed(() => awardAssetsStore.loaded)
  const containerStyle = computed(() => ({ '--sn-art-box': `${props.size}px` }))

  function handleMouseEnter(): void {
    isSelfHovered.value = true
  }

  function handleMouseLeave(): void {
    isSelfHovered.value = false
  }

  return {
    imageSources,
    fallbackText,
    isAssetsReady,
    containerStyle,
    handleMouseEnter,
    handleMouseLeave,
  }
}
