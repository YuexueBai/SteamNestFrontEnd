<script setup lang="ts">
import type { EligibilityView } from '@/composables/useGiftEligibility'

const props = withDefaults(
  defineProps<{
    view: EligibilityView
    refreshing?: boolean
  }>(),
  {
    refreshing: false,
  },
)

const emit = defineEmits<{
  refresh: []
  'add-friend': []
}>()

function onRefresh(): void {
  if (props.view.loading || props.refreshing) return
  emit('refresh')
}
</script>

<template>
  <div
    class="sn-elig-bar"
    :class="[`is-${props.view.tone}`, { 'is-loading': props.view.loading }]"
    :aria-busy="props.view.loading || props.refreshing"
  >
    <span class="sn-elig-dot" aria-hidden="true" />
    <p class="sn-elig-text" :role="props.view.tone === 'error' ? 'alert' : undefined">
      {{ props.view.text }}
    </p>
    <button
      v-if="props.view.showAddFriend"
      class="sn-elig-btn is-secondary"
      type="button"
      @click="emit('add-friend')"
    >
      添加好友
    </button>
    <button
      class="sn-elig-btn is-ghost"
      type="button"
      :disabled="props.view.loading || props.refreshing"
      :aria-busy="props.refreshing"
      @click="onRefresh"
    >
      {{ props.refreshing || props.view.loading ? '刷新中…' : '刷新资格' }}
    </button>
  </div>
</template>

<style scoped>
.sn-elig-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 9px;
  margin-bottom: 14px;
  padding: 9px 12px;
  border-radius: 9px;
  background: var(--sn-step-1, #0f0f10);
  color: var(--sn-text-2, #a1a1a6);
  font-family: var(--sn-font, "Inter", "Segoe UI", "PingFang SC", system-ui, sans-serif);
  font-size: 12.5px;
  line-height: 1.55;
}

.sn-elig-bar,
.sn-elig-bar * {
  box-sizing: border-box;
}

.sn-elig-bar.is-error {
  background: var(--sn-danger-soft, rgba(229, 72, 77, 0.14));
}

.sn-elig-dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--sn-success, #4cc38a);
}

.sn-elig-bar.is-warn .sn-elig-dot {
  background: var(--sn-warn, #c9a227);
}

.sn-elig-bar.is-error .sn-elig-dot {
  background: var(--sn-danger, #e5484d);
  border-radius: 1px;
}

.sn-elig-bar.is-loading .sn-elig-dot {
  background: var(--sn-text-3, #85858b);
  animation: sn-elig-pulse 1.2s ease-in-out infinite alternate;
}

.sn-elig-text {
  flex: 1;
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
}

.sn-elig-bar.is-error .sn-elig-text {
  color: var(--sn-danger-text, #f0a3a6);
}

.sn-elig-btn {
  flex: none;
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: 7px;
  font: inherit;
  font-size: 12px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-elig-btn.is-secondary {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
}

.sn-elig-btn.is-secondary:hover {
  background: var(--sn-step-4, #333336);
}

.sn-elig-btn.is-ghost {
  background: transparent;
  color: var(--sn-text-2, #a1a1a6);
}

.sn-elig-btn.is-ghost:hover:not(:disabled) {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
}

.sn-elig-btn:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

.sn-elig-btn:disabled {
  color: var(--sn-text-3, #85858b);
  cursor: not-allowed;
}

@keyframes sn-elig-pulse {
  from {
    opacity: 0.4;
  }
  to {
    opacity: 1;
  }
}

@media (max-width: 560px) {
  .sn-elig-text {
    flex-basis: 100%;
    order: 2;
  }

  .sn-elig-btn {
    order: 3;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sn-elig-bar.is-loading .sn-elig-dot {
    animation: none;
  }

  .sn-elig-btn {
    transition: none;
  }
}
</style>
