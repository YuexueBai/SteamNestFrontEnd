<script setup lang="ts">
import { computed } from 'vue'

import type { AwardCatalogItem } from '@/types/awards'
import { awardTitle, formatPoints } from '@/utils/awards'

import AwardArt from './AwardArt.vue'

const props = defineProps<{
  award: AwardCatalogItem
  selected: boolean
}>()

const emit = defineEmits<{
  toggle: [reactionid: string]
}>()

const label = computed(() => awardTitle(props.award))
const ariaLabel = computed(
  () =>
    `${label.value}，${props.award.points_cost} 点${props.award.obtained ? '，已获得' : ''}`,
)

function onClick(): void {
  if (props.award.obtained) return
  emit('toggle', props.award.reactionid)
}
</script>

<template>
  <button
    class="sn-award-card"
    :class="{ 'is-selected': props.selected && !props.award.obtained, 'is-obtained': props.award.obtained }"
    type="button"
    role="option"
    :aria-selected="props.selected && !props.award.obtained"
    :aria-label="ariaLabel"
    :aria-disabled="props.award.obtained || undefined"
    :disabled="props.award.obtained"
    @click="onClick"
  >
    <AwardArt
      :reactionid="props.award.reactionid"
      :label="label"
      :animated="!props.award.obtained"
      :muted="props.award.obtained"
    />

    <span class="sn-award-card-info">
      <span class="sn-award-card-title">{{ label }}</span>
      <span class="sn-award-card-cost">
        <svg class="sn-award-coin" width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="8" cy="8" r="7" fill="#5c5c60" />
          <circle cx="8" cy="8" r="5.4" fill="#85858b" />
        </svg>
        {{ formatPoints(props.award.points_cost) }}
      </span>
      <span v-if="props.award.obtained" class="sn-award-card-obtained">已获得</span>
    </span>

    <span v-if="!props.award.obtained" class="sn-award-check" aria-hidden="true" />
  </button>
</template>

<style scoped>
.sn-award-card {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 84px;
  padding: 16px;
  border: 0;
  border-radius: 12px;
  background: var(--sn-step-1, #0f0f10);
  color: var(--sn-text, #ededed);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-award-card:hover:not(:disabled) {
  background: #151517;
}

.sn-award-card.is-selected {
  background: var(--sn-step-2, #232325);
}

.sn-award-card.is-obtained {
  background: transparent;
  color: #5c5c60;
  cursor: default;
}

.sn-award-card:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

.sn-award-card.is-obtained:focus-visible {
  outline: none;
}

.sn-award-card-info {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  flex: 1;
}

.sn-award-card-title {
  font-size: 14px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.sn-award-card-cost {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-text-3, #85858b);
  font-variant-numeric: tabular-nums;
}

.sn-award-card.is-obtained .sn-award-card-cost {
  color: #5c5c60;
}

.sn-award-coin {
  flex: none;
}

.sn-award-card-obtained {
  font-size: 12px;
  color: var(--sn-text-3, #85858b);
}

.sn-award-check {
  position: relative;
  flex: none;
  width: 18px;
  height: 18px;
  border-radius: 5px;
  background: var(--sn-step-3, #2a2a2d);
  transition: background-color 160ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-award-card.is-selected .sn-award-check {
  background: var(--sn-accent, #e2603c);
}

.sn-award-card.is-selected .sn-award-check::after {
  content: "";
  position: absolute;
  left: 5px;
  top: 1px;
  width: 4px;
  height: 8px;
  border-right: 2px solid var(--sn-accent-ink, #1b1009);
  border-bottom: 2px solid var(--sn-accent-ink, #1b1009);
  transform: rotate(42deg);
  animation: sn-award-tick 300ms var(--sn-ease-like, cubic-bezier(0.34, 1.56, 0.64, 1)) both;
}

@keyframes sn-award-tick {
  from {
    transform: rotate(42deg) scale(0.45);
    opacity: 0.35;
  }
  to {
    transform: rotate(42deg) scale(1);
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sn-award-card,
  .sn-award-check {
    transition: none;
  }

  .sn-award-card.is-selected .sn-award-check::after {
    animation: none;
  }
}
</style>
