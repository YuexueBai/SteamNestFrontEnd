<script setup lang="ts">
import AwardCard from '../AwardCard/AwardCard.vue'

import type { AwardsSelectionPanelEmit, AwardsSelectionPanelProps } from './AwardsSelectionPanel'
import { useAwardsSelectionPanelLogic } from './AwardsSelectionPanel'

const props = defineProps<AwardsSelectionPanelProps>()
const emit = defineEmits<AwardsSelectionPanelEmit>()

const {
  overflowing,
  canScrollUp,
  canScrollDown,
  thumbStyle,
  toggleActionLabel,
  isToggleActionDisabled,
  isInitialLoading,
  orderedAwards,
  handleToggleAll,
  handleToggleAward,
  getAwardState,
} = useAwardsSelectionPanelLogic(props, emit)
</script>

<template>
  <section
    class="awards-selection-panel"
    aria-label="选择荣誉"
    :aria-busy="isInitialLoading"
  >
    <header class="awards-selection-panel__header">
      <div class="awards-selection-panel__toolbar">
        <button
          class="awards-selection-panel__action-button"
          type="button"
          :disabled="isToggleActionDisabled"
          @click="handleToggleAll"
        >
          {{ toggleActionLabel }}
        </button>
      </div>
    </header>

    <div
      v-if="isInitialLoading"
      class="awards-selection-panel__scroll-body"
      aria-hidden="true"
    >
      <div class="awards-selection-panel__grid">
        <span v-for="index in 6" :key="index" class="awards-selection-panel__skeleton" />
      </div>
    </div>

    <div
      v-else-if="props.awards.length > 0"
      class="awards-selection-panel__scroll-frame"
      :class="{
        'awards-selection-panel__scroll-frame--can-up': canScrollUp,
        'awards-selection-panel__scroll-frame--can-down': canScrollDown,
      }"
    >
      <div ref="scrollContainerRef" class="awards-selection-panel__scroll-body">
        <div
          class="awards-selection-panel__grid"
          role="listbox"
          aria-label="可赠送的社区荣誉"
          aria-multiselectable="true"
        >
          <AwardCard
            v-for="award in orderedAwards"
            :key="award.reactionid"
            :award="award"
            :selected="props.selectedIds.has(award.reactionid)"
            :state="getAwardState(award.reactionid)"
            @toggle="handleToggleAward"
          />
        </div>
      </div>

      <span class="awards-selection-panel__fade awards-selection-panel__fade--top" aria-hidden="true" />
      <span class="awards-selection-panel__fade awards-selection-panel__fade--bottom" aria-hidden="true" />
      <span v-if="overflowing" class="awards-selection-panel__scroll-rail" aria-hidden="true">
        <span class="awards-selection-panel__scroll-thumb" :style="thumbStyle" />
      </span>
    </div>

    <p v-else class="awards-selection-panel__empty">没有可赠送的社区奖励。</p>
  </section>
</template>

<style scoped src="./AwardsSelectionPanel.css"></style>
