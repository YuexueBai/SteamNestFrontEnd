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
  displayName,
  targetIdentifierText,
  createdAtText,
  fullCreatedAtText,
  fullExpiresAtText,
  fullPaidAtText,
  fullGiftedAtText,
  fullRefundedAtText,
  refundedAmountText,
  refundReasonText,
  purchaseStatusHint,
  priceText,
  steamPriceText,
  discountRateLabel,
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
        :title="`${displayName} · ${props.order.recipient_steam_id}`"
      >
        <span class="game-order-item__name">{{ displayName }}</span>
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
        <div v-if="steamPriceText" class="game-order-item__detail-row">
          <dt>Steam 价格</dt>
          <dd>
            {{ steamPriceText }}<template v-if="discountRateLabel"> · {{ discountRateLabel }}</template>
          </dd>
        </div>
        <div class="game-order-item__detail-row">
          <dt>购买内容</dt>
          <dd>
            <span>{{ displayName }}</span>
            <span v-if="targetIdentifierText" class="game-order-item__sub-mono">
              {{ targetIdentifierText }}
            </span>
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
        <div v-if="fullRefundedAtText" class="game-order-item__detail-row">
          <dt>退款时间</dt>
          <dd>
            <time :datetime="props.order.refunded_at || undefined">{{ fullRefundedAtText }}</time>
            <template v-if="refundedAmountText"> · {{ refundedAmountText }}</template>
          </dd>
        </div>
        <div v-if="props.order.refund_reference" class="game-order-item__detail-row">
          <dt>退款单号</dt>
          <dd class="game-order-item__mono">{{ props.order.refund_reference }}</dd>
        </div>
        <div v-if="refundReasonText" class="game-order-item__detail-row">
          <dt>退款原因</dt>
          <dd>{{ refundReasonText }}</dd>
        </div>
        <div v-if="props.order.purchase_reference" class="game-order-item__detail-row">
          <dt>Steam 交易号</dt>
          <dd class="game-order-item__mono">{{ props.order.purchase_reference }}</dd>
        </div>
        <div v-if="props.order.gift_id" class="game-order-item__detail-row">
          <dt>礼物单号</dt>
          <dd class="game-order-item__mono">{{ props.order.gift_id }}</dd>
        </div>
      </dl>

      <p v-if="purchaseStatusHint" class="game-order-item__hint" role="status">
        {{ purchaseStatusHint }}
      </p>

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
            @click="handlePay"
          >
            支付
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
