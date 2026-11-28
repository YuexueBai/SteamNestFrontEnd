<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { fetchGameDetail } from '@/api/games'
import { ApiError } from '@/api/http'
import type { GameDetail, GameSummary, ListStatus } from '@/types/games'
import {
  gameDescription,
  gameInitial,
  gamePriceText,
  gameStockText,
  safeImageUrl,
} from '@/utils/games'

const props = defineProps<{
  open: boolean
  token: string
  game: GameSummary | null
  recipientSteamId: string
  submitting: boolean
  error: string
}>()

const emit = defineEmits<{
  close: []
  submit: [message: string]
  unauthorized: []
  forbidden: []
}>()

const dialogRef = ref<HTMLDialogElement | null>(null)
const closeRef = ref<HTMLButtonElement | null>(null)
const messageRef = ref<HTMLTextAreaElement | null>(null)

const detail = ref<GameDetail | null>(null)
const detailStatus = ref<ListStatus>('idle')
const detailError = ref('')
const message = ref('')
const coverFailed = ref(false)

let sequence = 0
let disposed = false
let previousOverflow = ''
let scrollLocked = false

onMounted(() => {
  if (props.open) {
    message.value = ''
    void openDialog()
    void loadDetail()
  }
})

onBeforeUnmount(() => {
  disposed = true
  sequence += 1
  closeDialog()
})

const gameTitle = computed(() => detail.value?.name?.trim() || props.game?.name?.trim() || '')
const initial = computed(() => gameInitial(gameTitle.value))
const coverSrc = computed(() =>
  safeImageUrl(detail.value?.image_url ?? props.game?.image_url ?? null),
)
const showCover = computed(() => Boolean(coverSrc.value) && !coverFailed.value)
const priceText = computed(() => gamePriceText(detail.value?.price ?? null))
const stock = computed(() => Number(detail.value?.available_gifts ?? 0) || 0)
const stockText = computed(() => gameStockText(stock.value))
const description = computed(() => gameDescription(detail.value))
const messageLength = computed(() => message.value.length)

const showLoading = computed(
  () => detailStatus.value === 'idle' || detailStatus.value === 'loading',
)
const showError = computed(() => detailStatus.value === 'error')
const showReady = computed(() => detailStatus.value === 'ready')

const canConfirm = computed(
  () =>
    showReady.value &&
    detail.value !== null &&
    stock.value > 0 &&
    detail.value.price !== null &&
    detail.value.price.final_cents !== null &&
    !props.submitting,
)

watch(coverSrc, () => {
  coverFailed.value = false
})

function lockScroll(): void {
  if (scrollLocked) return
  previousOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  scrollLocked = true
}

function unlockScroll(): void {
  if (!scrollLocked) return
  document.body.style.overflow = previousOverflow
  scrollLocked = false
}

async function openDialog(): Promise<void> {
  const dialog = dialogRef.value
  if (!dialog) return
  if (!dialog.open) {
    try {
      dialog.showModal()
    } catch {
      dialog.setAttribute('open', '')
    }
  }
  lockScroll()
  await nextTick()
  closeRef.value?.focus()
}

function closeDialog(): void {
  const dialog = dialogRef.value
  if (dialog?.open) dialog.close()
  unlockScroll()
}

async function loadDetail(): Promise<void> {
  if (!props.game || !props.token) return

  const mySequence = ++sequence
  detail.value = null
  detailStatus.value = 'loading'
  detailError.value = ''

  try {
    const data = await fetchGameDetail(props.token, props.game.app_id)
    if (disposed || mySequence !== sequence) return
    detail.value = data
    detailStatus.value = 'ready'
    await nextTick()
    if (props.open && mySequence === sequence) messageRef.value?.focus()
  } catch (caught) {
    if (disposed || mySequence !== sequence) return
    if (caught instanceof ApiError && caught.status === 401) {
      emit('unauthorized')
      return
    }
    if (caught instanceof ApiError && caught.status === 403) {
      emit('forbidden')
      return
    }
    detailError.value =
      caught instanceof ApiError ? caught.message : '读取游戏信息失败，请稍后重试。'
    detailStatus.value = 'error'
  }
}

