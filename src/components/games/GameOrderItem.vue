<script setup lang="ts">
import { computed } from 'vue'

import type { GameOrder, GameOrderActionKind } from '@/types/orders'
import { formatGameDateTime, gameOrderPriceText, orderErrorText } from '@/utils/games'

import GiftStatusPill from './GiftStatusPill.vue'

const props = defineProps<{
  order: GameOrder
  busyKind: GameOrderActionKind | null
  anyBusy: boolean
}>()

const emit = defineEmits<{
  pay: [order: GameOrder]
  cancel: [order: GameOrder]
  retry: [order: GameOrder]
}>()

const created = computed(() => formatGameDateTime(props.order.created_at))
const expires = computed(() => formatGameDateTime(props.order.expires_at))
const price = computed(() => gameOrderPriceText(props.order))
const errorText = computed(() => orderErrorText(props.order.error))
const busy = computed(() => props.busyKind !== null || props.anyBusy)
const showActions = computed(
  () => props.order.status === 'pending_payment' || props.order.status === 'paid',
)
</script>

<template>
  <li class="sn-order-card">
    <div class="sn-order-main">
      <div class="sn-order-head">
        <strong class="sn-order-name">{{ props.order.game_name }}</strong>
        <GiftStatusPill kind="order" :status="props.order.status" />
      </div>

      <div class="sn-order-meta">
        <span>{{ price }} · {{ props.order.recipient_steam_id }}</span>
        <span v-if="created">{{ created }}</span>
      </div>

      <p v-if="props.order.status === 'pending_payment' && expires" class="sn-order-line">
        请在 {{ expires }} 前支付。
      </p>

      <p v-if="props.order.message" class="sn-order-line">留言：{{ props.order.message }}</p>

      <p v-if="errorText" class="sn-order-error" role="alert">
        <span class="sn-alert-mark" aria-hidden="true">!</span>
        <span>{{ errorText }}</span>
      </p>
    </div>

    <div v-if="showActions" class="sn-order-actions">
      <template v-if="props.order.status === 'pending_payment'">
        <button
          class="sn-order-btn is-paper"
          type="button"
          :disabled="busy"
          :aria-busy="props.busyKind === 'pay'"
          @click="emit('pay', props.order)"
        >
          {{ props.busyKind === 'pay' ? '支付中…' : '支付' }}
        </button>
        <button
          class="sn-order-btn is-secondary"
          type="button"
          :disabled="busy"
          :aria-busy="props.busyKind === 'cancel'"
          @click="emit('cancel', props.order)"
        >
          {{ props.busyKind === 'cancel' ? '取消中…' : '取消订单' }}
        </button>
      </template>

      <button
        v-else
        class="sn-order-btn is-paper"
        type="button"
        :disabled="busy"
        :aria-busy="props.busyKind === 'retry'"
        @click="emit('retry', props.order)"
      >
        {{ props.busyKind === 'retry' ? '赠送中…' : '重试赠送' }}
      </button>
    </div>
  </li>
</template>

<style scoped>
.sn-order-card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  padding: 14px;
  border-radius: 10px;
  background: var(--sn-step-1, #0f0f10);
  color: var(--sn-text, #ededed);
  font-family: var(--sn-font, "Inter", "Segoe UI", "PingFang SC", system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
}

.sn-order-card,
.sn-order-card * {
  box-sizing: border-box;
}

.sn-order-main {
  flex: 1;
  min-width: 0;
}

.sn-order-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.sn-order-name {
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--sn-text, #ededed);
  font-size: 14px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1.35;
}

.sn-order-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 4px;
  color: var(--sn-text-3, #85858b);
  font-size: 12px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}

.sn-order-line {
  margin: 6px 0 0;
  color: var(--sn-text-2, #a1a1a6);
  font-size: 12px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}

.sn-order-error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 6px 0 0;
  color: var(--sn-danger-text, #f0a3a6);
  font-size: 12px;
  line-height: 1.5;
}

.sn-alert-mark {
  display: grid;
  flex: none;
  place-items: center;
  width: 14px;
  height: 14px;
  margin-top: 1px;
  border: 1px solid currentColor;
  border-radius: 3px;
  font-family: var(--sn-mono, ui-monospace, Consolas, monospace);
  font-size: 9px;
  font-weight: 600;
  line-height: 1;
}

.sn-order-actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.sn-order-btn {
  height: 30px;
  padding: 0 11px;
  border: 0;
  border-radius: 8px;
  font: inherit;
  font-size: 12px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1;
  white-space: nowrap;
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
  background: var(--sn-step-2, #232325);
  color: var(--sn-text-3, #85858b);
  cursor: not-allowed;
}

@media (max-width: 760px) {
  .sn-order-card {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
  }

  .sn-order-actions {
    align-self: flex-start;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sn-order-btn {
    transition: none;
  }
}
</style>
