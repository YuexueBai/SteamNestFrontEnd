<script setup lang="ts">
import { computed, useId } from 'vue'

import type { AwardCatalogItem } from '@/types/awards'

import AwardCard from './AwardCard.vue'

const props = defineProps<{
  awards: AwardCatalogItem[]
  selectedIds: Set<string>
}>()

const emit = defineEmits<{
  toggle: [reactionid: string]
  'select-all': []
  clear: []
}>()

const titleId = `${useId()}-select-title`

const availableCount = computed(
  () => props.awards.filter((award) => !award.obtained).length,
)
</script>

<template>
  <section class="sn-awards-select" :aria-labelledby="titleId">
    <header class="sn-awards-select-head">
      <h2 :id="titleId" class="sn-awards-panel-title">选择荣誉</h2>
      <span class="sn-awards-meta">{{ availableCount }} 项可选</span>
      <div class="sn-awards-toolbar">
        <button
          class="sn-mini-btn"
          type="button"
          :disabled="availableCount === 0"
          @click="emit('select-all')"
        >
          全选
        </button>
        <button
          class="sn-mini-btn"
          type="button"
          :disabled="availableCount === 0"
          @click="emit('clear')"
        >
          清空
        </button>
      </div>
    </header>

    <div
      v-if="props.awards.length > 0"
      class="sn-award-grid"
      role="listbox"
      aria-label="可赠送的社区荣誉"
      aria-multiselectable="true"
    >
      <AwardCard
        v-for="award in props.awards"
        :key="award.reactionid"
        :award="award"
        :selected="props.selectedIds.has(award.reactionid)"
        @toggle="emit('toggle', $event)"
      />
    </div>

    <p v-else class="sn-awards-empty-line">没有可赠送的社区奖励。</p>
  </section>
</template>

<style scoped>
.sn-awards-select {
  box-sizing: border-box;
  padding: 24px;
  border-radius: var(--sn-r-card, 14px);
  background: linear-gradient(
    180deg,
    var(--sn-surface-top, #1c1c1e) 0%,
    var(--sn-surface, #19191b) 100%
  );
}

.sn-awards-select-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-bottom: 18px;
}

.sn-awards-panel-title {
  margin: 0;
  font-size: 16px;
  font-weight: var(--sn-w-medium, 460);
  color: var(--sn-text, #ededed);
}

.sn-awards-meta {
  font-size: 12.5px;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-text-3, #85858b);
  font-variant-numeric: tabular-nums;
}

.sn-awards-toolbar {
  display: flex;
  gap: 8px;
  margin-left: auto;
}

.sn-mini-btn {
  height: 36px;
  padding: 0 14px;
  border: 0;
  border-radius: 9px;
  background: var(--sn-step-2, #232325);
  color: var(--sn-text-2, #a1a1a6);
  font: inherit;
  font-size: 12.5px;
  font-weight: var(--sn-w-medium, 460);
  cursor: pointer;
  transition:
    background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-mini-btn:hover:not(:disabled) {
  background: var(--sn-step-4, #333336);
  color: var(--sn-text, #ededed);
}

.sn-mini-btn:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

.sn-mini-btn:disabled {
  color: var(--sn-text-3, #85858b);
  cursor: default;
  opacity: 0.6;
}

.sn-award-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.sn-awards-empty-line {
  margin: 0;
  padding: 24px 0;
  text-align: center;
  font-size: 12.5px;
  color: var(--sn-text-3, #85858b);
}

@media (max-width: 1100px) {
  .sn-award-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 700px) {
  .sn-award-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