watch(
  () => props.open,
  async (open) => {
    if (open) {
      message.value = ''
      coverFailed.value = false
      await openDialog()
      void loadDetail()
    } else {
      sequence += 1
      closeDialog()
    }
  },
  { flush: 'post' },
)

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

function onConfirm(): void {
  if (!canConfirm.value) return
  emit('submit', message.value.trim())
}

defineExpose({ reloadDetail: loadDetail })
</script>

<template>
  <dialog
    ref="dialogRef"
    class="sn-purchase-dialog"
    aria-modal="true"
    aria-labelledby="sn-purchase-title"
    @cancel.prevent="onCancel"
    @click="onBackdrop"
  >
    <div class="sn-purchase-inner">
      <header class="sn-purchase-head">
        <h2 id="sn-purchase-title" class="sn-purchase-title">确认赠送</h2>
        <button
          ref="closeRef"
          class="sn-purchase-close"
          type="button"
          aria-label="关闭"
          :disabled="props.submitting"
          @click="requestClose"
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

      <div v-if="showLoading" class="sn-purchase-body">
        <p class="sn-purchase-loading-text" role="status">正在确认价格…</p>
        <div class="sn-purchase-skeleton" aria-hidden="true">
          <span class="sn-skeleton-line w-70" />
          <span class="sn-skeleton-line w-40" />
          <span class="sn-skeleton-line w-55" />
        </div>
      </div>

      <div v-else-if="showError" class="sn-purchase-body">
        <p class="sn-purchase-alert" role="alert">
          <span class="sn-alert-mark" aria-hidden="true">!</span>
          <span>{{ detailError }}</span>
        </p>
        <div class="sn-purchase-retry">
          <button class="sn-btn is-secondary" type="button" @click="loadDetail">重试</button>
        </div>
      </div>

      <div v-else class="sn-purchase-body">
        <div class="sn-purchase-game">
          <span class="sn-purchase-cover" aria-hidden="true">
            <img
              v-if="showCover"
              :src="coverSrc"
              alt=""
              loading="lazy"
              decoding="async"
              referrerpolicy="no-referrer"
              @error="coverFailed = true"
            />
            <span v-else>{{ initial }}</span>
          </span>
          <span class="sn-purchase-meta">
            <span class="sn-purchase-name">{{ gameTitle }}</span>
            <span class="sn-purchase-price">{{ priceText }}</span>
          </span>
          <span class="sn-purchase-stock">{{ stockText }}</span>
        </div>

        <p v-if="description" class="sn-purchase-desc">{{ description }}</p>

        <div class="sn-data-list">
          <div class="sn-data-row">
            <span class="sn-data-label">收礼账号</span>
            <span class="sn-data-value">{{ props.recipientSteamId }}</span>
          </div>
        </div>

        <div class="sn-field-block">
          <label class="sn-field-label" for="sn-purchase-message">
            留言 <span class="sn-field-meta">可选</span>
          </label>
          <textarea
            id="sn-purchase-message"
            ref="messageRef"
            v-model="message"
            class="sn-textarea"
            maxlength="512"
            placeholder="最多 512 字"
            spellcheck="false"
          />
          <div class="sn-char-count">{{ messageLength }} / 512</div>
        </div>

        <p class="sn-purchase-hint">下单后 15 分钟内完成支付，超时释放库存。</p>

        <p v-if="props.error" class="sn-purchase-alert" role="alert">
          <span class="sn-alert-mark" aria-hidden="true">!</span>
          <span>{{ props.error }}</span>
        </p>
      </div>

      <footer class="sn-purchase-actions">
        <button
          class="sn-btn is-secondary"
          type="button"
          :disabled="props.submitting"
          @click="requestClose"
        >
          取消
        </button>
        <button
          class="sn-btn is-paper"
          type="button"
          :disabled="!canConfirm"
          :aria-busy="props.submitting"
          @click="onConfirm"
        >
          {{ props.submitting ? '下单中…' : '确认下单' }}
        </button>
      </footer>
    </div>
  </dialog>
