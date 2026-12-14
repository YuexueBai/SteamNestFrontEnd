import { computed } from 'vue'

import type { OrderDetailRow } from '@/composables/useOrderItemShell'

export interface OrderItemShellProps {
  baseClass: string
  expanded: boolean
  detailId: string
  rows?: readonly OrderDetailRow[]
}
export function useOrderItemShellViewLogic(props: Readonly<OrderItemShellProps>) {
  const rootClass = computed(() => [
    props.baseClass,
    { [`${props.baseClass}--expanded`]: props.expanded },
  ])
  return { rootClass }
}