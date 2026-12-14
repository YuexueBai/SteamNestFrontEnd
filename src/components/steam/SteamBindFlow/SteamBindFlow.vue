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
      </div>
    </header>

    <div class="steam-bind-flow__body">
      <div v-if="!isPreviewVisible" class="steam-bind-flow__step-input">
        <input
          :id="steamInputId"
          ref="steamInputRef"
          v-model="steamIdentifierInput"
          class="steam-bind-flow__input sn-input"
          type="text"
          maxlength="256"
          aria-label="SteamID64 或资料链接"
          placeholder="SteamID64 或资料链接"
          autocomplete="off"
          spellcheck="false"
          :disabled="isRequestBusy"
          @input="handleIdentifierInput"
          @keydown.enter.prevent="runPreview"
        />
      </div>

      <div v-else class="steam-bind-flow__step-preview">
        <SteamBindPreviewCard v-if="previewAccount" :preview="previewAccount" />
        <p v-if="isBinding" class="steam-bind-flow__busy-note">正在写入绑定，请稍候。</p>
      </div>

      <output v-if="errorMessage" class="steam-bind-flow__alert sn-alert" role="alert">
        <span class="steam-bind-flow__alert-mark sn-alert-mark" aria-hidden="true">!</span>
        <span>{{ errorMessage }}</span>
      </output>

      <footer class="steam-bind-flow__actions">
        <button
          v-if="canReturnToInput"
          class="steam-bind-flow__button steam-bind-flow__button--ghost steam-bind-flow__back-button sn-btn sn-btn--ghost sn-focus sn-focus--3"
          type="button"
          @click="returnToInput"
        >
          返回
        </button>
        <button
          v-if="!isPreviewVisible"
          class="steam-bind-flow__button steam-bind-flow__button--primary sn-btn sn-btn--paper sn-focus sn-focus--3"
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
          class="steam-bind-flow__button steam-bind-flow__button--primary sn-btn sn-btn--paper sn-focus sn-focus--3"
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
