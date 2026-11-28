<script setup lang="ts">
import { computed } from 'vue'

import type { SteamGiftStatus } from '@/types/gifts'
import type { GameOrderStatus } from '@/types/orders'
import { GAME_ORDER_STATUS_LABELS, STEAM_GIFT_STATUS_LABELS } from '@/utils/games'

const props = defineProps<{
  kind: 'order' | 'gift'
  status: GameOrderStatus | SteamGiftStatus
}>()

const label = computed(() => {
  if (props.kind === 'order') {
    return GAME_ORDER_STATUS_LABELS[props.status as GameOrderStatus] ?? props.status
  }
  return STEAM_GIFT_STATUS_LABELS[props.status as SteamGiftStatus] ?? props.status
})

type PillTone = 'pending' | 'active' | 'done' | 'muted' | 'failed'

const tone = computed<PillTone>(() => {
  if (props.kind === 'order') {
    switch (props.status) {
      case 'pending_payment':
        return 'pending'
      case 'paid':
        return 'active'
      case 'gifted':
        return 'done'
      case 'cancelled':
        return 'muted'
      default:
        return 'muted'
    }
  }
  switch (props.status) {
    case 'pending':
      return 'pending'
    case 'sent':
      return 'done'
    case 'failed':
      return 'failed'
    default:
      return 'muted'
  }
})
</script>

<template>
  <span class="sn-pill" :class="`is-${tone}`">{{ label }}</span>
</template>

<style scoped>
.sn-pill {
  display: inline-flex;
  flex: none;
  align-items: center;
  height: 24px;
  padding: 0 9px;
  border-radius: 999px;
  background: var(--sn-step-2, #232325);
  color: var(--sn-text-2, #a1a1a6);
  font-size: 12px;
  font-weight: var(--sn-w-body, 380);
  line-height: 1;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.sn-pill.is-pending {
  background: var(--sn-warn-soft, rgba(201, 162, 39, 0.14));
  color: var(--sn-warn, #c9a227);
}

.sn-pill.is-active {
  background: var(--sn-step-3, #2a2a2d);
  color: var(--sn-text, #ededed);
}

.sn-pill.is-done {
  background: var(--sn-success-soft, rgba(76, 195, 138, 0.12));
  color: var(--sn-success, #4cc38a);
}

.sn-pill.is-muted {
  background: var(--sn-step-1, #0f0f10);
  color: var(--sn-text-3, #85858b);
}

.sn-pill.is-failed {
  background: var(--sn-danger-soft, rgba(229, 72, 77, 0.14));
  color: var(--sn-danger-text, #f0a3a6);
}
</style>