</template>

<style scoped>
.sn-purchase-dialog {
  width: auto;
  max-width: none;
  max-height: none;
  margin: auto;
  padding: 0;
  border: 0;
  background: transparent;
  color-scheme: dark;
  overflow: visible;
}

.sn-purchase-dialog::backdrop {
  background: rgba(0, 0, 0, 0.62);
}

.sn-purchase-inner {
  box-sizing: border-box;
  width: min(460px, calc(100vw - 24px));
  max-height: calc(100vh - 24px);
  overflow-y: auto;
  padding: 20px;
  border-radius: var(--sn-r-card, 14px);
  background: linear-gradient(
    180deg,
    var(--sn-surface-top, #1c1c1e) 0%,
    var(--sn-surface, #19191b) 100%
  );
  color: var(--sn-text, #ededed);
  font-family: var(--sn-font, "Inter", "Segoe UI", "PingFang SC", system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
  box-shadow: var(--sn-shadow-card, 0 22px 56px rgba(0, 0, 0, 0.42));
}

.sn-purchase-inner,
.sn-purchase-inner * {
  box-sizing: border-box;
}

.sn-purchase-head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.sn-purchase-title {
  flex: 1;
  margin: 0;
  color: var(--sn-text, #ededed);
  font-size: 19px;
  font-weight: var(--sn-w-medium, 460);
  letter-spacing: -0.005em;
  line-height: 1.35;
}

.sn-purchase-close {
  display: grid;
  flex: none;
  place-items: center;
  width: 28px;
  height: 28px;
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

.sn-purchase-close:hover:not(:disabled) {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
}

.sn-purchase-close:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

.sn-purchase-close:disabled {
  opacity: 0.5;
  cursor: default;
}

.sn-purchase-body {
  margin-top: 14px;
}

.sn-purchase-loading-text {
  margin: 0 0 12px;
  color: var(--sn-text-3, #85858b);
  font-size: 12.5px;
}

.sn-purchase-skeleton {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.sn-skeleton-line {
  height: 12px;
  border-radius: 4px;
  background: var(--sn-step-2, #232325);
  animation: sn-purchase-pulse 1.4s ease-in-out infinite alternate;
}

.sn-skeleton-line.w-70 {
  width: 70%;
}

.sn-skeleton-line.w-55 {
  width: 55%;
}

.sn-skeleton-line.w-40 {
  width: 40%;
}

.sn-purchase-game {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border-radius: 10px;
  background: var(--sn-step-1, #0f0f10);
}

.sn-purchase-cover {
  display: grid;
  flex: none;
  place-items: center;
  width: 56px;
  height: 42px;
  overflow: hidden;
  border-radius: 6px;
  background: var(--sn-step-3, #2a2a2d);
  color: var(--sn-text-3, #85858b);
  font-size: 20px;
  font-weight: var(--sn-w-strong, 520);
}

.sn-purchase-cover img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.sn-purchase-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.sn-purchase-name {
  overflow: hidden;
  color: var(--sn-text, #ededed);
  font-size: 14px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sn-purchase-price {
  margin-top: 2px;
  color: var(--sn-text-2, #a1a1a6);
  font-size: 13px;
}

.sn-purchase-stock {
  flex: none;
  margin-left: auto;
  color: var(--sn-text-3, #85858b);
  font-size: 12px;
  white-space: nowrap;
}

.sn-purchase-desc {
  display: -webkit-box;
  margin: 10px 0 0;
  overflow: hidden;
  color: var(--sn-text-3, #85858b);
  font-size: 12px;
  line-height: 1.55;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.sn-data-list {
  margin-top: 12px;
}

.sn-data-row {
  display: flex;
  align-items: baseline;
  gap: 16px;
  padding: 9px 0;
  font-size: 13px;
}

.sn-data-label {
  flex: none;
  width: 72px;
  color: var(--sn-text-3, #85858b);
  font-size: 12px;
}

.sn-data-value {
  min-width: 0;
  color: var(--sn-text, #ededed);
  font-family: var(--sn-mono, ui-monospace, Consolas, monospace);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.sn-field-block {
  margin-top: 12px;
}

.sn-field-label {
  display: block;
  margin-bottom: 6px;
  color: var(--sn-text-2, #a1a1a6);
  font-size: 12px;
  font-weight: var(--sn-w-medium, 460);
}

.sn-field-meta {
  margin-left: 4px;
  color: var(--sn-text-3, #85858b);
  font-size: 12px;
  font-weight: var(--sn-w-body, 380);
}

.sn-textarea {
  width: 100%;
  min-height: 82px;
  padding: 10px 12px;
  border: 0;
  border-radius: 8px;
  background: var(--sn-step-1, #0f0f10);
  color: var(--sn-text, #ededed);
  font: inherit;
  font-size: 13px;
  line-height: 1.6;
  resize: vertical;
}

.sn-textarea::placeholder {
  color: var(--sn-text-3, #85858b);
}

.sn-textarea:focus {
  outline: none;
  box-shadow:
    0 0 0 2px var(--sn-focus-ring, rgba(226, 96, 60, 0.62)),
    0 0 0 6px var(--sn-focus-ring-soft, rgba(226, 96, 60, 0.14));
}

.sn-char-count {
  margin-top: 4px;
  text-align: right;
  color: var(--sn-text-3, #85858b);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.sn-purchase-hint {
  margin: 10px 0 0;
  color: var(--sn-text-3, #85858b);
  font-size: 12px;
  line-height: 1.55;
}

.sn-purchase-alert {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 12px 0 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--sn-danger-soft, rgba(229, 72, 77, 0.14));
  color: var(--sn-danger-text, #f0a3a6);
  font-size: 12px;
  line-height: 1.5;
}

.sn-purchase-body > .sn-purchase-alert:first-child {
  margin-top: 0;
}

.sn-alert-mark {
  display: grid;
  flex: none;
  place-items: center;
  width: 15px;
  height: 15px;
  margin-top: 1px;
  border: 1px solid currentColor;
  border-radius: 3px;
  font-family: var(--sn-mono, ui-monospace, Consolas, monospace);
  font-size: 9px;
  font-weight: 600;
  line-height: 1;
}

.sn-purchase-retry {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
}

.sn-purchase-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 18px;
}

.sn-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 40px;
  padding: 0 16px;
  border: 0;
  border-radius: 9px;
  font: inherit;
  font-size: 13px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    transform 140ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-btn.is-secondary {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
}

.sn-btn.is-secondary:hover:not(:disabled) {
  background: var(--sn-step-4, #333336);
}

.sn-btn.is-paper {
  background: var(--sn-paper, #ededed);
  color: var(--sn-paper-ink, #101011);
}

.sn-btn.is-paper:hover:not(:disabled) {
  background: var(--sn-paper-hover, #f7f7f7);
}

.sn-btn:active:not(:disabled) {
  transform: translateY(1px);
}

.sn-btn:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 3px;
}

.sn-btn:disabled {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text-3, #85858b);
  cursor: not-allowed;
}

@keyframes sn-purchase-pulse {
  from {
    opacity: 0.5;
  }
  to {
    opacity: 0.9;
  }
}

@media (max-width: 480px) {
  .sn-purchase-inner {
    padding: 18px;
  }

  .sn-purchase-actions .sn-btn {
    flex: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sn-purchase-close,
  .sn-btn {
    transition: none;
  }

  .sn-skeleton-line {
    animation: none;
  }
}
</style>
