<script setup lang="ts">
import type { GameSummary } from '@/types/games'

import GameCard from '../GameCard/GameCard.vue'
import {
  type GameSelectionPanelProps,
  useGameSelectionPanelLogic,
} from './GameSelectionPanel'

const props = withDefaults(defineProps<GameSelectionPanelProps>(), {
  embedded: false,
  requiresAuth: false,
  shopPending: false,
  shopClosed: false,
})

const emit = defineEmits<{
  search: [query: string]
  'show-featured': []
  select: [game: GameSummary]
  retry: []
  login: []
  'recheck-features': []
}>()

const {
  headingId,
  searchInput,
  isInitialLoading,
  isEmptyError,
  isEmpty,
  hasIncrementalError,
  formattedStatusLine,
  emptyMessage,
  visibleGames,
  remainingGameCount,
  hasMoreGames,
  isScrollOverflowing,
  canScrollUp,
  canScrollDown,
  scrollThumbStyle,
  handleSearchSubmit,
  handleShowFeatured,
  handleSelectGame,
  handleRetry,
  handleLogin,
  handleRecheckFeatures,
  handleLoadMoreGames,
} = useGameSelectionPanelLogic(props, emit)
</script>

<template>
  <section
    class="game-selection-panel"
    :class="{ 'game-selection-panel--embedded': props.embedded }"
    :aria-labelledby="props.embedded ? undefined : headingId"
    :aria-label="props.embedded ? '选择游戏' : undefined"
  >
    <header v-if="!props.requiresAuth && !props.shopClosed" class="game-selection-panel__header">
      <div v-if="!props.embedded" class="game-selection-panel__title-row">
        <h2 :id="headingId" class="game-selection-panel__title">选择游戏</h2>
        <span v-if="props.items.length > 0" class="game-selection-panel__count">
          {{ props.items.length }} 个
        </span>
      </div>

      <div class="game-selection-panel__toolbar">
        <form class="game-selection-panel__search-form" @submit.prevent="handleSearchSubmit">
          <input
            v-model="searchInput"
            class="game-selection-panel__search-input"
            type="search"
            maxlength="120"
            placeholder="搜索 Steam 游戏"
            autocomplete="off"
            spellcheck="false"
            aria-label="搜索游戏"
          />
          <button class="game-selection-panel__search-submit" type="submit">搜索</button>
        </form>

        <button
          v-if="props.mode === 'search'"
          class="game-selection-panel__reset-button"
          type="button"
          @click="handleShowFeatured"
        >
          返回推荐
        </button>
      </div>

      <p v-if="!props.shopPending" class="game-selection-panel__status" role="status">
        {{ formattedStatusLine }}
      </p>
    </header>

    <p v-if="hasIncrementalError && !props.requiresAuth && !props.shopClosed" class="game-selection-panel__alert" role="alert">
      <span>{{ props.error }}</span>
      <button class="game-selection-panel__inline-retry" type="button" @click="handleRetry">
        重试
      </button>
    </p>

    <div
      class="game-selection-panel__scroll-frame"
      :class="{ 'can-up': canScrollUp, 'can-down': canScrollDown }"
      :aria-busy="isInitialLoading || props.shopPending"
    >
      <div
        ref="scrollBodyElement"
        class="game-selection-panel__scroll-body"
      >
        <div v-if="props.requiresAuth" class="game-selection-panel__empty">
          <p class="game-selection-panel__empty-text">登录后浏览可赠送的游戏。</p>
          <button class="game-selection-panel__empty-retry" type="button" @click="handleLogin">
            登录
          </button>
        </div>

        <div v-else-if="props.shopClosed" class="game-selection-panel__empty">
          <p class="game-selection-panel__empty-text">游戏出售服务暂未开放。</p>
          <button
            class="game-selection-panel__empty-retry"
            type="button"
            @click="handleRecheckFeatures"
          >
            重新检查
          </button>
        </div>

        <div v-else-if="props.shopPending || isInitialLoading" class="game-selection-panel__grid" aria-hidden="true">
          <div v-for="index in 4" :key="index" class="game-selection-panel__skeleton-card">
            <span class="game-selection-panel__skeleton-cover" />
            <span class="game-selection-panel__skeleton-line is-wide" />
            <span class="game-selection-panel__skeleton-line is-narrow" />
          </div>
        </div>

        <div v-else-if="isEmptyError" class="game-selection-panel__empty">
          <p class="game-selection-panel__empty-text" role="alert">{{ props.error }}</p>
          <button class="game-selection-panel__empty-retry" type="button" @click="handleRetry">
            重试
          </button>
        </div>

        <template v-else-if="props.items.length > 0">
          <div
            class="game-selection-panel__grid"
            role="listbox"
            aria-label="可赠送的游戏"
          >
            <GameCard
              v-for="game in visibleGames"
              :key="game.app_id"
              :game="game"
              :selected="game.app_id === props.selectedId"
              @select="handleSelectGame"
            />
          </div>

          <div v-if="hasMoreGames" class="game-selection-panel__load-more">
            <button
              class="game-selection-panel__load-more-button"
              type="button"
              @click="handleLoadMoreGames"
            >
              下滑加载更多（剩余 {{ remainingGameCount }} 个）
            </button>
          </div>
        </template>

        <div v-else-if="isEmpty" class="game-selection-panel__empty">
          <p class="game-selection-panel__empty-text">{{ emptyMessage }}</p>
        </div>
      </div>

      <span class="game-selection-panel__fade is-top" aria-hidden="true" />
      <span class="game-selection-panel__fade is-bottom" aria-hidden="true" />
      <span v-if="isScrollOverflowing" class="game-selection-panel__rail" aria-hidden="true">
        <span class="game-selection-panel__thumb" :style="scrollThumbStyle" />
      </span>
    </div>
  </section>
</template>

<style scoped src="./GameSelectionPanel.css"></style>
