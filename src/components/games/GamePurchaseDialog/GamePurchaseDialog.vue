<script setup lang="ts">
import { BaseDialog, SmartImage } from '@/framework'
import type { GameGiftQuote } from '@/types/games'

import {
  type GamePurchaseDialogProps,
  useGamePurchaseDialogLogic,
} from './GamePurchaseDialog'

const props = withDefaults(defineProps<GamePurchaseDialogProps>(), {
  option: null,
  quote: null,
  quoteStatus: 'idle',
  quoteError: '',
  serviceName: '',
  order: null,
})

const emit = defineEmits<{
  close: []
  submit: [quote: GameGiftQuote | null]
  'retry-quote': []
}>()

const {
  titleElementId,
  offlineNoticeText,
  isResultStep,
  resultTitle,
  resultStatusLabel,
  resultText,
  resultDetail,
  orderDisplayTitle,
  orderPriceText,
  orderRecipientSteamId,
  detailErrorMessage,
  gameTitle,
  optionKindBadge,
  coverCandidates,
  currentPriceText,
  steamPriceText,
  discountRateLabel,
  hasSiteDiscount,
  bundleDeductionText,
  quoteBlockedMessage,
  isLoadingDetail,
  hasDetailError,
  canConfirmPurchase,
  handleDialogOpened,
  handleRetryLoad,
  handleRequestClose,
  handleConfirmPurchase,
} = useGamePurchaseDialogLogic(props, emit)
</script>

