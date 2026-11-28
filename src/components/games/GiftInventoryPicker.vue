<script setup lang="ts">
import { computed, useId } from 'vue'

import type { ListStatus } from '@/types/games'
import type { GiftInventoryItem } from '@/types/gifts'
import { gameInitial, safeImageUrl } from '@/utils/games'

const props = defineProps<{
  items: GiftInventoryItem[]
  status: ListStatus
  error: string
  selectedId: string
  manual: boolean
  manualId: string
}>()

const emit = defineEmits<{
  'update:selectedId': [value: string]
  'update:manual': [value: boolean]
  'update:manualId': [value: string]
  reload: []
}>()

const uid = useId()
const radioName = `sn-gift-${uid}`
const manualInputId = `sn-gift-manual-${uid}`

const selected = computed({
  get: () => props.selectedId,
  set: (value: string) => emit('update:selectedId', value),
})

const manual = computed({
  get: () => props.manual,
  set: (value: boolean) => emit('update:manual', value),
})

const manualId = computed({
  get: () => props.manualId,
  set: (value: string) => emit('update:manualId', value),
})

const waiting = computed(() => props.status === 'idle' || props.status === 'loading')
const showNotice = computed(
  () =>
    !props.manual &&
    (props.status === 'error' || (props.status === 'ready' && props.items.length === 0)),
)
const noticeText = computed(() => {
  if (props.status === 'error') {
    return props.error || '无法读取 Steam 库存：请将库存设为公开。'
  }
  return '库存中没有可赠送的礼物。'
})

function itemName(item: GiftInventoryItem): string {
  if (item.game_name?.trim()) return item.game_name.trim()
  return item.app_id !== null ? `App ${item.app_id}` : 'Steam 礼物'
}

function itemInitial(item: GiftInventoryItem): string {
  return gameInitial(itemName(item))
}

function coverUrl(item: GiftInventoryItem): string {
  return safeImageUrl(item.icon_url)
}

function onManualInput(event: Event): void {
  const input = event.target as HTMLInputElement
  manualId.value = input.value.replace(/\D/g, '').slice(0, 32)
}
</script>

<template>
  <div class="sn-picker">
    <div class="sn-form-head">
      <span class="sn-field-label">礼物</span>
      <span v-if="props.status === 'ready'" class="sn-form-meta">
        库存 {{ props.items.length }} 份
      </span>
      <span v-else-if="waiting" class="sn-form-meta">读取库存中…</span>
    </div>

    <template v-if="props.manual">
      <label class="sn-field-label" :for="manualInputId">礼物 ID</label>
      <input
        :id="manualInputId"
        class="sn-field"
        type="text"
        inputmode="numeric"
        maxlength="32"
        placeholder="32 位以内的数字"
        autocomplete="off"
        spellcheck="false"
        :value="props.manualId"
        @input="onManualInput"
      />
      <p class="sn-hint">手动填写时仍由 Steam 校验礼物归属与好友关系。</p>
    </template>

    <template v-else>
      <div v-if="waiting && props.items.length === 0" class="sn-picker-skeleton" aria-hidden="true">
        <span v-for="index in 3" :key="index" class="sn-picker-skeleton-row" />
      </div>

      <div v-else-if="showNotice" class="sn-picker-notice">
        <p :role="props.status === 'error' ? 'alert' : undefined">{{ noticeText }}</p>
        <button class="sn-mini-btn" type="button" @click="emit('reload')">重新加载</button>
      </div>

      <div v-else-if="props.items.length > 0" class="sn-picker-list">
        <label
          v-for="item in props.items"
          :key="item.gift_id"
          class="sn-picker-row"
          :class="{ 'is-selected': selected === item.gift_id }"
        >
          <input
            type="radio"
            :name="radioName"
            :value="item.gift_id"
            :checked="selected === item.gift_id"
            @change="selected = item.gift_id"
          />
          <span class="sn-picker-cover" aria-hidden="true">
            <img
              v-if="coverUrl(item)"
              :src="coverUrl(item)"
              alt=""
              loading="lazy"
              decoding="async"
              referrerpolicy="no-referrer"
            />
            <span v-else>{{ itemInitial(item) }}</span>
          </span>
          <span class="sn-picker-meta">
            <span class="sn-picker-name">{{ itemName(item) }}</span>
            <span class="sn-picker-sub">gift_id {{ item.gift_id }}</span>
          </span>
        </label>
      </div>
    </template>

    <button class="sn-link-btn" type="button" @click="manual = !manual">
      {{ props.manual ? '从库存选择' : '手动填写礼物 ID' }}
    </button>
  </div>
