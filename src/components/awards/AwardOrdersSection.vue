<script setup lang="ts">
import { useId } from 'vue'

import type { AwardActionKind, AwardOrder } from '@/types/awards'

import AwardOrderItem from './AwardOrderItem.vue'

const props = defineProps<{
  orders: AwardOrder[]
  statusLine: string
  loaded: boolean
  locked: boolean
  actionBusy: { orderId: number; kind: AwardActionKind } | null
}>()

const emit = defineEmits<{
  pay: [order: AwardOrder]
  cancel: [order: AwardOrder]
  retry: [order: AwardOrder]
  unlock: []
}>()

const titleId = `${useId()}-orders-title`

function busyKindOf(orderId: number): AwardActionKind | null {
  const busy = props.actionBusy
  return busy && busy.orderId === orderId ? busy.kind : null
}
</script>

<template>
  <section class="sn-orders" :aria-labelledby="titleId">
    <header class="sn-orders-head">
      <h2 :id="titleId" class="sn-orders-title">我的奖励订单</h2>
      <span v-if="!props.locked" class="sn-orders-status">{{ props.statusLine }}</span>
    </header>

    <button
      v-if="props.locked"
      class="sn-orders-lock"
      type="button"
      @click="emit('unlock')"
    >
      {{ props.statusLine }}
    </button>

    <ul v-else-if="props.orders.length > 0" class="sn-orders-list">
      <AwardOrderItem
        v-for="order in props.orders"
        :key="order.id"
        :order="order"
        :busy-kind="busyKindOf(order.id)"
        :any-busy="props.actionBusy !== null"
        @pay="emit('pay', $event)"
        @cancel="emit('cancel', $event)"
        @retry="emit('retry', $event)"
      />
    </ul>

    <p v-else-if="props.loaded" class="sn-orders-empty">暂无订单。</p>
  </section>
</template>

<style scoped>
.sn-orders {
  margin-top: 40px;
}

.sn-orders-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 12px;
  margin-bottom: 14px;
}

.sn-orders-title {
  margin: 0;
  font-size: 15px;
  font-weight: var(--sn-w-medium, 460);
  color: var(--sn-text, #ededed);
}

.sn-orders-status {
  font-size: 12px;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-text-3, #85858b);
}

.sn-orders-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.sn-orders-lock {
  width: 100%;
  padding: 18px;
  border: 0;
  border-radius: 10px;
  background: var(--sn-step-1, #0f0f10);
  color: var(--sn-text-3, #85858b);
  font: inherit;
  font-size: 13px;
  font-weight: var(--sn-w-body, 380);
  text-align: center;
  cursor: pointer;
  transition:
    background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-orders-lock:hover {
  background: #151517;
  color: var(--sn-text-2, #a1a1a6);
}

.sn-orders-lock:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

.sn-orders-empty {
  margin: 0;
  padding: 16px 0;
  font-size: 12.5px;
  color: var(--sn-text-3, #85858b);
}
</style>
