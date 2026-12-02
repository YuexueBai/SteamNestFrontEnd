<script setup lang="ts">
import type { GameSummary } from '@/types/games'

import { type GameCardProps, useGameCardLogic } from './GameCard'

const props = withDefaults(defineProps<GameCardProps>(), {
  selected: false,
})

const emit = defineEmits<{
  select: [game: GameSummary]
}>()

const {
  gameName,
  coverImageUrl,
  shouldShowCover,
  fallbackInitial,
  currentPriceText,
  originalPriceText,
  discountBadgeText,
  isBlocked,
  blockReasonText,
  cardAriaLabel,
  handleCoverError,
  handleSelect,
} = useGameCardLogic(props, emit)
</script>

<template>
  <button
    class="game-card"
    :class="{ 'is-selected': selected, 'is-blocked': isBlocked }"
    type="button"
    role="option"
    :aria-selected="selected"
    :aria-label="cardAriaLabel"
    :aria-disabled="isBlocked || undefined"
    :disabled="isBlocked"
    @click="handleSelect"
  >
    <span class="game-card__cover" aria-hidden="true">
      <img
        v-if="shouldShowCover"
        :src="coverImageUrl"
        alt=""
        loading="lazy"
        decoding="async"
        referrerpolicy="no-referrer"
        @error="handleCoverError"
      />
      <span v-else class="game-card__initial">{{ fallbackInitial }}</span>
      <span
        class="game-card__check"
        :class="{ 'sn-tick': selected }"
        aria-hidden="true"
      />
    </span>

    <span class="game-card__body">
      <span class="game-card__name" :title="gameName">{{ gameName }}</span>

      <span class="game-card__price">
        <s v-if="originalPriceText" class="game-card__price-original">{{ originalPriceText }}</s>
        <span class="game-card__price-current">{{ currentPriceText }}</span>
        <span v-if="discountBadgeText" class="game-card__discount">{{ discountBadgeText }}</span>
      </span>

      <span v-if="blockReasonText" class="game-card__block-reason">{{ blockReasonText }}</span>
    </span>
  </button>
</template>

<style scoped src="./GameCard.css"></style>
