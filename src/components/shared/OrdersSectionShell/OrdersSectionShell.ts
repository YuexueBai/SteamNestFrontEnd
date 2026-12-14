import { useTemplateRef } from 'vue'

import { useScrollCue } from '@/composables/useScrollCue'

export interface OrdersSectionShellProps {
  baseClass: string
  title: string
  titleId?: string
  ariaLabel?: string
  statusText?: string
  statusSuffix?: 'status' | 'count'
  loading?: boolean
  showRefresh?: boolean
  locked?: boolean
  lockedText?: string
  columns?: readonly string[]
  hasItems: boolean
}
export function useOrdersSectionShellLogic() {
  const scrollBodyElement = useTemplateRef<HTMLElement>('scrollBody')
  const {
    overflowing: isScrollOverflowing,
    canScrollUp,
    canScrollDown,
    thumbStyle: scrollThumbStyle,
  } = useScrollCue(scrollBodyElement)
  return { isScrollOverflowing, canScrollUp, canScrollDown, scrollThumbStyle }
}