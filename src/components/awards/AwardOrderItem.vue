<script setup lang="ts">
import { computed } from 'vue'

import type { AwardActionKind, AwardOrder } from '@/types/awards'
import {
  AWARD_ITEM_STATUS_LABELS,
  AWARD_ORDER_STATUS_LABELS,
  formatDateTime,
  formatPoints,
  orderErrorText,
  orderItemErrorText,
  orderPriceText,
} from '@/utils/awards'

const props = defineProps<{
  order: AwardOrder
  busyKind: AwardActionKind | null
  anyBusy: boolean
}>()

const emit = defineEmits<{
  pay: [order: AwardOrder]
  cancel: [order: AwardOrder]
  retry: [order: AwardOrder]
}>()

const statusLabel = computed(
  () => AWARD_ORDER_STATUS_LABELS[props.order.status] || props.order.status,
)
const targetName = computed(
  () => props.order.target_personaname || props.order.target_steam_id,
)
const providerName = computed(
  () => props.order.provider_nickname || props.order.provider_steam_id,
)
const createdAt = computed(() => formatDateTime(props.order.created_at))
const busy = computed(() => props.busyKind !== null || props.anyBusy)
</script>

<template>
  <li class="sn-order-card">
    <header class="sn-order-head">
      <strong class="sn-order-target">{{ targetName }}</strong>
      <span class="sn-order-status" :class="`is-${props.order.status}`">{{ statusLabel }}</span>
    </header>

    <div class="sn-order-meta">
      <span>{{ orderPriceText(props.order) }} · {{ formatPoints(props.order.required_points) }} 点</span>
      <span>
        服务账号 {{ providerName }}<template v-if="createdAt"> · {{ createdAt }}</template>
      </span>
    </div>

    <ul v-if="props.order.items.length > 0" class="sn-order-items">
      <li
        v-for="item in props.order.items"
        :key="item.id"
        class="sn-order-item"
        :class="{ 'is-failed': item.status === 'failed' }"
      >
        {{ item.title || `社区奖励 ${item.reactionid}` }} · {{ formatPoints(item.points_cost) }} 点 ·
        {{ AWARD_ITEM_STATUS_LABELS[item.status] || item.status }}
        <template v-if="orderItemErrorText(item.error)">· {{ orderItemErrorText(item.error) }}</template>
      </li>
    </ul>

    <p v-if="orderErrorText(props.order.error)" class="sn-order-error">
      {{ orderErrorText(props.order.error) }}
    </p>

    <div v-if="props.order.status === 'pending_payment'" class="sn-order-actions">
      <button class="sn-order-btn is-paper" type="button" :disabled="busy" @click="emit('pay', props.order)">
        {{ props.busyKind === 'pay' ? '支付中…' : '支付' }}
      </button>
      <button class="sn-order-btn is-secondary" type="button" :disabled="busy" @click="emit('cancel', props.order)">
        {{ props.busyKind === 'cancel' ? '取消中…' : '取消订单' }}
      </button>
    </div>

    <div
      v-else-if="['paid', 'partially_delivered', 'failed'].includes(props.order.status)"
      class="sn-order-actions"
    >
      <button class="sn-order-btn is-paper" type="button" :disabled="busy" @click="emit('retry', props.order)">
        {{ props.busyKind === 'retry' ? '交付中…' : '重试交付' }}
      </button>
    </div>
  </li>
</template>

<style scoped>
.sn-order-card {
  box-sizing: border-box;
  padding: 14px;
  border-radius: 9px;
  background: var(--sn-step-1, #0f0f10);
}

.sn-order-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.sn-order-target {
  font-size: 13px;
  font-weight: var(--sn-w-medium, 460);
  color: var(--sn-text, #ededed);
  overflow-wrap: anywhere;
}

.sn-order-status {
  flex: none;
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 9px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: var(--sn-w-body, 380);
  background: var(--sn-step-2, #232325);
  color: var(--sn-text-2, #a1a1a6);
}

.sn-order-status.is-pending_payment,
.sn-order-status.is-partially_delivered {
  background: var(--sn-warn-soft, rgba(201, 162, 39, 0.14));
  color: var(--sn-warn, #c9a227);
}

.sn-order-status.is-delivered {
  background: var(--sn-success-soft, rgba(76, 195, 138, 0.12));
  color: var(--sn-success, #4cc38a);
}

.sn-order-status.is-failed,
.sn-order-status.is-cancelled {
  background: var(--sn-danger-soft, rgba(229, 72, 77, 0.14));
  color: var(--sn-danger-text, #f0a3a6);
}

.sn-order-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--sn-text-3, #85858b);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.sn-order-items {
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.sn-order-item {
  font-size: 12px;
  line-height: 1.55;
  color: var(--sn-text-3, #85858b);
  overflow-wrap: anywhere;
}

.sn-order-item.is-failed {
  color: var(--sn-danger-text, #f0a3a6);
}

.sn-order-error {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--sn-danger-text, #f0a3a6);
}

.sn-order-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.sn-order-btn {
  height: 32px;
  padding: 0 12px;
  border: 0;
  border-radius: 8px;
  font: inherit;
  font-size: 12px;
  font-weight: var(--sn-w-medium, 460);
  cursor: pointer;
  transition: background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-order-btn.is-paper {
  background: var(--sn-paper, #ededed);
  color: var(--sn-paper-ink, #101011);
}

.sn-order-btn.is-paper:hover:not(:disabled) {
  background: var(--sn-paper-hover, #f7f7f7);
}

.sn-order-btn.is-secondary {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
}

.sn-order-btn.is-secondary:hover:not(:disabled) {
  background: var(--sn-step-4, #333336);
}

.sn-order-btn:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

.sn-order-btn:disabled {
  background: #2e2e31;
  color: #8e8e93;
  cursor: progress;
}
</style>
