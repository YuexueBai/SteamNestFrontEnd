import { computed } from 'vue'

import type { GameOrderStatus } from '@/types/orders'
import { GAME_ORDER_STATUS_LABELS } from '@/utils/games'

export interface GiftStatusPillProps {
  status: GameOrderStatus
}

export type GiftStatusTone = 'pending' | 'active' | 'done' | 'muted'

export function useGiftStatusPillLogic(props: Readonly<GiftStatusPillProps>) {
  const statusLabel = computed(() => GAME_ORDER_STATUS_LABELS[props.status] ?? props.status)

  const statusTone = computed<GiftStatusTone>(() => {
    switch (props.status) {
      case 'pending_payment':
      case 'refunding':
        return 'pending'
      case 'paid':
        return 'active'
      case 'gifted':
        return 'done'
      case 'cancelled':
      case 'refunded':
        return 'muted'
      default:
        return 'muted'
    }
  })

  return {
    statusLabel,
    statusTone,
  }
}
