import { computed } from 'vue'

import type { GameOrderStatus } from '@/types/orders'
import { GAME_ORDER_STATUS_LABELS } from '@/utils/games'

export interface GiftStatusPillProps {
  status: GameOrderStatus
}
export type GiftStatusTone = 'pending' | 'active' | 'done' | 'muted'
const TONES: Partial<Record<GameOrderStatus, GiftStatusTone>> = {
  pending_payment: 'pending',
  refunding: 'pending',
  paid: 'active',
  gifted: 'done',
  cancelled: 'muted',
  refunded: 'muted',
}
export function useGiftStatusPillLogic(props: Readonly<GiftStatusPillProps>) {
  return {
    statusLabel: computed(() => GAME_ORDER_STATUS_LABELS[props.status] ?? props.status),
    statusTone: computed<GiftStatusTone>(() => TONES[props.status] ?? 'muted'),
  }
}