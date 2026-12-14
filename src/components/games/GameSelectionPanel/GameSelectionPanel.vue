<script setup lang="ts">
import type { GamePurchaseOption, GameSummary } from '@/types/games'

import GameCard from '../GameCard/GameCard.vue'
import GameOptionsView from '../GameOptionsView/GameOptionsView.vue'
import {
  type GameSelectionPanelProps,
  useGameSelectionPanelLogic,
} from './GameSelectionPanel'

const props = withDefaults(defineProps<GameSelectionPanelProps>(), {
  activeStorePage: null,
  activeCoverUrl: null,
  isInOptionsView: false,
  storePageStatus: 'idle',
  storePageError: '',
  inspectingAppId: null,
  selectedOptionKey: null,
  quote: null,
  quoteStatus: 'idle',
  quoteError: '',
  orders: () => [],
  recipientSteamId: null,
  embedded: false,
  requiresAuth: false,
  shopPending: false,
  shopClosed: false,
})

const emit = defineEmits<{
  search: [query: string]
  'show-featured': []
  select: [game: GameSummary]
  'exit-options': []
  'select-option': [option: GamePurchaseOption]
  'retry-quote': []
  retry: []
  login: []
  'recheck-features': []
}>()

const {
  headingId,
  searchInput,
  hasSearchInput,
  isSearchKeyboardFocus,
  isInitialLoading,
  isResolvingUrl,
  optionsCoverUrl,
  isEmptyError,
  isEmpty,
  hasIncrementalError,
  emptyMessage,
  visibleGames,
  remainingGameCount,
  hasMoreGames,
  isScrollOverflowing,
  canScrollUp,
  canScrollDown,
  scrollThumbStyle,
  handleSearchFocus,
  handleSearchBlur,
  handleSearchPointerdown,
  handleSearchSubmit,
  handleClearSearchInput,
  handleSearchKeydown,
  handleShowFeatured,
  handleSelectGame,
  handleExitOptions,
  handleSelectOption,
  handleRetryQuote,
  handleRetry,
  handleLogin,
  handleRecheckFeatures,
  handleLoadMoreGames,
} = useGameSelectionPanelLogic(props, emit)
</script>

