<script setup lang="ts">
import AwardArt from '../AwardArt/AwardArt.vue'

import pointsCoinUrl from '../points-coin.svg'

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
  isGifted,
  isOrdered,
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
    class="award-card sn-card"
    :class="{
      'award-card--selected': isSelected,
      'award-card--disabled': isDisabled,
      'award-card--obtained': isObtained,
      'award-card--gifted': isGifted,
      'award-card--ordered': isOrdered,
    }"
    type="button"
    role="option"
    :aria-selected="isSelected"
    :aria-label="cardAriaLabel"
    :aria-disabled="isDisabled || undefined"
    :tabindex="isDisabled ? -1 : undefined"
    @mouseenter="handleMouseEnter"
    @mouseleave="handleMouseLeave"
    @click="handleCardClick"
  >
    <AwardArt
      :reactionid="props.award.reactionid"
      :label="awardLabel"
      :size="48"
      :muted="isDisabled && !isGifted && !isOrdered"
      :veiled="isGifted || isOrdered"
      :hovered="isHovered"
    />

    <span class="award-card__info">
      <span class="award-card__title">{{ awardLabel }}</span>
      <span class="award-card__cost">
        <img
          class="award-card__coin"
          :src="pointsCoinUrl"
          width="13"
          height="13"
          alt=""
          aria-hidden="true"
        />
        {{ formattedPoints }}
      </span>
      <span v-if="unavailableReason" class="award-card__reason">{{ unavailableReason }}</span>
    </span>

    <span
      v-if="!isDisabled || isGifted || isOrdered"
      class="award-card__check"
      :class="{ 'sn-tick': isSelected || isGifted || isOrdered }"
      aria-hidden="true"
    />
  </button>
</template>

<style scoped src="./AwardCard.css"></style>
