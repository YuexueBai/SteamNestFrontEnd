<script setup lang="ts">
import {
  type GamePurchaseDialogProps,
  useGamePurchaseDialogLogic,
} from './GamePurchaseDialog'

const props = withDefaults(defineProps<GamePurchaseDialogProps>(), {
  serviceName: '',
  providerId: null,
})

const emit = defineEmits<{
  close: []
  submit: [message: string]
  unauthorized: []
  forbidden: []
}>()

const {
  titleElementId,
  messageInputId,
  detailErrorMessage,
  giftMessage,
  gameTitle,
  fallbackInitial,
  coverImageUrl,
  shouldShowCover,
  currentPriceText,
  gameDescriptionText,
  giftMessageLength,
  isLoadingDetail,
  hasDetailError,
  canConfirmPurchase,
  loadGameDetail,
  handleRequestClose,
  handleDialogCancel,
  handleBackdropClick,
  handleCoverError,
  handleConfirmPurchase,
} = useGamePurchaseDialogLogic(props, emit)

defineExpose({ reloadDetail: loadGameDetail })
</script>

<template>
  <dialog
    ref="dialogElement"
    class="game-purchase-dialog"
    aria-modal="true"
    :aria-labelledby="titleElementId"
    @cancel.prevent="handleDialogCancel"
    @click="handleBackdropClick"
  >
    <div class="game-purchase-dialog__panel">
      <header class="game-purchase-dialog__header">
        <h2 :id="titleElementId" class="game-purchase-dialog__title">确认赠送</h2>
        <button
          ref="closeButtonElement"
          class="game-purchase-dialog__close"
          type="button"
          aria-label="关闭"
          :disabled="props.submitting"
          @click="handleRequestClose"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <path d="M2 2l10 10M12 2 2 12" />
          </svg>
        </button>
      </header>

      <div v-if="isLoadingDetail" class="game-purchase-dialog__body">
        <p class="game-purchase-dialog__loading-text" role="status">正在确认价格…</p>
        <div class="game-purchase-dialog__skeleton" aria-hidden="true">
          <span class="game-purchase-dialog__skeleton-line is-wide" />
          <span class="game-purchase-dialog__skeleton-line is-narrow" />
          <span class="game-purchase-dialog__skeleton-line is-medium" />
        </div>
      </div>

      <div v-else-if="hasDetailError" class="game-purchase-dialog__body">
        <p class="game-purchase-dialog__alert" role="alert">
          <span class="game-purchase-dialog__alert-mark" aria-hidden="true">!</span>
          <span>{{ detailErrorMessage }}</span>
        </p>
        <div class="game-purchase-dialog__retry">
          <button
            class="game-purchase-dialog__button is-secondary"
            type="button"
            @click="loadGameDetail"
          >
            重试
          </button>
        </div>
      </div>

      <div v-else class="game-purchase-dialog__body">
        <div class="game-purchase-dialog__game">
          <span class="game-purchase-dialog__cover" aria-hidden="true">
            <img
              v-if="shouldShowCover"
              :src="coverImageUrl"
              alt=""
              loading="lazy"
              decoding="async"
              referrerpolicy="no-referrer"
              @error="handleCoverError"
            />
            <span v-else>{{ fallbackInitial }}</span>
          </span>
          <span class="game-purchase-dialog__game-meta">
            <span class="game-purchase-dialog__game-name">{{ gameTitle }}</span>
            <span class="game-purchase-dialog__game-price">{{ currentPriceText }}</span>
          </span>
        </div>

        <p v-if="gameDescriptionText" class="game-purchase-dialog__description">
          {{ gameDescriptionText }}
        </p>

        <dl class="game-purchase-dialog__details">
          <div class="game-purchase-dialog__detail-row">
            <dt class="game-purchase-dialog__detail-label">收礼账号</dt>
            <dd class="game-purchase-dialog__detail-value">{{ props.recipientSteamId }}</dd>
          </div>
          <div v-if="props.serviceName" class="game-purchase-dialog__detail-row">
            <dt class="game-purchase-dialog__detail-label">服务账号</dt>
            <dd class="game-purchase-dialog__detail-value">{{ props.serviceName }}</dd>
          </div>
        </dl>

        <div class="game-purchase-dialog__field">
          <label class="game-purchase-dialog__field-label" :for="messageInputId">
            留言 <span class="game-purchase-dialog__field-optional">可选</span>
          </label>
          <textarea
            :id="messageInputId"
            ref="messageTextareaElement"
            v-model="giftMessage"
            class="game-purchase-dialog__textarea"
            maxlength="512"
            placeholder="最多 512 字"
            spellcheck="false"
          />
          <div class="game-purchase-dialog__char-count">{{ giftMessageLength }} / 512</div>
        </div>

        <p class="game-purchase-dialog__hint">下单后 15 分钟内完成支付，超时释放预扣余额。</p>

        <p v-if="props.error" class="game-purchase-dialog__alert" role="alert">
          <span class="game-purchase-dialog__alert-mark" aria-hidden="true">!</span>
          <span>{{ props.error }}</span>
        </p>
      </div>

      <footer class="game-purchase-dialog__actions">
        <button
          class="game-purchase-dialog__button is-secondary"
          type="button"
          :disabled="props.submitting"
          @click="handleRequestClose"
        >
          取消
        </button>
        <button
          class="game-purchase-dialog__button is-paper"
          type="button"
          :disabled="!canConfirmPurchase"
          :aria-busy="props.submitting"
          @click="handleConfirmPurchase"
        >
          {{ props.submitting ? '下单中…' : '确认下单' }}
        </button>
      </footer>
    </div>
  </dialog>
</template>

<style scoped src="./GamePurchaseDialog.css"></style>
