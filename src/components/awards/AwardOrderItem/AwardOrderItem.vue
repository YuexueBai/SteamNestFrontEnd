<script setup lang="ts">
import type { AwardOrderItemEmit, AwardOrderItemProps } from './AwardOrderItem'
import { useAwardOrderItemLogic } from './AwardOrderItem'

const props = defineProps<AwardOrderItemProps>()
const emit = defineEmits<AwardOrderItemEmit>()

const {
  statusLabel,
  statusModifierClass,
  targetDisplayName,
  providerDisplayName,
  formattedCreatedAt,
  formattedPrice,
  formattedRequiredPoints,
  orderErrorMessage,
  isActionBusy,
  canRetryDelivery,
  formatEntrySummary,
  handlePay,
  handleCancel,
  handleRetry,
} = useAwardOrderItemLogic(props, emit)
</script>

<template>
  <li class="award-order-item">
    <header class="award-order-item__header">
      <strong class="award-order-item__target">{{ targetDisplayName }}</strong>
      <span class="award-order-item__status" :class="statusModifierClass">{{ statusLabel }}</span>
    </header>

    <div class="award-order-item__meta">
      <span>{{ formattedPrice }} · {{ formattedRequiredPoints }} 点</span>
      <span>
        服务账号 {{ providerDisplayName
        }}<template v-if="formattedCreatedAt">
          · <time :datetime="props.order.created_at || undefined">{{ formattedCreatedAt }}</time>
        </template>
      </span>
    </div>

    <ul v-if="props.order.items.length > 0" class="award-order-item__entries">
      <li
        v-for="item in props.order.items"
        :key="item.id"
        class="award-order-item__entry"
        :class="{ 'award-order-item__entry--failed': item.status === 'failed' }"
      >
        {{ formatEntrySummary(item) }}
      </li>
    </ul>

    <p v-if="orderErrorMessage" class="award-order-item__error">
      {{ orderErrorMessage }}
    </p>

    <footer v-if="props.order.status === 'pending_payment'" class="award-order-item__actions">
      <button
        class="award-order-item__button award-order-item__button--primary"
        type="button"
        :disabled="isActionBusy"
        @click="handlePay"
      >
        {{ props.busyKind === 'pay' ? '支付中…' : '支付' }}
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
  </li>
</template>

<style scoped src="./AwardOrderItem.css"></style>
