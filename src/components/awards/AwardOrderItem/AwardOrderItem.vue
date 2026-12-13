<script setup lang="ts">
import AwardArt from '../AwardArt/AwardArt.vue'
import pointsCoinUrl from '../points-coin.svg'

import type { AwardOrderItemEmit, AwardOrderItemProps } from './AwardOrderItem'
import { useAwardOrderItemLogic } from './AwardOrderItem'

const props = defineProps<AwardOrderItemProps>()
const emit = defineEmits<AwardOrderItemEmit>()

const {
  isExpanded,
  detailId,
  orderNumberText,
  statusLabel,
  statusModifierClass,
  targetDisplayName,
  targetAccountTooltip,
  providerDisplayName,
  compactCreatedAt,
  formattedCreatedAt,
  formattedPaidAt,
  formattedDeliveredAt,
  formattedExpiresAt,
  formattedRefundedAt,
  refundedAmountText,
  refundReasonText,
  summaryPrice,
  formattedPrice,
  formattedRequiredPoints,
  orderErrorMessage,
  isActionBusy,
  canRetryDelivery,
  entries,
  hoveredEntryId,
  toggleExpanded,
  handleEntryMouseEnter,
  handleEntryMouseLeave,
  handlePay,
  handleCancel,
  handleRetry,
} = useAwardOrderItemLogic(props, emit)
</script>

