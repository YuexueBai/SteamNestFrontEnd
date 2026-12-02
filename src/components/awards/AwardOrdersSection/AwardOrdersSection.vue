<script setup lang="ts">
import AwardOrderItem from '../AwardOrderItem/AwardOrderItem.vue'

import type { AwardOrdersSectionEmit, AwardOrdersSectionProps } from './AwardOrdersSection'
import { useAwardOrdersSectionLogic } from './AwardOrdersSection'

const props = defineProps<AwardOrdersSectionProps>()
const emit = defineEmits<AwardOrdersSectionEmit>()

const {
  titleId,
  hasAnyBusyAction,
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

    <ul v-else-if="props.orders.length > 0" class="award-orders-section__list">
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

    <p v-else-if="props.loaded" class="award-orders-section__empty">暂无订单。</p>
  </section>
</template>

<style scoped src="./AwardOrdersSection.css"></style>