<template>
  <section
    class="game-selection-panel sn-panel"
    :class="{ 'game-selection-panel--embedded': props.embedded }"
    :aria-labelledby="props.embedded ? undefined : headingId"
    :aria-label="props.embedded ? '选择游戏' : undefined"
  >
    <header
      v-if="!props.requiresAuth && !props.shopClosed && (!props.isInOptionsView || !props.embedded)"
      class="game-selection-panel__header"
    >
      <div v-if="!props.embedded" class="game-selection-panel__title-row">
        <h2 :id="headingId" class="game-selection-panel__title">选择游戏</h2>
        <span v-if="props.items.length > 0" class="game-selection-panel__count">
          {{ props.items.length }} 个
        </span>
      </div>

      <div v-if="!props.isInOptionsView" class="game-selection-panel__toolbar">
        <form
          class="game-selection-panel__search-form"
          :class="{ 'is-keyboard-focus': isSearchKeyboardFocus }"
          @submit.prevent="handleSearchSubmit"
        >
          <span class="game-selection-panel__search-icon" aria-hidden="true">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <circle cx="11" cy="11" r="7.5" />
              <path d="m20 20-3.8-3.8" />
            </svg>
          </span>
          <input
            ref="searchInputElement"
            v-model="searchInput"
            class="game-selection-panel__search-input"
            type="search"
            maxlength="256"
            placeholder="游戏名或游戏链接"
            autocomplete="off"
            spellcheck="false"
            aria-label="搜索游戏或粘贴 Steam 商店链接"
            @focus="handleSearchFocus"
            @blur="handleSearchBlur"
            @pointerdown="handleSearchPointerdown"
            @keydown="handleSearchKeydown"
          />
          <button
            v-if="hasSearchInput"
            class="game-selection-panel__clear-button sn-icon-btn sn-focus"
            type="button"
            aria-label="清空输入"
            title="清空输入"
            @click="handleClearSearchInput"
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
          <button class="game-selection-panel__search-submit sn-btn sn-btn--secondary sn-focus" type="submit">搜索</button>
        </form>

        <Transition name="game-selection-cancel">
          <button
            v-if="props.mode === 'search'"
            class="game-selection-panel__reset-button sn-btn sn-focus"
            type="button"
            aria-label="退出搜索并返回推荐"
            @click="handleShowFeatured"
          >
            取消
          </button>
        </Transition>
      </div>
    </header>

    <p v-if="props.storePageError && !props.requiresAuth && !props.shopClosed" class="game-selection-panel__alert" role="alert">
      <span>{{ props.storePageError }}</span>
    </p>

    <p v-if="hasIncrementalError && !props.requiresAuth && !props.shopClosed && !props.isInOptionsView" class="game-selection-panel__alert" role="alert">
      <span>{{ props.error }}</span>
      <button class="game-selection-panel__inline-retry sn-focus sn-focus--3" type="button" @click="handleRetry">
        重试
      </button>
    </p>

    <div
      class="sn-scroll-frame game-selection-panel__scroll-frame"
      :class="{ 'can-up': canScrollUp, 'can-down': canScrollDown }"
      :aria-busy="isInitialLoading || props.shopPending"
    >
      <div
        ref="scrollBodyElement"
        class="sn-scroll-body game-selection-panel__scroll-body"
      >
        <div v-if="props.requiresAuth" class="game-selection-panel__empty">
          <p class="game-selection-panel__empty-text">登录后浏览可赠送的游戏。</p>
          <button class="game-selection-panel__empty-retry sn-btn sn-btn--paper sn-focus sn-focus--3" type="button" @click="handleLogin">
            登录
          </button>
        </div>

        <div v-else-if="props.shopClosed" class="game-selection-panel__empty">
          <p class="game-selection-panel__empty-text">游戏出售服务暂未开放。</p>
          <button
            class="game-selection-panel__empty-retry sn-btn sn-btn--paper sn-focus sn-focus--3"
            type="button"
            @click="handleRecheckFeatures"
          >
            重新检查
          </button>
        </div>

        <div v-else-if="props.shopPending || isInitialLoading || isResolvingUrl" class="game-selection-panel__grid" aria-hidden="true">
          <div v-for="index in 4" :key="index" class="game-selection-panel__skeleton-card">
            <span class="game-selection-panel__skeleton-cover" />
            <span class="game-selection-panel__skeleton-line is-wide" />
            <span class="game-selection-panel__skeleton-line is-narrow" />
          </div>
        </div>

        <GameOptionsView
          v-else-if="props.isInOptionsView && props.activeStorePage"
          :page="props.activeStorePage"
          :preferred-cover-url="optionsCoverUrl"
          :selected-option-key="props.selectedOptionKey"
          :quote="props.quote"
          :quote-status="props.quoteStatus"
          :quote-error="props.quoteError"
          :orders="props.orders"
          :recipient-steam-id="props.recipientSteamId"
          @back="handleExitOptions"
          @select-option="handleSelectOption"
          @retry-quote="handleRetryQuote"
        />

        <div v-else-if="isEmptyError" class="game-selection-panel__empty">
          <p class="game-selection-panel__empty-text" role="alert">{{ props.error }}</p>
          <button class="game-selection-panel__empty-retry sn-btn sn-btn--paper sn-focus sn-focus--3" type="button" @click="handleRetry">
            重试
          </button>
        </div>

        <template v-else-if="props.items.length > 0">
          <div class="game-selection-panel__grid">
            <GameCard
              v-for="game in visibleGames"
              :key="game.app_id"
              :game="game"
              :loading="props.inspectingAppId === game.app_id"
              @select="handleSelectGame"
            />
          </div>

          <div v-if="hasMoreGames" class="game-selection-panel__load-more">
            <button
              class="game-selection-panel__load-more-button sn-btn sn-focus"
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

      <span class="sn-scroll-fade sn-scroll-fade--top sn-scroll-fade--inset" aria-hidden="true" />
      <span class="sn-scroll-fade sn-scroll-fade--bottom sn-scroll-fade--inset" aria-hidden="true" />
      <span v-if="isScrollOverflowing" class="sn-scroll-rail" aria-hidden="true">
        <span class="sn-scroll-thumb" :style="scrollThumbStyle" />
      </span>
    </div>
  </section>
</template>

<style scoped src="./GameSelectionPanel.css"></style>
