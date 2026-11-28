<script setup lang="ts">
import { computed } from 'vue'

import type { SteamGift } from '@/types/gifts'
import { formatGameDateTime, giftErrorText } from '@/utils/games'

import GiftStatusPill from './GiftStatusPill.vue'

const props = defineProps<{
  gift: SteamGift
}>()

const recipientName = computed(() => props.gift.recipient_name?.trim() || '')
const recipientLabel = computed(() => recipientName.value || props.gift.recipient_steam_id)
const created = computed(() => formatGameDateTime(props.gift.created_at))
const errorText = computed(() => giftErrorText(props.gift.error))

const machine = computed(() => {
  const parts = [`gift_id ${props.gift.gift_id}`]
  if (recipientName.value) parts.push(props.gift.recipient_steam_id)
  if (created.value) parts.push(created.value)
  return parts.join(' · ')
})
</script>

<template>
  <article class="sn-history-row">
    <div class="sn-history-top">
      <span class="sn-history-name">{{ recipientLabel }}</span>
      <GiftStatusPill kind="gift" :status="props.gift.status" />
    </div>

    <p class="sn-history-machine">{{ machine }}</p>

    <p v-if="props.gift.message" class="sn-history-message">
      留言：{{ props.gift.message }}
    </p>

    <p v-if="errorText" class="sn-history-error" role="alert">
      <span class="sn-alert-mark" aria-hidden="true">!</span>
      <span>{{ errorText }}</span>
    </p>
  </article>
</template>

<style scoped>
.sn-history-row {
  padding: 12px;
  border-radius: 9px;
  background: var(--sn-step-1, #0f0f10);
  color: var(--sn-text, #ededed);
  font-family: var(--sn-font, "Inter", "Segoe UI", "PingFang SC", system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
}

.sn-history-row,
.sn-history-row * {
  box-sizing: border-box;
}

.sn-history-top {
  display: flex;
  align-items: center;
  gap: 8px;
}

.sn-history-name {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  color: var(--sn-text, #ededed);
  font-size: 13px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sn-history-machine {
  margin: 4px 0 0;
  color: var(--sn-text-3, #85858b);
  font-family: var(--sn-mono, ui-monospace, Consolas, monospace);
  font-size: 11px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.sn-history-message {
  margin: 6px 0 0;
  color: var(--sn-text-2, #a1a1a6);
  font-size: 12.5px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}

.sn-history-error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 6px 0 0;
  color: var(--sn-danger-text, #f0a3a6);
  font-size: 12px;
  line-height: 1.5;
}

.sn-alert-mark {
  display: grid;
  flex: none;
  place-items: center;
  width: 14px;
  height: 14px;
  margin-top: 1px;
  border: 1px solid currentColor;
  border-radius: 3px;
  font-family: var(--sn-mono, ui-monospace, Consolas, monospace);
  font-size: 9px;
  font-weight: 600;
  line-height: 1;
}
</style>
