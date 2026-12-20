import { computed, nextTick, useTemplateRef, watch } from 'vue'

import { useScrollCue } from '@/composables/useScrollCue'
import type { AwardAvailability, AwardCatalogItem } from '@/types/awards'

export interface AwardsSelectionPanelProps {
  awards: AwardCatalogItem[]
  selectedIds: Set<string>
  awardStates: Record<string, AwardAvailability>
  addableCount: number
  loading?: boolean
  hideToolbar?: boolean
}
export type AwardsSelectionPanelEmit = {
  toggle: [reactionid: string]
  'select-all': []
  clear: []
}
type AwardsSelectionPanelEmitFn = {
  (event: 'toggle', reactionid: string): void
  (event: 'select-all'): void
  (event: 'clear'): void
}
export function useAwardsSelectionPanelLogic(
  props: Readonly<AwardsSelectionPanelProps>,
  emit: AwardsSelectionPanelEmitFn,
) {
  const scrollContainerRef = useTemplateRef<HTMLElement>('scrollContainerRef')
  const { overflowing, canScrollUp, canScrollDown, thumbStyle, update } = useScrollCue(scrollContainerRef)
  // 单选按钮双向：完全没选中时是「全选」，有选中时是「清空」。
  const hasSelection = computed(() => props.selectedIds.size > 0)
  const toggleActionLabel = computed(() => (hasSelection.value ? '清空' : '全选'))
  const isToggleActionDisabled = computed(() => !hasSelection.value && props.addableCount === 0)
  const isInitialLoading = computed(() => Boolean(props.loading) && props.awards.length === 0)
  const orderedAwards = computed(() => {
    const regular: AwardCatalogItem[] = []
    const gifted: AwardCatalogItem[] = []
    for (const award of props.awards) {
      if (getAwardState(award.reactionid) === 'gifted') gifted.push(award)
      else regular.push(award)
    }
    return gifted.length > 0 ? [...regular, ...gifted] : props.awards
  })
  function getAwardState(reactionid: string): AwardAvailability { return props.awardStates[reactionid] ?? 'enabled' }
  watch(() => props.awards.length, async () => {
    await nextTick()
    update()
  })
  return {
    overflowing, canScrollUp, canScrollDown, thumbStyle, toggleActionLabel, isToggleActionDisabled,
    isInitialLoading, orderedAwards, getAwardState, handleToggleAll: () => (hasSelection.value ? emit('clear') : emit('select-all')),
    handleToggleAward: (reactionid: string) => emit('toggle', reactionid),
  }
}