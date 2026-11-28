<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId, watch } from 'vue'

import type { Award, AwardOffer, AwardOrder, AwardProviderView } from '@/types/awards'
import { awardTitle, formatCents, formatPoints, listPriceCents } from '@/utils/awards'

import AwardArt from './AwardArt.vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    step: 'confirm' | 'success'
    offer: AwardOffer | null
    provider: AwardProviderView | null
    confirmAwards: Award[]
    successAwards: Award[]
    selectedPoints: number
    submitting: boolean
    error: string
    order: AwardOrder | null
    successText: string
    successDetail: string
  }>(),
  {
    offer: null,
    provider: null,
    order: null,
  },
)

const emit = defineEmits<{
  close: []
  confirm: []
}>()

const dialogRef = ref<HTMLDialogElement | null>(null)
const closeRef = ref<HTMLButtonElement | null>(null)
const uid = useId()
const titleId = `${uid}-dialog-title`

const targetName = computed(
  () => props.offer?.target.personaname || props.offer?.target.steam_id || '',
)
const providerName = computed(
  () => props.provider?.nickname || props.provider?.steam_id || '',
)

const confirmText = computed(() => {
  const count = props.confirmAwards.length
  if (!count || !props.offer) return ''
  return `向 ${targetName.value} 送出以下 ${count} 个荣誉？`
})

const priceLine = computed(() => {
  if (!props.offer) return ''
  const list = listPriceCents(props.selectedPoints, props.offer)
  const amount = props.offer.free_mode
    ? '测试期免费'
    : `实付 ${formatCents(list, props.offer.currency)}`
  return `共 ${formatPoints(props.selectedPoints)} 点 · ${amount} · 服务账号 ${providerName.value}`
})

const confirmArtSize = computed(() => (props.confirmAwards.length > 1 ? 44 : 64))

watch(
  () => props.open,
  async (open) => {
    const dialog = dialogRef.value
    if (!dialog) return
    if (open) {
      if (!dialog.open) dialog.showModal()
      await nextTick()
      closeRef.value?.focus()
    } else if (dialog.open) {
      dialog.close()
    }
  },
)

watch(
  () => props.step,
  async () => {
    if (!props.open) return
    await nextTick()
    closeRef.value?.focus()
  },
)

onMounted(async () => {
  if (!props.open) return
  const dialog = dialogRef.value
  if (dialog && !dialog.open) dialog.showModal()
  await nextTick()
  closeRef.value?.focus()
})

function requestClose(): void {
  if (props.submitting) return
  emit('close')
}

function onCancel(): void {
  requestClose()
}

function onBackdrop(event: MouseEvent): void {
  if (event.target !== dialogRef.value) return
  requestClose()
}
</script>

<template>
  <dialog
    ref="dialogRef"
    class="sn-award-dialog"
    :aria-labelledby="titleId"
    @cancel.prevent="onCancel"
    @click="onBackdrop"
  >
    <div class="sn-award-dialog-inner">
      <button
        ref="closeRef"
        class="sn-dialog-close"
        type="button"
        aria-label="关闭"
        :disabled="props.submitting"
        @click="requestClose"
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">
          <path d="M2 2l10 10M12 2 2 12" />
        </svg>
      </button>

      <template v-if="props.step === 'confirm'">
        <h2 :id="titleId" class="sn-dialog-title">确认送出</h2>
        <p class="sn-dialog-desc">{{ confirmText }}</p>

        <div class="sn-confirm-art" :class="{ 'is-many': props.confirmAwards.length > 1 }">
          <figure v-for="award in props.confirmAwards" :key="award.reactionid" class="sn-confirm-art-item">
            <AwardArt
              :reactionid="award.reactionid"
              :label="awardTitle(award)"
              :animated="false"
              :size="confirmArtSize"
            />
            <figcaption>{{ awardTitle(award) }}</figcaption>
          </figure>
        </div>

        <p class="sn-dialog-price">{{ priceLine }}</p>
        <p class="sn-dialog-error" role="alert" :class="{ 'is-empty': !props.error }">
          {{ props.error }}
        </p>

        <div class="sn-dialog-actions">
          <button class="sn-dialog-btn is-secondary" type="button" :disabled="props.submitting" @click="requestClose">
            返回
          </button>
          <button class="sn-dialog-btn is-paper" type="button" :disabled="props.submitting" @click="emit('confirm')">
            <svg
              v-if="props.submitting"
              class="sn-dialog-spinner"
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
            >
              <circle cx="8" cy="8" r="6.2" stroke="currentColor" stroke-opacity=".35" stroke-width="2" />
              <path d="M14.2 8a6.2 6.2 0 0 0-6.2-6.2" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
            </svg>
            {{ props.submitting ? '赠送中…' : '送出荣誉' }}
          </button>
        </div>
      </template>

      <template v-else>
        <h2 :id="titleId" class="sn-dialog-title">已送出</h2>

        <div class="sn-success-art">
          <AwardArt
            v-for="award in props.successAwards"
            :key="award.reactionid"
            :reactionid="award.reactionid"
            :label="awardTitle(award)"
            :animated="false"
            :size="52"
          />
        </div>

        <p class="sn-success-text">{{ props.successText }}</p>
        <p class="sn-success-detail">{{ props.successDetail }}</p>

        <div class="sn-dialog-actions is-end">
          <button class="sn-dialog-btn is-paper" type="button" @click="requestClose">关闭</button>
        </div>
      </template>
    </div>
  </dialog>
