<script setup lang="ts">
import AwardArt from '../AwardArt/AwardArt.vue'

import type { AwardCardEmit, AwardCardProps } from './AwardCard'
import { useAwardCardLogic } from './AwardCard'

const props = withDefaults(defineProps<AwardCardProps>(), {
  state: 'enabled',
})

const emit = defineEmits<AwardCardEmit>()

const {
  awardLabel,
  isHovered,
  isDisabled,
  isSelected,
  isObtained,
  unavailableReason,
  formattedPoints,
  cardAriaLabel,
  handleMouseEnter,
  handleMouseLeave,
  handleCardClick,
} = useAwardCardLogic(props, emit)
</script>

<template>
  <button
    class="award-card"
    :class="{
      'award-card--selected': isSelected,
      'award-card--disabled': isDisabled,
      'award-card--obtained': isObtained,
    }"
    type="button"
    role="option"
    :aria-selected="isSelected"
    :aria-label="cardAriaLabel"
    :aria-disabled="isDisabled || undefined"
    :disabled="isDisabled"
    @mouseenter="handleMouseEnter"
    @mouseleave="handleMouseLeave"
    @click="handleCardClick"
  >
    <AwardArt
      :reactionid="props.award.reactionid"
      :label="awardLabel"
      :size="48"
      :animated="!isDisabled"
      :muted="isDisabled"
      :hovered="isHovered"
    />

    <span class="award-card__info">
      <span class="award-card__title">{{ awardLabel }}</span>
      <span class="award-card__cost">
        <svg
          class="award-card__coin"
          width="13"
          height="13"
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="8" cy="8" r="7" fill="#5c5c60" />
          <circle cx="8" cy="8" r="5.4" fill="#85858b" />
        </svg>
        {{ formattedPoints }}
      </span>
      <span v-if="unavailableReason" class="award-card__reason">{{ unavailableReason }}</span>
    </span>

    <span
      v-if="!isDisabled"
      class="award-card__check"
      :class="{ 'sn-tick': isSelected }"
      aria-hidden="true"
    />
  </button>
</template>

<style scoped src="./AwardCard.css"></style>
