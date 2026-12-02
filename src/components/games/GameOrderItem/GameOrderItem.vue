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
  isExpanded,
  detailId,
  orderNumberText,
  createdAtText,
  fullCreatedAtText,
  fullExpiresAtText,
  fullPaidAtText,
  fullGiftedAtText,
  priceText,
  errorMessage,
  isBusy,
  shouldShowActions,
  toggleExpanded,
  handlePay,
  handleCancel,
  handleRetry,
} = useGameOrderItemLogic(props, emit)
</script>

<template>
  <li class="game-order-item" :class="{ 'game-order-item--expanded': isExpanded }">
    <button
      class="game-order-item__summary"
      type="button"
      :aria-expanded="isExpanded"
      :aria-controls="detailId"
      @click="toggleExpanded"
    >
      <span class="game-order-item__id">{{ orderNumberText }}</span>
      <span
        class="game-order-item__account-cell"
        :title="`${props.order.game_name} · ${props.order.recipient_steam_id}`"
      >
        <span class="game-order-item__name">{{ props.order.game_name }}</span>
        <span class="game-order-item__recipient">{{ props.order.recipient_steam_id }}</span>
      </span>
      <span class="game-order-item__price">{{ priceText }}</span>
      <time
        class="game-order-item__time"
        :datetime="props.order.created_at || undefined"
        :title="fullCreatedAtText || undefined"
      >
        {{ createdAtText || '—' }}
      </time>
      <span class="game-order-item__status-cell">
        <GiftStatusPill :status="props.order.status" />
      </span>
      <span class="game-order-item__chevron" aria-hidden="true">
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M2.75 4.5 6 7.75 9.25 4.5" />
        </svg>
      </span>
    </button>

    <div v-if="isExpanded" :id="detailId" class="game-order-item__details">
      <dl class="game-order-item__detail-grid">
        <div class="game-order-item__detail-row">
          <dt>订单号</dt>
          <dd class="game-order-item__mono">{{ orderNumberText }}</dd>
        </div>
        <div class="game-order-item__detail-row">
          <dt>付款金额</dt>
          <dd>{{ priceText }}</dd>
        </div>
        <div class="game-order-item__detail-row">
          <dt>游戏名称</dt>
          <dd>
            <span>{{ props.order.game_name }}</span>
            <span class="game-order-item__sub-mono">App {{ props.order.app_id }}</span>
          </dd>
        </div>
        <div class="game-order-item__detail-row">
          <dt>收礼账号</dt>
          <dd class="game-order-item__mono">{{ props.order.recipient_steam_id }}</dd>
        </div>
        <div v-if="props.order.service_steam_id" class="game-order-item__detail-row">
          <dt>服务账号</dt>
          <dd class="game-order-item__mono">{{ props.order.service_steam_id }}</dd>
        </div>
        <div v-if="fullCreatedAtText" class="game-order-item__detail-row">
          <dt>下单时间</dt>
          <dd>
            <time :datetime="props.order.created_at || undefined">{{ fullCreatedAtText }}</time>
          </dd>
        </div>
        <div
          v-if="props.order.status === 'pending_payment' && fullExpiresAtText"
          class="game-order-item__detail-row"
        >
          <dt>支付截止</dt>
          <dd>
            <time :datetime="props.order.expires_at || undefined">{{ fullExpiresAtText }}</time>
          </dd>
        </div>
        <div v-if="fullPaidAtText" class="game-order-item__detail-row">
          <dt>支付时间</dt>
          <dd>
            <time :datetime="props.order.paid_at || undefined">{{ fullPaidAtText }}</time>
          </dd>
        </div>
        <div v-if="fullGiftedAtText" class="game-order-item__detail-row">
          <dt>赠送时间</dt>
          <dd>
            <time :datetime="props.order.gifted_at || undefined">{{ fullGiftedAtText }}</time>
          </dd>
        </div>
        <div v-if="props.order.gift_id" class="game-order-item__detail-row">
          <dt>礼物单号</dt>
          <dd class="game-order-item__mono">{{ props.order.gift_id }}</dd>
        </div>
        <div
          v-if="props.order.message"
          class="game-order-item__detail-row game-order-item__detail-row--full"
        >
          <dt>赠礼留言</dt>
          <dd>{{ props.order.message }}</dd>
        </div>
        <div v-if="props.order.signature" class="game-order-item__detail-row">
          <dt>赠礼署名</dt>
          <dd>{{ props.order.signature }}</dd>
        </div>
      </dl>

      <p v-if="errorMessage" class="game-order-item__error" role="alert">
        <span class="game-order-item__alert-mark" aria-hidden="true">!</span>
        <span>{{ errorMessage }}</span>
      </p>

      <footer v-if="shouldShowActions" class="game-order-item__actions">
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
      </footer>
    </div>
  </li>
</template>

<style scoped src="./GameOrderItem.css"></style>
