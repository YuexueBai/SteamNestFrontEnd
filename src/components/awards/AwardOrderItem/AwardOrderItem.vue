<script setup lang="ts">
import OrderItemShell from '@/components/shared/OrderItemShell/OrderItemShell.vue'

import AwardArt from '../AwardArt/AwardArt.vue'
import pointsCoinUrl from '../points-coin.svg'
import type { AwardOrderItemEmit, AwardOrderItemProps } from './AwardOrderItem'
import { useAwardOrderItemLogic } from './AwardOrderItem'

const props = defineProps<AwardOrderItemProps>()
const emit = defineEmits<AwardOrderItemEmit>()
const {
  isExpanded, detailId, orderNumberText, statusLabel, statusModifierClass, targetDisplayName,
  targetAccountTooltip, compactCreatedAt, summaryPrice, formattedPrice, formattedCreatedAt, detailRows,
  orderErrorMessage, offlinePendingHint, isActionBusy, canRetryDelivery, entries, hoveredEntryId,
  toggleExpanded, handleEntryMouseEnter, handleEntryMouseLeave, handleCancel, handleRetry,
} = useAwardOrderItemLogic(props, emit)
</script>

<template>
  <OrderItemShell base-class="award-order-item" :expanded="isExpanded" :detail-id="detailId" :rows="detailRows" @toggle="toggleExpanded">
    <template #summary>
      <span class="award-order-item__id">{{ orderNumberText }}</span>
      <span class="award-order-item__account" :title="targetAccountTooltip">{{ targetDisplayName }}</span>
      <span class="award-order-item__price" :title="formattedPrice">{{ summaryPrice }}</span>
      <time class="award-order-item__time" :datetime="props.order.created_at || undefined" :title="formattedCreatedAt || undefined">{{
        compactCreatedAt || '—' }}</time>
      <span class="award-order-item__status-cell">
        <span class="award-order-item__status" :class="statusModifierClass">{{ statusLabel }}</span>
      </span>
</template>
    <div v-if="entries.length > 0" class="award-order-item__entries-block">
      <p class="award-order-item__section-label">荣誉明细（{{ entries.length }} 项）</p>
      <ul class="award-order-item__entries">
        <li v-for="entry in entries" :key="entry.id" class="award-order-item__entry" :class="`award-order-item__entry--${entry.status}`" :title="entry.summaryText" @mouseenter="handleEntryMouseEnter(entry.id)"
          @mouseleave="handleEntryMouseLeave(entry.id)">
          <div class="award-order-item__entry-main">
            <AwardArt :reactionid="entry.reactionid" :label="entry.title" :size="36" :muted="entry.status === 'failed'" :hovered="hoveredEntryId === entry.id" />
            <div class="award-order-item__entry-body">
              <span class="award-order-item__entry-title">{{ entry.title }}</span>
              <div class="award-order-item__entry-meta">
                <span class="award-order-item__entry-points" :aria-label="`${entry.pointsText} 点`">
                  <img class="award-order-item__entry-coin" :src="pointsCoinUrl" width="11" height="11" alt="" aria-hidden="true" />
                  <span>{{ entry.pointsText }}</span>
                </span>
                <span class="award-order-item__entry-status" :class="`award-order-item__entry-status--${entry.status}`">{{ entry.statusLabel }}</span>
              </div>
            </div>
          </div>
          <p v-if="entry.errorText" class="award-order-item__entry-error">{{ entry.errorText }}</p>
        </li>
      </ul>
    </div>
    <p v-if="offlinePendingHint" class="award-order-item__delivering" role="status">{{ offlinePendingHint }}</p>
    <p v-if="orderErrorMessage" class="award-order-item__error" role="alert">{{ orderErrorMessage }}</p>
    <footer v-if="props.order.status === 'pending_payment'" class="award-order-item__actions">
      <button class="award-order-item__button award-order-item__button--secondary" type="button" :disabled="isActionBusy" @click="handleCancel">
        {{ props.busyKind === 'cancel' ? '取消中…' : '取消订单' }}
      </button>
    </footer>
    <p v-else-if="props.order.status === 'delivering'" class="award-order-item__delivering">正在后台赠送社区荣誉，状态将自动更新…</p>
    <footer v-else-if="canRetryDelivery" class="award-order-item__actions">
      <button class="award-order-item__button award-order-item__button--primary" type="button" :disabled="isActionBusy" @click="handleRetry">
        {{ props.busyKind === 'retry' ? '提交中…' : '重试交付' }}
      </button>
    </footer>
  </OrderItemShell>
</template>
