<script setup lang="ts">
import AwardOrderItem from '../AwardOrderItem/AwardOrderItem.vue'

import type { AwardOrdersSectionEmit, AwardOrdersSectionProps } from './AwardOrdersSection'
import { useAwardOrdersSectionLogic } from './AwardOrdersSection'

const props = defineProps<AwardOrdersSectionProps>()
const emit = defineEmits<AwardOrdersSectionEmit>()

const {
  titleId,
  hasAnyBusyAction,
  isScrollOverflowing,
  canScrollUp,
  canScrollDown,
  scrollThumbStyle,
  getOrderBusyKind,
  handlePay,
  handleCancel,
  handleRetry,
  handleRefresh,
  handleUnlock,
} = useAwardOrdersSectionLogic(props, emit)
</script>

<template>
  <section class="award-orders-section" :aria-labelledby="titleId">
    <header class="award-orders-section__header">
      <h2 :id="titleId" class="award-orders-section__title">我的奖励订单</h2>
      <span v-if="!props.locked" class="award-orders-section__status">{{ props.statusLine }}</span>
      <button
        v-if="!props.locked"
        class="award-orders-section__refresh"
        type="button"
        :disabled="props.loading"
        :aria-busy="props.loading"
        @click="handleRefresh"
      >
        {{ props.loading ? '刷新中…' : '刷新' }}
      </button>
    </header>

    <button
      v-if="props.locked"
      class="award-orders-section__unlock"
      type="button"
      @click="handleUnlock"
    >
      {{ props.statusLine }}
    </button>

    <template v-else-if="props.orders.length > 0">
      <div class="award-orders-section__columns" aria-hidden="true">
        <span>订单号</span>
        <span>账号</span>
        <span class="award-orders-section__col-right">付款</span>
        <span class="award-orders-section__col-right">时间</span>
        <span class="award-orders-section__col-right">状态</span>
        <span />
      </div>

      <div
        class="award-orders-section__scroll-frame"
        :class="{
          'award-orders-section__scroll-frame--can-up': canScrollUp,
          'award-orders-section__scroll-frame--can-down': canScrollDown,
        }"
      >
        <div ref="scrollBody" class="award-orders-section__scroll-body">
          <ul class="award-orders-section__list">
            <AwardOrderItem
              v-for="order in props.orders"
              :key="order.id"
              :order="order"
              :busy-kind="getOrderBusyKind(order.id)"
              :any-busy="hasAnyBusyAction"
              @pay="handlePay"
              @cancel="handleCancel"
              @retry="handleRetry"
            />
          </ul>
        </div>

        <span class="award-orders-section__fade award-orders-section__fade--top" aria-hidden="true" />
        <span class="award-orders-section__fade award-orders-section__fade--bottom" aria-hidden="true" />
        <span v-if="isScrollOverflowing" class="award-orders-section__rail" aria-hidden="true">
          <span class="award-orders-section__thumb" :style="scrollThumbStyle" />
        </span>
      </div>
    </template>

    <p v-else-if="props.loaded" class="award-orders-section__empty">暂无订单。</p>
  </section>
</template>

<style scoped src="./AwardOrdersSection.css"></style>