</template>

<style scoped>
.sn-picker {
  display: flex;
  flex-direction: column;
  gap: 7px;
  color: var(--sn-text, #ededed);
  font-family: var(--sn-font, "Inter", "Segoe UI", "PingFang SC", system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
}

.sn-picker,
.sn-picker * {
  box-sizing: border-box;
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

.sn-field {
  width: 100%;
  height: 40px;
  padding: 0 12px;
  border: 0;
  border-radius: 8px;
  background: var(--sn-step-1, #0f0f10);
  color: var(--sn-text, #ededed);
  font: inherit;
  font-size: 13px;
}

.sn-field::placeholder {
  color: var(--sn-text-3, #85858b);
}

.sn-field:focus {
  outline: none;
  box-shadow:
    0 0 0 2px var(--sn-focus-ring, rgba(226, 96, 60, 0.62)),
    0 0 0 6px var(--sn-focus-ring-soft, rgba(226, 96, 60, 0.14));
}

.sn-hint {
  margin: 0;
  color: var(--sn-text-3, #85858b);
  font-size: 12px;
  line-height: 1.55;
}

.sn-picker-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 240px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--sn-step-4, #333336) transparent;
}

.sn-picker-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 9px;
  background: var(--sn-step-1, #0f0f10);
  cursor: pointer;
  transition: background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-picker-row:hover {
  background: var(--sn-step-2, #232325);
}

.sn-picker-row.is-selected {
  background: var(--sn-step-3, #2a2a2d);
}

.sn-picker-row input {
  flex: none;
  margin: 0;
  accent-color: var(--sn-accent, #e2603c);
}

.sn-picker-row:focus-within {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

.sn-picker-cover {
  display: grid;
  flex: none;
  place-items: center;
  width: 34px;
  height: 34px;
  overflow: hidden;
  border-radius: 6px;
  background: var(--sn-step-4, #333336);
  color: var(--sn-text-2, #a1a1a6);
  font-size: 12px;
  font-weight: var(--sn-w-medium, 460);
}

.sn-picker-cover img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.sn-picker-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.sn-picker-name {
  overflow: hidden;
  color: var(--sn-text, #ededed);
  font-size: 13px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sn-picker-sub {
  margin-top: 1px;
  color: var(--sn-text-3, #85858b);
  font-family: var(--sn-mono, ui-monospace, Consolas, monospace);
  font-size: 11px;
  line-height: 1.4;
}

.sn-picker-notice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 9px;
  background: var(--sn-step-1, #0f0f10);
}

.sn-picker-notice p {
  flex: 1;
  min-width: 160px;
  margin: 0;
  color: var(--sn-text-2, #a1a1a6);
  font-size: 12.5px;
  line-height: 1.5;
}

.sn-picker-notice p[role="alert"] {
  color: var(--sn-danger-text, #f0a3a6);
}

.sn-mini-btn {
  flex: none;
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: 7px;
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
  font: inherit;
  font-size: 12px;
  font-weight: var(--sn-w-medium, 460);
  cursor: pointer;
}

.sn-mini-btn:hover {
  background: var(--sn-step-4, #333336);
}

.sn-mini-btn:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

.sn-picker-skeleton {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.sn-picker-skeleton-row {
  height: 50px;
  border-radius: 9px;
  background: var(--sn-step-1, #0f0f10);
  animation: sn-picker-pulse 1.4s ease-in-out infinite alternate;
}

.sn-link-btn {
  align-self: flex-start;
  margin-top: 2px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--sn-text-2, #a1a1a6);
  font: inherit;
  font-size: 12.5px;
  text-decoration: underline;
  text-decoration-color: var(--sn-step-4, #333336);
  text-underline-offset: 3px;
  cursor: pointer;
}

.sn-link-btn:hover {
  color: var(--sn-text, #ededed);
}

.sn-link-btn:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 3px;
}

@keyframes sn-picker-pulse {
  from {
    opacity: 0.5;
  }
  to {
    opacity: 0.9;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sn-picker-row {
    transition: none;
  }

  .sn-picker-skeleton-row {
    animation: none;
  }
}
</style>
