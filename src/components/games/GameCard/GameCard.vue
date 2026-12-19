<script setup lang="ts">
import { SmartImage } from '@/framework'
import type { GameSummary } from '@/types/games'

import { type GameCardProps, useGameCardLogic } from './GameCard'

const props = defineProps<GameCardProps>()
const emit = defineEmits<{ select: [game: GameSummary] }>()
const {
  gameName, coverSources, currentPriceText, originalPriceText, discountBadgeText,
  isDefaultBalanceInsufficient, blockReasonText, cardAriaLabel, handleSelect,
} = useGameCardLogic(props, emit)
</script>

<template>
  <button class="game-card sn-card" :class="{ 'is-low-balance': isDefaultBalanceInsufficient }" type="button" :aria-label="cardAriaLabel" @click="handleSelect">
    <span class="game-card__cover" aria-hidden="true">
      <SmartImage :sources="coverSources" :fallback-text="gameName" placeholder="loader" />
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
