<script setup lang="ts">
import { computed, onMounted, useId } from 'vue'

import { ApiError } from '@/api/http'
import { useIdentityGate } from '@/composables/useIdentityGate'
import { useSteamFriendsStore } from '@/stores/steamFriends'
import type { SteamFriend } from '@/types/steam'
import { gameInitial, safeImageUrl } from '@/utils/games'

const props = defineProps<{
  boundSteamId: string
  modelValue: string
  manual: boolean
  manualValue: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
  'update:manual': [value: boolean]
  'update:manualValue': [value: string]
}>()

const friends = useSteamFriendsStore()
const gate = useIdentityGate()

const uid = useId()
const radioName = `sn-friend-${uid}`
const manualInputId = `sn-friend-manual-${uid}`

const recipient = computed({
  get: () => props.modelValue,
  set: (value: string) => emit('update:modelValue', value),
})

const manual = computed({
  get: () => props.manual,
  set: (value: boolean) => emit('update:manual', value),
})

const manualValue = computed({
  get: () => props.manualValue,
  set: (value: string) => emit('update:manualValue', value),
})

const selectedInList = computed(() =>
  friends.items.some((friend) => friend.steam_id === props.modelValue),
)

const waiting = computed(() => friends.status === 'idle' || friends.status === 'loading')
const empty = computed(() => friends.status === 'ready' && friends.items.length === 0)
const showEmptyNotice = computed(
  () =>
    !props.manual &&
    ((friends.status === 'error' && friends.items.length === 0) || empty.value),
)
const noticeText = computed(() => {
  if (friends.status === 'error' && friends.items.length === 0) {
    return friends.error || '无法获取 Steam 好友列表。'
  }
  return '尚未同步好友。'
})

const metaText = computed(() => {
  if (waiting.value) return '同步中…'
  if (friends.status === 'error') return '同步失败'
  if (friends.status === 'ready') return `已同步 ${friends.items.length} 位好友`
  return ''
})

function friendName(friend: SteamFriend): string {
  return friend.personaname?.trim() || friend.steam_id
}

function friendInitial(friend: SteamFriend): string {
  return gameInitial(friendName(friend))
}

function friendAvatar(friend: SteamFriend): string {
  return safeImageUrl(friend.avatar_url)
}

async function loadFriends(refresh: boolean): Promise<void> {
  try {
    await friends.load(refresh)
  } catch (caught) {
    if (caught instanceof ApiError && caught.status === 401) {
      gate.handleUnauthorized()
    }
  }
}

onMounted(() => {
  if (friends.status === 'idle') void loadFriends(false)
})
</script>

<template>
  <div class="sn-friend-picker">
    <div class="sn-form-head">
      <span class="sn-field-label">收礼好友</span>
      <span v-if="metaText" class="sn-form-meta">{{ metaText }}</span>
    </div>

    <template v-if="props.manual">
      <label class="sn-field-label" :for="manualInputId">SteamID64 或个人资料链接</label>
      <input
        :id="manualInputId"
        v-model="manualValue"
        class="sn-field"
        type="text"
        maxlength="256"
        placeholder="7656119… 或 steamcommunity.com/profiles/…"
        autocomplete="off"
        spellcheck="false"
      />
      <p class="sn-hint">支持 17 位 SteamID64、个人资料链接与 STEAM_0 格式。</p>
    </template>

    <template v-else>
      <div v-if="waiting && friends.items.length === 0" class="sn-friend-skeleton" aria-hidden="true">
        <span class="sn-friend-skeleton-row" />
        <span class="sn-friend-skeleton-row" />
      </div>

      <div v-else-if="showEmptyNotice" class="sn-friend-notice">
        <p :role="friends.status === 'error' ? 'alert' : undefined">{{ noticeText }}</p>
        <button class="sn-mini-btn" type="button" @click="loadFriends(true)">
          {{ friends.status === 'error' ? '重新同步' : '同步好友' }}
        </button>
      </div>

      <template v-else>
        <p v-if="friends.status === 'error' && friends.items.length > 0" class="sn-friend-alert" role="alert">
          <span>{{ friends.error }}</span>
          <button class="sn-inline-btn" type="button" @click="loadFriends(true)">重试</button>
        </p>

        <div v-if="friends.items.length > 0" class="sn-friend-list">
          <label
            v-for="friend in friends.items"
            :key="friend.steam_id"
            class="sn-friend-option"
            :class="{
              'is-selected': props.modelValue === friend.steam_id,
              'is-self': friend.steam_id === props.boundSteamId,
            }"
          >
            <input
              type="radio"
              :name="radioName"
              :value="friend.steam_id"
              :checked="props.modelValue === friend.steam_id"
              :disabled="friend.steam_id === props.boundSteamId"
              @change="recipient = friend.steam_id"
            />
            <span class="sn-friend-avatar" aria-hidden="true">
              <img
                v-if="friendAvatar(friend)"
                :src="friendAvatar(friend)"
                alt=""
                loading="lazy"
                decoding="async"
                referrerpolicy="no-referrer"
              />
              <span v-else>{{ friendInitial(friend) }}</span>
            </span>
            <span class="sn-friend-meta">
              <span class="sn-friend-name">{{ friendName(friend) }}</span>
              <span class="sn-friend-id">{{ friend.steam_id }}</span>
            </span>
            <span v-if="friend.steam_id === props.boundSteamId" class="sn-friend-self">自己</span>
            <span v-else-if="friend.persona_state === 1" class="sn-friend-online">在线</span>
          </label>
        </div>

        <div
          v-if="props.modelValue && !selectedInList"
          class="sn-friend-row"
        >
          <span class="sn-friend-avatar" aria-hidden="true">?</span>
          <span class="sn-friend-meta">
            <span class="sn-friend-name">已填写收礼人</span>
            <span class="sn-friend-id">{{ props.modelValue }}</span>
          </span>
        </div>
      </template>
    </template>

    <button class="sn-link-btn" type="button" @click="manual = !manual">
      {{ props.manual ? '从好友中选择' : '手动输入 SteamID64' }}
    </button>
  </div>
