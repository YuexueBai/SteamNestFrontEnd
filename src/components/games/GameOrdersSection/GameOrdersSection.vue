<script setup lang="ts">
import OrdersSectionShell from '@/components/shared/OrdersSectionShell/OrdersSectionShell.vue'
import type { GameOrder } from '@/types/orders'

import GameOrderItem from '../GameOrderItem/GameOrderItem.vue'
import { type GameOrdersSectionProps, useGameOrdersSectionLogic } from './GameOrdersSection'

const props = defineProps<GameOrdersSectionProps>()
const emit = defineEmits<{ refresh: []; cancel: [order: GameOrder]; retry: [order: GameOrder] }>()
const {
  columns, isLoading, shouldShowSkeleton, shouldShowLoadError, isAnyOrderBusy, orderCountText,
  sectionAlertMessage, getOrderBusyKind, handleRefresh, handleCancelOrder, handleRetryOrder,
} = useGameOrdersSectionLogic(props, emit)
</script>

<template>
  <OrdersSectionShell base-class="game-orders-section" title="我的游戏订单" aria-label="我的游戏订单" :status-text="orderCountText" status-suffix="count" :loading="isLoading" :columns="columns" :has-items="props.items.length > 0"
    @refresh="handleRefresh">
    <template #alert>
      <p v-if="sectionAlertMessage" class="game-orders-section__alert" role="alert">
        <span>{{ sectionAlertMessage }}</span>
        <button v-if="!props.actionError" class="game-orders-section__inline-retry" type="button" @click="handleRefresh">重试</button>
      </p>
</template>
    <GameOrderItem v-for="order in props.items" :key="order.id" :order="order" :busy-kind="getOrderBusyKind(order.id)" :any-busy="isAnyOrderBusy" @cancel="handleCancelOrder" @retry="handleRetryOrder" />
    <template #empty>
      <div v-if="shouldShowSkeleton" class="game-orders-section__skeleton-list" aria-hidden="true">
        <div v-for="index in 2" :key="index" class="game-orders-section__skeleton-card">
          <span class="game-orders-section__skeleton-line is-narrow" />
          <span class="game-orders-section__skeleton-line is-wide" />
        </div>
      </div>
      <div v-else-if="shouldShowLoadError" class="game-orders-section__empty">
        <p class="game-orders-section__empty-text" role="alert">{{ props.error }}</p>
        <button class="game-orders-section__button is-paper" type="button" @click="handleRefresh">重试</button>
      </div>
      <p v-else-if="props.loaded" class="game-orders-section__empty-text">暂无游戏订单。</p>
    </template>
  </OrdersSectionShell>
</template>
