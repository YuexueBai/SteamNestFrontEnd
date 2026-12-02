<script setup lang="ts">
import type { GameOrder } from '@/types/orders'

import GameOrderItem from '../GameOrderItem/GameOrderItem.vue'
import {
  type GameOrdersSectionProps,
  useGameOrdersSectionLogic,
} from './GameOrdersSection'

const props = defineProps<GameOrdersSectionProps>()

const emit = defineEmits<{
  refresh: []
  pay: [order: GameOrder]
  cancel: [order: GameOrder]
  retry: [order: GameOrder]
}>()

const {
  isLoading,
  shouldShowSkeleton,
  shouldShowLoadError,
  isAnyOrderBusy,
  isScrollOverflowing,
  canScrollUp,
  canScrollDown,
  scrollThumbStyle,
  orderCountText,
  sectionAlertMessage,
  getOrderBusyKind,
  handleRefresh,
  handlePayOrder,
  handleCancelOrder,
  handleRetryOrder,
} = useGameOrdersSectionLogic(props, emit)
</script>

<template>
  <section class="game-orders-section" aria-label="我的游戏订单">
    <header class="game-orders-section__header">
      <h2 class="game-orders-section__title">我的游戏订单</h2>
      <span class="game-orders-section__count">{{ orderCountText }}</span>
      <button
        class="game-orders-section__refresh"
        type="button"
        :disabled="isLoading"
        :aria-busy="isLoading"
        @click="handleRefresh"
      >
        {{ isLoading ? '刷新中…' : '刷新' }}
      </button>
    </header>

    <p v-if="sectionAlertMessage" class="game-orders-section__alert" role="alert">
      <span>{{ sectionAlertMessage }}</span>
      <button
        v-if="!props.actionError"
        class="game-orders-section__inline-retry"
        type="button"
        @click="handleRefresh"
      >
        重试
      </button>
    </p>

    <div
      v-if="shouldShowSkeleton"
      class="game-orders-section__skeleton-list"
      aria-hidden="true"
    >
      <div v-for="index in 2" :key="index" class="game-orders-section__skeleton-card">
        <span class="game-orders-section__skeleton-line is-narrow" />
        <span class="game-orders-section__skeleton-line is-wide" />
      </div>
    </div>

    <div v-else-if="shouldShowLoadError" class="game-orders-section__empty">
      <p class="game-orders-section__empty-text" role="alert">{{ props.error }}</p>
      <button
        class="game-orders-section__button is-paper"
        type="button"
        @click="handleRefresh"
      >
        重试
      </button>
    </div>

    <template v-else-if="props.items.length > 0">
      <div class="game-orders-section__columns" aria-hidden="true">
        <span>订单号</span>
        <span>游戏 / 账号</span>
        <span class="game-orders-section__col-right">付款</span>
        <span class="game-orders-section__col-right">时间</span>
        <span class="game-orders-section__col-right">状态</span>
        <span />
      </div>

      <div
        class="game-orders-section__scroll-frame"
        :class="{
          'game-orders-section__scroll-frame--can-up': canScrollUp,
          'game-orders-section__scroll-frame--can-down': canScrollDown,
        }"
      >
        <div ref="scrollBody" class="game-orders-section__scroll-body">
          <ul class="game-orders-section__list">
            <GameOrderItem
              v-for="order in props.items"
              :key="order.id"
              :order="order"
              :busy-kind="getOrderBusyKind(order.id)"
              :any-busy="isAnyOrderBusy"
              @pay="handlePayOrder"
              @cancel="handleCancelOrder"
              @retry="handleRetryOrder"
            />
          </ul>
        </div>

        <span class="game-orders-section__fade game-orders-section__fade--top" aria-hidden="true" />
        <span class="game-orders-section__fade game-orders-section__fade--bottom" aria-hidden="true" />
        <span v-if="isScrollOverflowing" class="game-orders-section__rail" aria-hidden="true">
          <span class="game-orders-section__thumb" :style="scrollThumbStyle" />
        </span>
      </div>
    </template>

    <p v-else-if="props.loaded" class="game-orders-section__empty-text">暂无游戏订单。</p>
  </section>
</template>

<style scoped src="./GameOrdersSection.css"></style>
