import { computed, ref } from 'vue'

import type { AwardAvailability, AwardCatalogItem } from '@/types/awards'
import { awardTitle, formatPoints } from '@/utils/awards'

export interface AwardCardProps {
  award: AwardCatalogItem
  selected: boolean
  state?: AwardAvailability
}

export type AwardCardEmit = {
  toggle: [reactionid: string]
}

export function useAwardCardLogic(
  props: Readonly<Required<AwardCardProps>>,
  emit: (event: 'toggle', reactionid: string) => void,
) {
  const awardLabel = computed(() => awardTitle(props.award))
  // 悬停整张卡片即播放图标动态图；禁用态改为软禁用（aria-disabled），保留悬停预览动效。
  const isHovered = ref(false)
  const isDisabled = computed(() => props.state !== 'enabled')
  const isSelected = computed(() => props.selected && props.state === 'enabled')
  const isObtained = computed(() => props.state === 'obtained')
  const isGifted = computed(() => props.state === 'gifted')
  const isOrdered = computed(() => props.state === 'ordered')

  const unavailableReason = computed(() => {
    if (props.state === 'obtained') return '已获得'
    if (props.state === 'ordered') return '已下单'
    if (props.state === 'insufficient') return '点数不足'
    if (props.state === 'blocked') return '账号不可用'
    return ''
  })

  const formattedPoints = computed(() => formatPoints(props.award.points_cost))

  const cardAriaLabel = computed(() => {
    const reason = isGifted.value ? '已赠送' : unavailableReason.value
    const reasonSuffix = reason ? `，${reason}` : ''
    return `${awardLabel.value}，${props.award.points_cost} 点${reasonSuffix}`
  })

  function handleMouseEnter(): void {
    isHovered.value = true
  }

  function handleMouseLeave(): void {
    isHovered.value = false
  }

  function handleCardClick(): void {
    if (isDisabled.value) return
    emit('toggle', props.award.reactionid)
  }

  return {
    awardLabel,
    isHovered,
    isDisabled,
    isSelected,
    isObtained,
    isGifted,
    isOrdered,
    unavailableReason,
    formattedPoints,
    cardAriaLabel,
    handleMouseEnter,
    handleMouseLeave,
    handleCardClick,
  }
}
