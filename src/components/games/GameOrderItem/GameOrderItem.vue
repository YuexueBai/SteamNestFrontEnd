<script setup lang="ts">
import OrderItemShell from '@/components/shared/OrderItemShell/OrderItemShell.vue'
import type { GameOrder } from '@/types/orders'

import GiftStatusPill from '../GiftStatusPill/GiftStatusPill.vue'
import { type GameOrderItemProps, useGameOrderItemLogic } from './GameOrderItem'

const props = defineProps<GameOrderItemProps>()
const emit = defineEmits<{ cancel: [order: GameOrder]; retry: [order: GameOrder] }>()
const {
  isExpanded, detailId, orderNumberText, displayName, createdAtText, fullCreatedAtText, detailRows,
  purchaseStatusHint, priceText, errorMessage, isActionBusy, shouldShowActions, toggleExpanded,
  handleCancel, handleRetry,
} = useGameOrderItemLogic(props, emit)
</script>

<template>
  <OrderItemShell base-class="game-order-item" :expanded="isExpanded" :detail-id="detailId" :rows="detailRows" @toggle="toggleExpanded">
    <template #summary>
      <span class="game-order-item__id">{{ orderNumberText }}</span>
      <span class="game-order-item__account-cell" :title="`${displayName} · ${props.order.recipient_steam_id}`">
        <span class="game-order-item__name">{{ displayName }}</span>
        <span class="game-order-item__recipient">{{ props.order.recipient_steam_id }}</span>
      </span>
      <span class="game-order-item__price">{{ priceText }}</span>
      <time class="game-order-item__time" :datetime="props.order.created_at || undefined" :title="fullCreatedAtText || undefined">{{ createdAtText ||
        '—' }}</time>
      <span class="game-order-item__status-cell"><GiftStatusPill :status="props.order.status" /></span>
</template>
    <p v-if="purchaseStatusHint" class="game-order-item__hint" role="status">{{ purchaseStatusHint }}</p>
    <p v-if="errorMessage" class="game-order-item__error" role="alert">
      <span class="game-order-item__alert-mark" aria-hidden="true">!</span><span>{{ errorMessage }}</span>
    </p>
    <footer v-if="shouldShowActions" class="game-order-item__actions">
      <button v-if="props.order.status === 'pending_payment'" class="game-order-item__action is-secondary" type="button" :disabled="isActionBusy" :aria-busy="props.busyKind === 'cancel'" @click="handleCancel">{{
        props.busyKind === 'cancel' ? '取消中…' : '取消订单' }}</button>
      <button v-else class="game-order-item__action is-paper" type="button" :disabled="isActionBusy" :aria-busy="props.busyKind === 'retry'" @click="handleRetry">{{ props.busyKind === 'retry' ? '赠送中…' : '重试赠送' }}</button>
    </footer>
  </OrderItemShell>
</template>
