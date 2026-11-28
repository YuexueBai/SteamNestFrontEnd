<script setup lang="ts">
import { computed } from 'vue'

import type { ListStatus } from '@/types/games'
import type { SteamGift } from '@/types/gifts'

import GiftHistoryItem from './GiftHistoryItem.vue'

const props = defineProps<{
  items: SteamGift[]
  status: ListStatus
  error: string
}>()

const emit = defineEmits<{
  refresh: []
}>()

const loading = computed(() => props.status === 'loading')
const showSkeleton = computed(
  () => (loading.value || props.status === 'idle') && props.items.length === 0,
)
const showLoadError = computed(() => props.status === 'error' && props.items.length === 0)

const countText = computed(() => {
  if (props.items.length > 0) return `共 ${props.items.length} 条`
  if (loading.value || props.status === 'idle') return '正在读取…'
  return ''
})
</script>

<template>
  <aside class="sn-history-section" aria-label="赠送记录">
    <header class="sn-history-head">
      <span class="sn-history-label">赠送记录</span>
      <span class="sn-history-count">{{ countText }}</span>
      <button
        class="sn-history-refresh"
        type="button"
        :disabled="loading"
        :aria-busy="loading"
        @click="emit('refresh')"
      >
        刷新
      </button>
    </header>

    <p v-if="props.status === 'error' && props.items.length > 0" class="sn-history-alert" role="alert">
      <span>{{ props.error }}</span>
      <button class="sn-inline-btn" type="button" @click="emit('refresh')">重试</button>
    </p>

    <div v-if="showSkeleton" class="sn-history-list" aria-hidden="true">
      <div v-for="index in 2" :key="index" class="sn-history-skeleton">
        <span class="sn-skeleton-line w-55" />
        <span class="sn-skeleton-line w-70" />
      </div>
    </div>

    <div v-else-if="showLoadError" class="sn-history-empty">
      <p class="sn-history-empty-text" role="alert">{{ props.error }}</p>
      <button class="sn-btn is-paper" type="button" @click="emit('refresh')">重试</button>
    </div>

    <div v-else-if="props.items.length > 0" class="sn-history-list">
      <GiftHistoryItem v-for="gift in props.items" :key="gift.id" :gift="gift" />
    </div>

    <p v-else class="sn-history-empty-text">暂无赠送记录。</p>
  </aside>
</template>

<style scoped>
.sn-history-section {
  overflow: hidden;
  border-radius: var(--sn-r-card, 14px);
  background: linear-gradient(
    180deg,
    var(--sn-surface-top, #1c1c1e) 0%,
    var(--sn-surface, #19191b) 100%
  );
  color: var(--sn-text, #ededed);
  font-family: var(--sn-font, "Inter", "Segoe UI", "PingFang SC", system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
}

.sn-history-section,
.sn-history-section * {
  box-sizing: border-box;
}

.sn-history-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 14px 16px 10px;
}

.sn-history-label {
  color: var(--sn-text-2, #a1a1a6);
  font-size: 12px;
  letter-spacing: 0.02em;
}

.sn-history-count {
  color: var(--sn-text-3, #85858b);
  font-size: 12px;
}

.sn-history-refresh {
  margin-left: auto;
  height: 28px;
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

.sn-history-refresh:hover:not(:disabled) {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
}

.sn-history-refresh:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

.sn-history-refresh:disabled {
  color: var(--sn-text-3, #85858b);
  cursor: not-allowed;
}

.sn-history-alert {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0 16px 10px;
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

.sn-history-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 0 16px 16px;
}

.sn-history-skeleton {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-radius: 9px;
  background: var(--sn-step-1, #0f0f10);
}

.sn-skeleton-line {
  height: 12px;
  border-radius: 4px;
  background: var(--sn-step-2, #232325);
  animation: sn-history-pulse 1.4s ease-in-out infinite alternate;
}

.sn-skeleton-line.w-70 {
  width: 70%;
}

.sn-skeleton-line.w-55 {
  width: 55%;
}

.sn-history-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 24px 16px 28px;
  text-align: center;
}

.sn-history-empty-text {
  margin: 0;
  padding: 8px 16px 20px;
  color: var(--sn-text-3, #85858b);
  font-size: 12.5px;
  line-height: 1.6;
}

.sn-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 34px;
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

@keyframes sn-history-pulse {
  from {
    opacity: 0.5;
  }
  to {
    opacity: 0.9;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sn-history-refresh {
    transition: none;
  }

  .sn-skeleton-line {
    animation: none;
  }
}
</style>