<template>
  <li class="award-order-item" :class="{ 'award-order-item--expanded': isExpanded }">
    <button
      class="award-order-item__summary"
      type="button"
      :aria-expanded="isExpanded"
      :aria-controls="detailId"
      @click="toggleExpanded"
    >
      <span class="award-order-item__id">{{ orderNumberText }}</span>
      <span class="award-order-item__account" :title="targetAccountTooltip">
        {{ targetDisplayName }}
      </span>
      <span class="award-order-item__price" :title="formattedPrice">{{ summaryPrice }}</span>
      <time
        class="award-order-item__time"
        :datetime="props.order.created_at || undefined"
        :title="formattedCreatedAt || undefined"
      >
        {{ compactCreatedAt || '—' }}
      </time>
      <span class="award-order-item__status-cell">
        <span class="award-order-item__status" :class="statusModifierClass">{{ statusLabel }}</span>
      </span>
      <span class="award-order-item__chevron" aria-hidden="true">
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

    <div v-if="isExpanded" :id="detailId" class="award-order-item__details">
      <dl class="award-order-item__detail-grid">
        <div class="award-order-item__detail-row">
          <dt>订单号</dt>
          <dd class="award-order-item__mono">{{ orderNumberText }}</dd>
        </div>
        <div class="award-order-item__detail-row">
          <dt>付款金额</dt>
          <dd>{{ formattedPrice }}（{{ formattedRequiredPoints }} 点）</dd>
        </div>
        <div class="award-order-item__detail-row">
          <dt>收礼账号</dt>
          <dd>
            <span>{{ targetDisplayName }}</span>
            <span v-if="props.order.target_personaname" class="award-order-item__sub-mono">
              {{ props.order.target_steam_id }}
            </span>
          </dd>
        </div>
        <div class="award-order-item__detail-row">
          <dt>服务账号</dt>
          <dd>
            <span>{{ providerDisplayName }}</span>
            <span v-if="props.order.provider_nickname" class="award-order-item__sub-mono">
              {{ props.order.provider_steam_id }}
            </span>
          </dd>
        </div>
        <div v-if="formattedCreatedAt" class="award-order-item__detail-row">
          <dt>下单时间</dt>
          <dd>
            <time :datetime="props.order.created_at || undefined">{{ formattedCreatedAt }}</time>
          </dd>
        </div>
        <div
          v-if="props.order.status === 'pending_payment' && formattedExpiresAt"
          class="award-order-item__detail-row"
        >
          <dt>支付截止</dt>
          <dd>
            <time :datetime="props.order.expires_at || undefined">{{ formattedExpiresAt }}</time>
          </dd>
        </div>
        <div v-if="formattedPaidAt" class="award-order-item__detail-row">
          <dt>支付时间</dt>
          <dd>
            <time :datetime="props.order.paid_at || undefined">{{ formattedPaidAt }}</time>
          </dd>
        </div>
        <div v-if="formattedDeliveredAt" class="award-order-item__detail-row">
          <dt>交付时间</dt>
          <dd>
            <time :datetime="props.order.delivered_at || undefined">{{ formattedDeliveredAt }}</time>
          </dd>
        </div>
        <div v-if="props.order.payment_reference" class="award-order-item__detail-row">
          <dt>支付单号</dt>
          <dd class="award-order-item__mono">{{ props.order.payment_reference }}</dd>
        </div>
        <div v-if="formattedRefundedAt || refundedAmountText" class="award-order-item__detail-row">
          <dt>退款信息</dt>
          <dd>
            <time v-if="formattedRefundedAt" :datetime="props.order.refunded_at || undefined">
              {{ formattedRefundedAt }}
            </time>
            <template v-if="formattedRefundedAt && refundedAmountText"> · </template>
            <template v-if="refundedAmountText">{{ refundedAmountText }}</template>
          </dd>
        </div>
        <div v-if="props.order.refund_reference" class="award-order-item__detail-row">
          <dt>退款单号</dt>
          <dd class="award-order-item__mono">{{ props.order.refund_reference }}</dd>
        </div>
        <div v-if="refundReasonText" class="award-order-item__detail-row">
          <dt>退款原因</dt>
          <dd>{{ refundReasonText }}</dd>
        </div>
      </dl>

      <div v-if="entries.length > 0" class="award-order-item__entries-block">
        <p class="award-order-item__section-label">荣誉明细（{{ entries.length }} 项）</p>
        <ul class="award-order-item__entries">
          <li
            v-for="entry in entries"
            :key="entry.id"
            class="award-order-item__entry"
            :class="`award-order-item__entry--${entry.status}`"
            :title="entry.summaryText"
            @mouseenter="handleEntryMouseEnter(entry.id)"
            @mouseleave="handleEntryMouseLeave(entry.id)"
          >
            <div class="award-order-item__entry-main">
              <AwardArt
                :reactionid="entry.reactionid"
                :label="entry.title"
                :size="36"
                :muted="entry.status === 'failed'"
                :hovered="hoveredEntryId === entry.id"
              />
              <div class="award-order-item__entry-body">
                <span class="award-order-item__entry-title">{{ entry.title }}</span>
                <div class="award-order-item__entry-meta">
                  <span class="award-order-item__entry-points" :aria-label="`${entry.pointsText} 点`">
                    <img
                      class="award-order-item__entry-coin"
                      :src="pointsCoinUrl"
                      width="11"
                      height="11"
                      alt=""
                      aria-hidden="true"
                    />
                    <span>{{ entry.pointsText }}</span>
                  </span>
                  <span
                    class="award-order-item__entry-status"
                    :class="`award-order-item__entry-status--${entry.status}`"
                  >
                    {{ entry.statusLabel }}
                  </span>
                </div>
              </div>
            </div>
            <p v-if="entry.errorText" class="award-order-item__entry-error">
              {{ entry.errorText }}
            </p>
          </li>
        </ul>
      </div>

      <p v-if="orderErrorMessage" class="award-order-item__error" role="alert">
        {{ orderErrorMessage }}
      </p>

      <footer v-if="props.order.status === 'pending_payment'" class="award-order-item__actions">
        <button
          class="award-order-item__button award-order-item__button--primary"
          type="button"
          :disabled="isActionBusy"
          @click="handlePay"
        >
          支付
        </button>
        <button
          class="award-order-item__button award-order-item__button--secondary"
          type="button"
          :disabled="isActionBusy"
          @click="handleCancel"
        >
          {{ props.busyKind === 'cancel' ? '取消中…' : '取消订单' }}
        </button>
      </footer>

      <p v-else-if="props.order.status === 'delivering'" class="award-order-item__delivering">
        正在后台赠送社区荣誉，状态将自动更新…
      </p>

      <footer v-else-if="canRetryDelivery" class="award-order-item__actions">
        <button
          class="award-order-item__button award-order-item__button--primary"
          type="button"
          :disabled="isActionBusy"
          @click="handleRetry"
        >
          {{ props.busyKind === 'retry' ? '提交中…' : '重试交付' }}
        </button>
      </footer>
    </div>
  </li>
</template>

<style scoped src="./AwardOrderItem.css"></style>
