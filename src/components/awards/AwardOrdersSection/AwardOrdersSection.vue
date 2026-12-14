<script setup lang="ts">
import OrdersSectionShell from '@/components/shared/OrdersSectionShell/OrdersSectionShell.vue'

import AwardOrderItem from '../AwardOrderItem/AwardOrderItem.vue'
import type { AwardOrdersSectionEmit, AwardOrdersSectionProps } from './AwardOrdersSection'
import { useAwardOrdersSectionLogic } from './AwardOrdersSection'

const props = defineProps<AwardOrdersSectionProps>()
const emit = defineEmits<AwardOrdersSectionEmit>()
const {
  titleId, columns, hasAnyBusyAction, getOrderBusyKind, handleCancel, handleRetry, handleRefresh, handleUnlock,
} = useAwardOrdersSectionLogic(props, emit)
</script>

<template>
  <OrdersSectionShell base-class="award-orders-section" title="我的奖励订单" :title-id="titleId" :status-text="props.statusLine" status-suffix="status" :loading="props.loading" :locked="props.locked"
    :locked-text="props.statusLine" :columns="columns" :has-items="props.orders.length > 0" @refresh="handleRefresh" @unlock="handleUnlock">
    <AwardOrderItem v-for="order in props.orders" :key="order.id" :order="order" :busy-kind="getOrderBusyKind(order.id)" :any-busy="hasAnyBusyAction" @cancel="handleCancel" @retry="handleRetry" />
    <template #empty>
      <p v-if="props.loaded" class="award-orders-section__empty">暂无订单。</p>
</template>
  </OrdersSectionShell>
</template>
