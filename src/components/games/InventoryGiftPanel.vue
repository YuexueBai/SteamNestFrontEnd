<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'

import type { ListStatus } from '@/types/games'
import type { GiftInventoryItem } from '@/types/gifts'
import { isGiftId, isSelfSteamId } from '@/utils/games'

import FriendPicker from './FriendPicker.vue'
import GiftInventoryPicker from './GiftInventoryPicker.vue'

const props = defineProps<{
  boundSteamId: string
  inventory: GiftInventoryItem[]
  inventoryStatus: ListStatus
  inventoryError: string
  submitting: boolean
  submitError: string
}>()

const emit = defineEmits<{
  send: [payload: { giftId: string; recipientSteamId: string; message: string }]
  'reload-inventory': []
}>()

const giftId = ref('')
const giftManual = ref(false)
const giftManualId = ref('')

const recipient = ref('')
const friendManual = ref(false)
const friendManualValue = ref('')

const message = ref('')
const formError = ref('')
const messageId = `sn-gift-message-${useId()}`

const effectiveGiftId = computed(() =>
  giftManual.value ? giftManualId.value.trim() : giftId.value,
)
const effectiveRecipient = computed(() =>
  friendManual.value ? friendManualValue.value.trim() : recipient.value,
)
const displayError = computed(() => formError.value || props.submitError)
const messageLength = computed(() => message.value.length)

watch(
  () => [props.inventoryStatus, props.inventory] as const,
  () => {
    if (props.inventoryStatus !== 'ready' || giftManual.value) return
    if (giftId.value && !props.inventory.some((item) => item.gift_id === giftId.value)) {
      giftId.value = ''
    }
  },
)

// 用户修改表单时清掉本次校验错误；服务端错误由页面在下次提交时清空。
watch([effectiveGiftId, effectiveRecipient, message], () => {
  if (formError.value) formError.value = ''
})

// 两种来源互斥：切换时清空另一侧，避免提交到错误礼物/收礼人。
function onGiftManual(value: boolean): void {
  giftManual.value = value
  if (value) giftId.value = ''
  else giftManualId.value = ''
}

function onFriendManual(value: boolean): void {
  friendManual.value = value
  if (value) recipient.value = ''
  else friendManualValue.value = ''
}

function validate(): string {
  if (!effectiveGiftId.value) return '请选择礼物或填写礼物 ID。'
  if (!isGiftId(effectiveGiftId.value)) return '礼物 ID 只能是 32 位以内的数字。'
  if (!effectiveRecipient.value) {
    return friendManual.value ? '请填写收礼好友的 SteamID64。' : '请选择收礼好友。'
  }
  if (isSelfSteamId(effectiveRecipient.value, props.boundSteamId)) {
    return '不能给自己赠送游戏。'
  }
  if (message.value.length > 512) return '留言最多 512 字。'
  return ''
}

function onSend(): void {
  if (props.submitting) return
  const error = validate()
  if (error) {
    formError.value = error
    return
  }
  formError.value = ''
  emit('send', {
    giftId: effectiveGiftId.value,
    recipientSteamId: effectiveRecipient.value,
    message: message.value.trim(),
  })
}

/** 成功后清空留言与收礼人，保留礼物来源。 */
function resetAfterSuccess(): void {
  message.value = ''
  recipient.value = ''
  friendManualValue.value = ''
  formError.value = ''
}

defineExpose({ resetAfterSuccess })
</script>

<template>
  <section class="sn-gift-form">
    <header class="sn-gift-head">
      <span class="sn-gift-label">赠送库存礼物</span>
    </header>

    <div class="sn-gift-body">
      <div class="sn-form-section">
        <GiftInventoryPicker
          :items="props.inventory"
          :status="props.inventoryStatus"
          :error="props.inventoryError"
          :selected-id="giftId"
          :manual="giftManual"
          :manual-id="giftManualId"
          @update:selected-id="giftId = $event"
          @update:manual="onGiftManual"
          @update:manual-id="giftManualId = $event"
          @reload="emit('reload-inventory')"
        />
      </div>

      <div class="sn-form-section">
        <FriendPicker
          :bound-steam-id="props.boundSteamId"
          :model-value="recipient"
          :manual="friendManual"
          :manual-value="friendManualValue"
          @update:model-value="recipient = $event"
          @update:manual="onFriendManual"
          @update:manual-value="friendManualValue = $event"
        />
      </div>

      <div class="sn-form-section">
        <div class="sn-form-head">
          <label class="sn-field-label" :for="messageId">留言</label>
          <span class="sn-form-meta">可选</span>
        </div>
        <textarea
          :id="messageId"
          v-model="message"
          class="sn-textarea"
          maxlength="512"
          placeholder="最多 512 字"
          spellcheck="false"
        />
        <div class="sn-char-count">{{ messageLength }} / 512</div>
      </div>

      <p v-if="displayError" class="sn-gift-error" role="alert">
        <span class="sn-alert-mark" aria-hidden="true">!</span>
        <span>{{ displayError }}</span>
      </p>

      <div class="sn-gift-actions">
        <button
          class="sn-gift-submit"
          type="button"
          :disabled="props.submitting"
          :aria-busy="props.submitting"
          @click="onSend"
        >
          {{ props.submitting ? '赠送中…' : '赠送游戏' }}
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.sn-gift-form {
  overflow: hidden;
  border-radius: var(--sn-r-card, 14px);
  background: linear-gradient(
    180deg,
    var(--sn-surface-top, #1c1c1e) 0%,
    var(--sn-surface, #19191b) 100%
  );
  color: var(--sn-text, #ededed);
  font-family: var(--sn-font, "Inter", "Segoe UI", "PingFang SC", system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
}

.sn-gift-form,
.sn-gift-form * {
  box-sizing: border-box;
}

.sn-gift-head {
  padding: 14px 20px 0;
}

.sn-gift-label {
  color: var(--sn-text-2, #a1a1a6);
  font-size: 12px;
  letter-spacing: 0.02em;
}

.sn-gift-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 14px 20px 18px;
}

.sn-form-section {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.sn-form-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.sn-field-label {
  color: var(--sn-text-2, #a1a1a6);
  font-size: 12px;
  font-weight: var(--sn-w-medium, 460);
}

.sn-form-meta {
  color: var(--sn-text-3, #85858b);
  font-size: 12px;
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
  text-align: right;
  color: var(--sn-text-3, #85858b);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.sn-gift-error {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin: 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--sn-danger-soft, rgba(229, 72, 77, 0.14));
  color: var(--sn-danger-text, #f0a3a6);
  font-size: 12px;
  line-height: 1.5;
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

.sn-gift-actions {
  display: flex;
  justify-content: flex-end;
}

.sn-gift-submit {
  height: 40px;
  padding: 0 18px;
  border: 0;
  border-radius: 9px;
  background: var(--sn-paper, #ededed);
  color: var(--sn-paper-ink, #101011);
  font: inherit;
  font-size: 13px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1;
  cursor: pointer;
  transition:
    background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    transform 140ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-gift-submit:hover:not(:disabled) {
  background: var(--sn-paper-hover, #f7f7f7);
}

.sn-gift-submit:active:not(:disabled) {
  transform: translateY(1px);
}

.sn-gift-submit:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 3px;
}

.sn-gift-submit:disabled {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text-3, #85858b);
  cursor: not-allowed;
}

@media (max-width: 700px) {
  .sn-gift-head {
    padding: 12px 16px 0;
  }

  .sn-gift-body {
    padding: 12px 16px 16px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sn-gift-submit {
    transition: none;
  }
}
</style>
