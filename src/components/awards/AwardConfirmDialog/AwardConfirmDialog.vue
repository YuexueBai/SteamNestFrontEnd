<script setup lang="ts">
import { BaseDialog } from '@/framework'

import AwardArt from '../AwardArt/AwardArt.vue'

import type { AwardConfirmDialogEmit, AwardConfirmDialogProps } from './AwardConfirmDialog'
import { useAwardConfirmDialogLogic } from './AwardConfirmDialog'

const props = withDefaults(defineProps<AwardConfirmDialogProps>(), {
  offer: null,
  provider: null,
  order: null,
})

const emit = defineEmits<AwardConfirmDialogEmit>()

const {
  titleId,
  confirmSummaryText,
  priceSummaryLine,
  offlineNoticeText,
  confirmButtonLabel,
  confirmArtSize,
  confirmAwardRows,
  resultTitle,
  handleCloseRequest,
  handleDialogOpened,
  handleConfirmClick,
  getAwardTitle,
} = useAwardConfirmDialogLogic(props, emit)
</script>

<template>
  <BaseDialog
    :open="props.open"
    :busy="props.submitting"
    :aria-labelledby="titleId"
    @close="handleCloseRequest"
    @opened="handleDialogOpened"
  >
    <article ref="dialogCardRef" tabindex="-1" class="award-confirm-dialog">
      <template v-if="props.step === 'confirm'">
        <header>
          <h2 :id="titleId" class="award-confirm-dialog__title">确认订购</h2>
          <p class="award-confirm-dialog__description">{{ confirmSummaryText }}</p>
        </header>

        <div class="award-confirm-dialog__preview">
          <div
            v-for="(row, rowIndex) in confirmAwardRows"
            :key="rowIndex"
            class="award-confirm-dialog__preview-row"
          >
            <AwardArt
              v-for="award in row"
              :key="award.reactionid"
              :reactionid="award.reactionid"
              :label="getAwardTitle(award)"
              :title="getAwardTitle(award)"
              :aria-label="getAwardTitle(award)"
              :animated="false"
              :size="confirmArtSize"
            />
          </div>
        </div>

        <p class="award-confirm-dialog__price">{{ priceSummaryLine }}</p>
        <p v-if="offlineNoticeText" class="award-confirm-dialog__price">{{ offlineNoticeText }}</p>
        <p
          class="award-confirm-dialog__error"
          role="alert"
          :class="{ 'award-confirm-dialog__error--empty': !props.error }"
        >
          {{ props.error }}
        </p>

        <footer class="award-confirm-dialog__actions">
          <button
            class="award-confirm-dialog__button award-confirm-dialog__button--primary sn-btn sn-btn--paper sn-focus sn-focus--3"
            type="button"
            :disabled="props.submitting"
            @click="handleConfirmClick"
          >
            <svg
              v-if="props.submitting"
              class="award-confirm-dialog__spinner"
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
            >
              <circle
                cx="8"
                cy="8"
                r="6.2"
                stroke="currentColor"
                stroke-opacity=".35"
                stroke-width="2"
              />
              <path
                d="M14.2 8a6.2 6.2 0 0 0-6.2-6.2"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
              />
            </svg>
            {{ confirmButtonLabel }}
          </button>
        </footer>
      </template>

      <template v-else>
        <header>
          <h2 :id="titleId" class="award-confirm-dialog__title">{{ resultTitle }}</h2>
        </header>

        <div class="award-confirm-dialog__result-art">
          <AwardArt
            v-for="award in props.successAwards"
            :key="award.reactionid"
            :reactionid="award.reactionid"
            :label="getAwardTitle(award)"
            :animated="false"
            :size="52"
          />
        </div>

        <p class="award-confirm-dialog__result-text">{{ props.successText }}</p>
        <p class="award-confirm-dialog__result-detail">{{ props.successDetail }}</p>

        <footer class="award-confirm-dialog__actions award-confirm-dialog__actions--end">
          <button
            class="award-confirm-dialog__button award-confirm-dialog__button--primary sn-btn sn-btn--paper sn-focus sn-focus--3"
            type="button"
            @click="handleCloseRequest"
          >
            关闭
          </button>
        </footer>
      </template>
    </article>
  </BaseDialog>
</template>

<style scoped src="./AwardConfirmDialog.css"></style>
