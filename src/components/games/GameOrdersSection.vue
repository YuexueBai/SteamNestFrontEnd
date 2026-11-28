<script setup lang="ts">
import { computed } from 'vue'

import type { ListStatus } from '@/types/games'
import type { GameOrder, GameOrderActionKind } from '@/types/orders'

import GameOrderItem from './GameOrderItem.vue'

const props = defineProps<{
  items: GameOrder[]
  status: ListStatus
  error: string
  actionError: string
  busy: { orderId: number; action: GameOrderActionKind } | null
  loaded: boolean
}>()

const emit = defineEmits<{
  refresh: []
  pay: [order: GameOrder]
  cancel: [order: GameOrder]
  retry: [order: GameOrder]
}>()

const loading = computed(() => props.status === 'loading')
const showSkeleton = computed(() => loading.value && props.items.length === 0)
const showLoadError = computed(() => props.status === 'error' && props.items.length === 0)
const anyBusy = computed(() => props.busy !== null)

const countText = computed(() => {
  if (props.items.length > 0) return `共 ${props.items.length} 笔`
  if (loading.value) return '正在读取…'
  return ''
})

const sectionAlert = computed(() => {
  if (props.actionError) return props.actionError
  if (props.status === 'error' && props.items.length > 0) return props.error
  return ''
})

function busyKindOf(orderId: number): GameOrderActionKind | null {
  const current = props.busy
  return current && current.orderId === orderId ? current.action : null
}
</script>

<template>
  <section class="sn-orders-section" aria-label="我的游戏订单">
    <header class="sn-orders-head">
      <h2 class="sn-orders-title">我的游戏订单</h2>
      <span class="sn-orders-count">{{ countText }}</span>
      <button
        class="sn-orders-refresh"
        type="button"
        :disabled="loading"
        :aria-busy="loading"
        @click="emit('refresh')"
      >
        刷新
      </button>
    </header>

    <p v-if="sectionAlert" class="sn-orders-alert" role="alert">
      <span>{{ sectionAlert }}</span>
      <button
        v-if="!props.actionError"
        class="sn-inline-btn"
        type="button"
        @click="emit('refresh')"
      >
        重试
      </button>
    </p>

    <div v-if="showSkeleton" class="sn-orders-skeleton" aria-hidden="true">
      <div v-for="index in 2" :key="index" class="sn-order-skeleton">
        <span class="sn-skeleton-line w-40" />
        <span class="sn-skeleton-line w-70" />
      </div>
    </div>

    <div v-else-if="showLoadError" class="sn-orders-empty">
      <p class="sn-orders-empty-text" role="alert">{{ props.error }}</p>
      <button class="sn-btn is-paper" type="button" @click="emit('refresh')">重试</button>
    </div>

    <ul v-else-if="props.items.length > 0" class="sn-orders-list">
      <GameOrderItem
        v-for="order in props.items"
        :key="order.id"
        :order="order"
        :busy-kind="busyKindOf(order.id)"
        :any-busy="anyBusy"
        @pay="emit('pay', $event)"
        @cancel="emit('cancel', $event)"
        @retry="emit('retry', $event)"
      />
    </ul>

    <p v-else-if="props.loaded" class="sn-orders-empty-text">暂无游戏订单。</p>
  </section>
</template>

<style scoped>
.sn-orders-section {
  margin-top: 32px;
  color: var(--sn-text, #ededed);
  font-family: var(--sn-font, "Inter", "Segoe UI", "PingFang SC", system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
}

.sn-orders-section,
.sn-orders-section * {
  box-sizing: border-box;
}

.sn-orders-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 10px;
  margin-bottom: 12px;
}

.sn-orders-title {
  margin: 0;
  color: var(--sn-text, #ededed);
  font-size: 15px;
  font-weight: var(--sn-w-medium, 460);
}

.sn-orders-count {
  color: var(--sn-text-3, #85858b);
  font-size: 12px;
}

.sn-orders-refresh {
  margin-left: auto;
  height: 30px;
  padding: 0 10px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--sn-text-2, #a1a1a6);
  font: inherit;
  font-size: 12px;
  font-weight: var(--sn-w-medium, 460);
  cursor: pointer;
  transition: background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-orders-refresh:hover:not(:disabled) {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
}

.sn-orders-refresh:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

.sn-orders-refresh:disabled {
  color: var(--sn-text-3, #85858b);
  cursor: not-allowed;
}

.sn-orders-alert {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0 0 12px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--sn-danger-soft, rgba(229, 72, 77, 0.14));
  color: var(--sn-danger-text, #f0a3a6);
  font-size: 12px;
  line-height: 1.5;
}

.sn-inline-btn {
  padding: 0;
  border: 0;
  background: none;
  color: var(--sn-text, #ededed);
  font: inherit;
  font-weight: var(--sn-w-medium, 460);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.sn-inline-btn:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 3px;
}

.sn-orders-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.sn-orders-skeleton {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.sn-order-skeleton {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px;
  border-radius: 10px;
  background: var(--sn-step-1, #0f0f10);
}

.sn-skeleton-line {
  height: 12px;
  border-radius: 4px;
  background: var(--sn-step-2, #232325);
  animation: sn-orders-pulse 1.4s ease-in-out infinite alternate;
}

.sn-skeleton-line.w-70 {
  width: 70%;
}

.sn-skeleton-line.w-40 {
  width: 40%;
}

.sn-orders-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  padding: 32px 20px;
  border-radius: 10px;
  background: var(--sn-step-1, #0f0f10);
  text-align: center;
}

.sn-orders-empty-text {
  margin: 0;
  color: var(--sn-text-3, #85858b);
  font-size: 12.5px;
  line-height: 1.6;
}

.sn-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 36px;
  padding: 0 14px;
  border: 0;
  border-radius: 8px;
  font: inherit;
  font-size: 12px;
  font-weight: var(--sn-w-medium, 460);
  cursor: pointer;
}

.sn-btn.is-paper {
  background: var(--sn-paper, #ededed);
  color: var(--sn-paper-ink, #101011);
}

.sn-btn.is-paper:hover {
  background: var(--sn-paper-hover, #f7f7f7);
}

.sn-btn:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

@keyframes sn-orders-pulse {
  from {
    opacity: 0.5;
  }
  to {
    opacity: 0.9;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sn-orders-refresh {
    transition: none;
  }

  .sn-skeleton-line {
    animation: none;
  }
}
</style>
