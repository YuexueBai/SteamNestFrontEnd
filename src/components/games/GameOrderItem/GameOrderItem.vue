<script setup lang="ts">
import type { GameOrder } from '@/types/orders'

import GiftStatusPill from '../GiftStatusPill/GiftStatusPill.vue'
import { type GameOrderItemProps, useGameOrderItemLogic } from './GameOrderItem'

const props = defineProps<GameOrderItemProps>()

const emit = defineEmits<{
  pay: [order: GameOrder]
  cancel: [order: GameOrder]
  retry: [order: GameOrder]
}>()

const {
  createdAtText,
  expiresAtText,
  priceText,
  errorMessage,
  isBusy,
  shouldShowActions,
  handlePay,
  handleCancel,
  handleRetry,
} = useGameOrderItemLogic(props, emit)
</script>

<template>
  <li class="game-order-item">
    <article class="game-order-item__main">
      <header class="game-order-item__header">
        <strong class="game-order-item__name">{{ props.order.game_name }}</strong>
        <GiftStatusPill :status="props.order.status" />
      </header>

      <div class="game-order-item__meta">
        <span>{{ priceText }} · {{ props.order.recipient_steam_id }}</span>
        <time v-if="createdAtText" :datetime="props.order.created_at">
          {{ createdAtText }}
        </time>
      </div>

      <p
        v-if="props.order.status === 'pending_payment' && expiresAtText"
        class="game-order-item__note"
      >
        请在 {{ expiresAtText }} 前支付。
      </p>

      <p v-if="props.order.message" class="game-order-item__note">
        留言：{{ props.order.message }}
      </p>

      <p v-if="errorMessage" class="game-order-item__error" role="alert">
        <span class="game-order-item__alert-mark" aria-hidden="true">!</span>
        <span>{{ errorMessage }}</span>
      </p>
    </article>

    <div v-if="shouldShowActions" class="game-order-item__actions">
      <template v-if="props.order.status === 'pending_payment'">
        <button
          class="game-order-item__action is-paper"
          type="button"
          :disabled="isBusy"
          :aria-busy="props.busyKind === 'pay'"
          @click="handlePay"
        >
          {{ props.busyKind === 'pay' ? '支付中…' : '支付' }}
        </button>
        <button
          class="game-order-item__action is-secondary"
          type="button"
          :disabled="isBusy"
          :aria-busy="props.busyKind === 'cancel'"
          @click="handleCancel"
        >
          {{ props.busyKind === 'cancel' ? '取消中…' : '取消订单' }}
        </button>
      </template>

      <button
        v-else
        class="game-order-item__action is-paper"
        type="button"
        :disabled="isBusy"
        :aria-busy="props.busyKind === 'retry'"
        @click="handleRetry"
      >
        {{ props.busyKind === 'retry' ? '赠送中…' : '重试赠送' }}
      </button>
    </div>
  </li>
</template>

<style scoped src="./GameOrderItem.css"></style>