<template>
  <BaseDialog
    :open="props.open"
    :busy="props.submitting"
    :aria-labelledby="titleElementId"
    @close="handleRequestClose"
    @opened="handleDialogOpened"
  >
    <div class="game-purchase-dialog__panel sn-dialog-surface">
      <header class="game-purchase-dialog__header">
        <h2 :id="titleElementId" class="game-purchase-dialog__title">
          {{ isResultStep ? resultTitle : '确认订购' }}
        </h2>
        <button
          ref="closeButtonElement"
          class="game-purchase-dialog__close sn-icon-btn sn-focus"
          type="button"
          aria-label="关闭"
          :disabled="props.submitting"
          @click="handleRequestClose"
        >
          <svg
            width="16"
            height="16"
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

      <template v-if="isResultStep && props.order">
        <div class="game-purchase-dialog__body">
          <div class="game-purchase-dialog__game">
            <span class="game-purchase-dialog__cover" aria-hidden="true">
              <SmartImage :sources="coverCandidates" :fallback-text="orderDisplayTitle" />
            </span>
            <span class="game-purchase-dialog__game-meta">
              <span class="game-purchase-dialog__game-title-row">
                <span class="game-purchase-dialog__game-name" :title="orderDisplayTitle">
                  {{ orderDisplayTitle }}
                </span>
                <span v-if="optionKindBadge" class="game-purchase-dialog__kind-tag">
                  {{ optionKindBadge }}
                </span>
              </span>
              <span v-if="orderPriceText" class="game-purchase-dialog__game-price">
                <span class="game-purchase-dialog__game-price-current">{{ orderPriceText }}</span>
              </span>
            </span>
          </div>

          <p class="game-purchase-dialog__result-text">{{ resultText }}</p>
          <p v-if="resultDetail" class="game-purchase-dialog__result-detail">
            {{ resultDetail }}
          </p>

          <dl class="game-purchase-dialog__details">
            <div class="game-purchase-dialog__detail-row">
              <dt class="game-purchase-dialog__detail-label">订单编号</dt>
              <dd class="game-purchase-dialog__detail-value">#{{ props.order.id }}</dd>
            </div>
            <div v-if="resultStatusLabel" class="game-purchase-dialog__detail-row">
              <dt class="game-purchase-dialog__detail-label">当前状态</dt>
              <dd class="game-purchase-dialog__detail-value">{{ resultStatusLabel }}</dd>
            </div>
            <div class="game-purchase-dialog__detail-row">
              <dt class="game-purchase-dialog__detail-label">收礼账号</dt>
              <dd class="game-purchase-dialog__detail-value">{{ orderRecipientSteamId }}</dd>
            </div>
            <div v-if="props.serviceName" class="game-purchase-dialog__detail-row">
              <dt class="game-purchase-dialog__detail-label">服务账号</dt>
              <dd class="game-purchase-dialog__detail-value">{{ props.serviceName }}</dd>
            </div>
          </dl>
        </div>

        <footer class="game-purchase-dialog__actions">
          <button
            ref="resultCloseButtonElement"
            class="game-purchase-dialog__button is-paper sn-btn sn-btn--paper sn-focus sn-focus--3"
            type="button"
            @click="handleRequestClose"
          >
            关闭
          </button>
        </footer>
      </template>

      <template v-else>
        <div v-if="isLoadingDetail" class="game-purchase-dialog__body">
        <p class="game-purchase-dialog__loading-text" role="status">
          正在核验实时价格与收礼资格…
        </p>
        <div class="game-purchase-dialog__skeleton" aria-hidden="true">
          <span class="game-purchase-dialog__skeleton-line is-wide" />
          <span class="game-purchase-dialog__skeleton-line is-narrow" />
          <span class="game-purchase-dialog__skeleton-line is-medium" />
        </div>
      </div>

      <div v-else-if="hasDetailError" class="game-purchase-dialog__body">
        <p class="game-purchase-dialog__alert sn-alert" role="alert">
          <span class="game-purchase-dialog__alert-mark sn-alert-mark" aria-hidden="true">!</span>
          <span>{{ detailErrorMessage }}</span>
        </p>
        <div class="game-purchase-dialog__retry">
          <button
            class="game-purchase-dialog__button is-secondary sn-btn sn-btn--secondary sn-focus sn-focus--3"
            type="button"
            @click="handleRetryLoad"
          >
            重试
          </button>
        </div>
      </div>

      <div v-else class="game-purchase-dialog__body">
        <div class="game-purchase-dialog__game">
          <span class="game-purchase-dialog__cover" aria-hidden="true">
            <SmartImage :sources="coverCandidates" :fallback-text="gameTitle" />
          </span>
          <span class="game-purchase-dialog__game-meta">
            <span class="game-purchase-dialog__game-title-row">
              <span class="game-purchase-dialog__game-name" :title="gameTitle">{{ gameTitle }}</span>
              <span v-if="optionKindBadge" class="game-purchase-dialog__kind-tag">
                {{ optionKindBadge }}
              </span>
            </span>
            <span v-if="!quoteBlockedMessage" class="game-purchase-dialog__game-price">
              <s v-if="hasSiteDiscount" class="game-purchase-dialog__game-price-original">
                {{ steamPriceText }}
              </s>
              <span class="game-purchase-dialog__game-price-current">{{ currentPriceText }}</span>
              <span
                v-if="hasSiteDiscount && discountRateLabel"
                class="game-purchase-dialog__game-discount"
              >
                {{ discountRateLabel }}
              </span>
            </span>
          </span>
        </div>

        <p v-if="quoteBlockedMessage" class="game-purchase-dialog__alert sn-alert" role="alert">
          <span class="game-purchase-dialog__alert-mark sn-alert-mark" aria-hidden="true">!</span>
          <span>{{ quoteBlockedMessage }}</span>
        </p>

        <dl class="game-purchase-dialog__details">
          <div v-if="bundleDeductionText" class="game-purchase-dialog__detail-row">
            <dt class="game-purchase-dialog__detail-label">捆绑包核算</dt>
            <dd class="game-purchase-dialog__detail-value">{{ bundleDeductionText }}</dd>
          </div>
          <div v-if="hasSiteDiscount && !quoteBlockedMessage" class="game-purchase-dialog__detail-row">
            <dt class="game-purchase-dialog__detail-label">应付金额</dt>
            <dd class="game-purchase-dialog__detail-value">
              {{ currentPriceText }}（Steam 价 {{ steamPriceText }} · {{ discountRateLabel }}）
            </dd>
          </div>
          <div class="game-purchase-dialog__detail-row">
            <dt class="game-purchase-dialog__detail-label">收礼账号</dt>
            <dd class="game-purchase-dialog__detail-value">{{ props.recipientSteamId }}</dd>
          </div>
          <div v-if="props.serviceName" class="game-purchase-dialog__detail-row">
            <dt class="game-purchase-dialog__detail-label">服务账号</dt>
            <dd class="game-purchase-dialog__detail-value">{{ props.serviceName }}</dd>
          </div>
          <div v-if="offlineNoticeText" class="game-purchase-dialog__detail-row">
            <dt class="game-purchase-dialog__detail-label">交易方式</dt>
            <dd class="game-purchase-dialog__detail-value">{{ offlineNoticeText }}</dd>
          </div>
        </dl>

        <p v-if="props.error" class="game-purchase-dialog__alert sn-alert" role="alert">
          <span class="game-purchase-dialog__alert-mark sn-alert-mark" aria-hidden="true">!</span>
          <span>{{ props.error }}</span>
        </p>
      </div>

        <footer class="game-purchase-dialog__actions">
          <button
            class="game-purchase-dialog__button is-secondary sn-btn sn-btn--secondary sn-focus sn-focus--3"
            type="button"
            :disabled="props.submitting"
            @click="handleRequestClose"
          >
            取消
          </button>
          <button
            class="game-purchase-dialog__button is-paper sn-btn sn-btn--paper sn-focus sn-focus--3"
            type="button"
            :disabled="!canConfirmPurchase"
            :aria-busy="props.submitting"
            @click="handleConfirmPurchase"
          >
            {{ props.submitting ? '订购中…' : '确认订购' }}
          </button>
        </footer>
      </template>
    </div>
  </BaseDialog>
</template>

<style scoped src="./GamePurchaseDialog.css"></style>
