import { computed, ref } from 'vue'

import type { AwardAvailability, AwardCatalogItem } from '@/types/awards'
import { awardTitle, formatPoints } from '@/utils/awards'

export interface AwardCardProps {
  award: AwardCatalogItem
  selected: boolean
  state?: AwardAvailability
}
export type AwardCardEmit = { toggle: [reactionid: string] }
const UNAVAILABLE_REASONS: Partial<Record<AwardAvailability, string>> = {
  obtained: '已获得',
  ordered: '已下单',
  insufficient: '点数不足',
  blocked: '账号不可用',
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
  const isGifted = computed(() => props.state === 'gifted')
  const isOrdered = computed(() => props.state === 'ordered')
  const unavailableReason = computed(() => UNAVAILABLE_REASONS[props.state] ?? '')
  const cardAriaLabel = computed(() => {
    const reason = isGifted.value ? '已赠送' : unavailableReason.value
    return `${awardLabel.value}，${props.award.points_cost} 点${reason ? `，${reason}` : ''}`
  })
  return {
    awardLabel, isHovered, isDisabled, isSelected, isObtained: computed(() => props.state === 'obtained'),
    isGifted, isOrdered, unavailableReason, formattedPoints: computed(() => formatPoints(props.award.points_cost)),
    cardAriaLabel,
    handleMouseEnter: () => {
      isHovered.value = true
    },
    handleMouseLeave: () => {
      isHovered.value = false
    },
    handleCardClick: () => {
      if (!isDisabled.value) emit('toggle', props.award.reactionid)
    },
  }
}