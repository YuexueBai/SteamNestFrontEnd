<script setup lang="ts">
import type { SteamAccount, SteamBindPreview } from '@/types/steam'

import SteamBindPreviewCard from '../SteamBindPreview/SteamBindPreview.vue'
import { useSteamBindFlowLogic, type SteamBindFlowProps } from './SteamBindFlow'

const props = withDefaults(defineProps<SteamBindFlowProps>(), {
  context: 'account',
  initialSteamId: '',
  autofocus: true,
  titleId: '',
  embedded: false,
})

const emit = defineEmits<{
  bound: [account: SteamAccount]
  cancel: []
  previewed: [preview: SteamBindPreview]
  'busy-change': [busy: boolean]
  unauthorized: []
  conflict: []
}>()

const {
  headingId,
  steamInputId,
  steamIdentifierInput,
  previewAccount,
  errorMessage,
  isPreviewing,
  isBinding,
  isRequestBusy,
  isPreviewVisible,
  canReturnToInput,
  canQueryAccount,
  focusInput,
  handleIdentifierInput,
  runPreview,
  confirmBind,
  returnToInput,
  requestCancel,
} = useSteamBindFlowLogic(props, {
  onBound: (account) => emit('bound', account),
  onCancel: () => emit('cancel'),
  onPreviewed: (preview) => emit('previewed', preview),
  onBusyChange: (busy) => emit('busy-change', busy),
  onUnauthorized: () => emit('unauthorized'),
  onConflict: () => emit('conflict'),
})

defineExpose({ focusInput })
</script>

<template>
  <section class="steam-bind-flow" :aria-busy="isRequestBusy">
    <header v-if="!props.embedded" class="steam-bind-flow__header">
      <div class="steam-bind-flow__heading">
        <h3 :id="headingId" class="steam-bind-flow__title">绑定 Steam 账号</h3>
        <p class="steam-bind-flow__description">
          站点账号负责登录，Steam 账号负责好友与赠礼。一个站点账号只能绑定一个 Steam 账号。
        </p>
        <p v-if="props.context === 'checkout'" class="steam-bind-flow__context-notice">
          绑定后才能继续送出/下单。
        </p>
      </div>

      <button
        v-if="!isBinding"
        class="steam-bind-flow__close-button"
        type="button"
        aria-label="关闭绑定"
        @click="requestCancel"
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

    <div class="steam-bind-flow__body">
      <div v-if="!isPreviewVisible" class="steam-bind-flow__step-input">
        <label class="steam-bind-flow__label" :for="steamInputId">SteamID64 或资料链接</label>
        <input
          :id="steamInputId"
          ref="steamInputRef"
          v-model="steamIdentifierInput"
          class="steam-bind-flow__input"
          type="text"
          maxlength="256"
          placeholder="76561190000000000 或 steamcommunity.com/profiles/…"
          autocomplete="off"
          spellcheck="false"
          :disabled="isRequestBusy"
          @input="handleIdentifierInput"
          @keydown.enter.prevent="runPreview"
        />
        <p class="steam-bind-flow__hint">
          支持 17 位 SteamID64、资料链接、STEAM_0 与 [U:1:] 格式。
        </p>
      </div>

      <div v-else class="steam-bind-flow__step-preview">
        <p class="steam-bind-flow__preview-kicker">确认要绑定的 Steam 账号</p>
        <SteamBindPreviewCard v-if="previewAccount" :preview="previewAccount" />
        <p class="steam-bind-flow__hint">
          请确认昵称与头像属于你的 Steam 账号；确认后才会写入绑定。
        </p>
        <p v-if="isBinding" class="steam-bind-flow__busy-note">正在写入绑定，请稍候。</p>
      </div>

      <output v-if="errorMessage" class="steam-bind-flow__alert" role="alert">
        <span class="steam-bind-flow__alert-mark" aria-hidden="true">!</span>
        <span>{{ errorMessage }}</span>
      </output>

      <footer class="steam-bind-flow__actions">
        <button
          v-if="canReturnToInput"
          class="steam-bind-flow__button steam-bind-flow__button--ghost steam-bind-flow__back-button"
          type="button"
          @click="returnToInput"
        >
          返回
        </button>
        <button
          v-if="!isBinding && !props.embedded"
          class="steam-bind-flow__button steam-bind-flow__button--secondary"
          type="button"
          @click="requestCancel"
        >
          取消
        </button>
        <button
          v-if="!isPreviewVisible"
          class="steam-bind-flow__button steam-bind-flow__button--primary"
          type="button"
          :disabled="!canQueryAccount || isRequestBusy"
          :aria-busy="isPreviewing"
          @click="runPreview"
        >
          {{ isPreviewing ? '查询中…' : '查询账号' }}
        </button>
        <button
          v-else
          ref="confirmButtonRef"
          class="steam-bind-flow__button steam-bind-flow__button--primary"
          type="button"
          :disabled="isBinding"
          :aria-busy="isBinding"
          @click="confirmBind"
        >
          {{ isBinding ? '绑定中…' : '确认绑定' }}
        </button>
      </footer>
    </div>
  </section>
</template>

<style scoped src="./SteamBindFlow.css"></style>