</template>

<style scoped>
.sn-friend-picker {
  display: flex;
  flex-direction: column;
  gap: 7px;
  color: var(--sn-text, #ededed);
  font-family: var(--sn-font, "Inter", "Segoe UI", "PingFang SC", system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
}

.sn-friend-picker,
.sn-friend-picker * {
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

.sn-friend-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 240px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--sn-step-4, #333336) transparent;
}

.sn-friend-option {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 9px;
  background: var(--sn-step-1, #0f0f10);
  cursor: pointer;
  transition: background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-friend-option:hover {
  background: var(--sn-step-2, #232325);
}

.sn-friend-option.is-selected {
  background: var(--sn-step-3, #2a2a2d);
}

.sn-friend-option.is-self {
  opacity: 0.55;
  cursor: default;
}

.sn-friend-option.is-self:hover {
  background: var(--sn-step-1, #0f0f10);
}

.sn-friend-option input {
  flex: none;
  margin: 0;
  accent-color: var(--sn-accent, #e2603c);
}

.sn-friend-option:focus-within {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

.sn-friend-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 10px;
  border-radius: 9px;
  background: var(--sn-step-1, #0f0f10);
}

.sn-friend-avatar {
  display: grid;
  flex: none;
  place-items: center;
  width: 34px;
  height: 34px;
  overflow: hidden;
  border-radius: 8px;
  background: var(--sn-step-3, #2a2a2d);
  color: var(--sn-text-2, #a1a1a6);
  font-size: 12px;
  font-weight: var(--sn-w-medium, 460);
}

.sn-friend-avatar img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.sn-friend-meta {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.sn-friend-name {
  overflow: hidden;
  color: var(--sn-text, #ededed);
  font-size: 13px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sn-friend-id {
  margin-top: 1px;
  color: var(--sn-text-3, #85858b);
  font-family: var(--sn-mono, ui-monospace, Consolas, monospace);
  font-size: 11px;
  line-height: 1.4;
}

.sn-friend-online {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 5px;
  margin-left: auto;
  color: var(--sn-text-2, #a1a1a6);
  font-size: 12px;
  white-space: nowrap;
}

.sn-friend-online::before {
  content: "";
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--sn-success, #4cc38a);
}

.sn-friend-self {
  flex: none;
  margin-left: auto;
  color: var(--sn-text-3, #85858b);
  font-size: 12px;
  white-space: nowrap;
}

.sn-friend-notice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 9px;
  background: var(--sn-step-1, #0f0f10);
}

.sn-friend-notice p {
  flex: 1;
  min-width: 160px;
  margin: 0;
  color: var(--sn-text-2, #a1a1a6);
  font-size: 12.5px;
  line-height: 1.5;
}

.sn-friend-notice p[role="alert"] {
  color: var(--sn-danger-text, #f0a3a6);
}

.sn-friend-alert {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--sn-danger-soft, rgba(229, 72, 77, 0.14));
  color: var(--sn-danger-text, #f0a3a6);
  font-size: 12px;
  line-height: 1.5;
}

.sn-friend-skeleton {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.sn-friend-skeleton-row {
  height: 50px;
  border-radius: 9px;
  background: var(--sn-step-1, #0f0f10);
  animation: sn-friend-pulse 1.4s ease-in-out infinite alternate;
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

.sn-inline-btn {
  padding: 0;
  border: 0;
  background: none;
  color: var(--sn-text, #ededed);
  font: inherit;
  font-weight: var(--sn-w-medium, 460);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.sn-inline-btn:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 3px;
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

@keyframes sn-friend-pulse {
  from {
    opacity: 0.5;
  }
  to {
    opacity: 0.9;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sn-friend-option {
    transition: none;
  }

  .sn-friend-skeleton-row {
    animation: none;
  }
}
</style>