</template>

<style scoped>
.sn-award-dialog {
  width: min(560px, calc(100vw - 48px));
  max-height: calc(100vh - 96px);
  padding: 0;
  border: 0;
  border-radius: var(--sn-r-card, 14px);
  background: var(--sn-surface, #19191b);
  color: var(--sn-text, #ededed);
  overflow: auto;
}

.sn-award-dialog::backdrop {
  background: rgba(0, 0, 0, 0.62);
}

.sn-award-dialog-inner {
  position: relative;
  box-sizing: border-box;
  padding: 24px;
  font-family: var(--sn-font, "Inter", "Segoe UI", "PingFang SC", system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
}

.sn-dialog-close {
  position: absolute;
  top: 12px;
  right: 12px;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: var(--sn-step-1, #0f0f10);
  color: var(--sn-text-2, #a1a1a6);
  cursor: pointer;
  transition:
    background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-dialog-close:hover:not(:disabled) {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
}

.sn-dialog-close:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

.sn-dialog-close:disabled {
  cursor: default;
  opacity: 0.5;
}

.sn-dialog-title {
  margin: 0 36px 8px 0;
  font-size: 19px;
  line-height: 1.35;
  font-weight: var(--sn-w-medium, 460);
}

.sn-dialog-desc {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.7;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-text-2, #a1a1a6);
}

.sn-confirm-art {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 12px;
  margin: 20px 0 16px;
}

.sn-confirm-art-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  max-width: 88px;
  margin: 0;
}

.sn-confirm-art-item figcaption {
  max-width: 88px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--sn-text-3, #85858b);
}

.sn-dialog-price {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--sn-text-2, #a1a1a6);
}

.sn-dialog-error {
  min-height: 18px;
  margin: 10px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--sn-danger-text, #f0a3a6);
}

.sn-dialog-error.is-empty {
  visibility: hidden;
}

.sn-dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 20px;
}

.sn-dialog-actions.is-end {
  margin-top: 24px;
}

.sn-dialog-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 40px;
  padding: 0 16px;
  border: 0;
  border-radius: 8px;
  font: inherit;
  font-size: 13px;
  font-weight: var(--sn-w-medium, 460);
  cursor: pointer;
  transition:
    background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    transform 140ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-dialog-btn.is-secondary {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
}

.sn-dialog-btn.is-secondary:hover:not(:disabled) {
  background: var(--sn-step-4, #333336);
}

.sn-dialog-btn.is-paper {
  background: var(--sn-paper, #ededed);
  color: var(--sn-paper-ink, #101011);
}

.sn-dialog-btn.is-paper:hover:not(:disabled) {
  background: var(--sn-paper-hover, #f7f7f7);
}

.sn-dialog-btn:active:not(:disabled) {
  transform: translateY(1px);
}

.sn-dialog-btn:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 3px;
}

.sn-dialog-btn:disabled {
  background: #2e2e31;
  color: #8e8e93;
  cursor: progress;
}

.sn-dialog-spinner {
  animation: sn-dialog-spin 700ms linear infinite;
}

.sn-success-art {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin: 20px 0 16px;
}

.sn-success-text {
  margin: 0 0 6px;
  font-size: 15px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1.5;
}

.sn-success-detail {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--sn-text-3, #85858b);
}

@keyframes sn-dialog-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 480px) {
  .sn-award-dialog {
    width: calc(100vw - 24px);
  }

  .sn-award-dialog-inner {
    padding: 20px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sn-dialog-spinner {
    animation: none;
  }

  .sn-dialog-btn,
  .sn-dialog-close {
    transition: none;
  }
}
</style>
