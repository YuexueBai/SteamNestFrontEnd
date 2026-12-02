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
  isMultipleConfirmAwards,
  confirmArtSize,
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
    <article class="award-confirm-dialog">
      <button
        ref="closeButtonRef"
        class="award-confirm-dialog__close"
        type="button"
        aria-label="关闭"
        :disabled="props.submitting"
        @click="handleCloseRequest"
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

      <template v-if="props.step === 'confirm'">
        <header>
          <h2 :id="titleId" class="award-confirm-dialog__title">确认送出</h2>
          <p class="award-confirm-dialog__description">{{ confirmSummaryText }}</p>
        </header>

        <div
          class="award-confirm-dialog__preview"
          :class="{ 'award-confirm-dialog__preview--many': isMultipleConfirmAwards }"
        >
          <figure
            v-for="award in props.confirmAwards"
            :key="award.reactionid"
            class="award-confirm-dialog__figure"
          >
            <AwardArt
              :reactionid="award.reactionid"
              :label="getAwardTitle(award)"
              :animated="false"
              :size="confirmArtSize"
            />
            <figcaption class="award-confirm-dialog__caption">
              {{ getAwardTitle(award) }}
            </figcaption>
          </figure>
        </div>

        <p class="award-confirm-dialog__price">{{ priceSummaryLine }}</p>
        <p
          class="award-confirm-dialog__error"
          role="alert"
          :class="{ 'award-confirm-dialog__error--empty': !props.error }"
        >
          {{ props.error }}
        </p>

        <footer class="award-confirm-dialog__actions">
          <button
            class="award-confirm-dialog__button award-confirm-dialog__button--secondary"
            type="button"
            :disabled="props.submitting"
            @click="handleCloseRequest"
          >
            返回
          </button>
          <button
            class="award-confirm-dialog__button award-confirm-dialog__button--primary"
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
            {{ props.submitting ? '赠送中…' : '送出荣誉' }}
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
            class="award-confirm-dialog__button award-confirm-dialog__button--primary"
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
