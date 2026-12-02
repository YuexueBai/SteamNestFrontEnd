<script setup lang="ts">
import { BaseDialog } from '@/framework'

import {
  UNBIND_STEAM_DIALOG_TITLE_ID,
  useUnbindSteamDialogLogic,
  type UnbindSteamDialogProps,
} from './UnbindSteamDialog'

const props = withDefaults(defineProps<UnbindSteamDialogProps>(), {
  busy: false,
  error: '',
})

const emit = defineEmits<{
  close: []
  confirm: []
}>()

const { handleDialogOpened, requestClose, requestConfirm } =
  useUnbindSteamDialogLogic(props, {
    onClose: () => emit('close'),
    onConfirm: () => emit('confirm'),
  })
</script>

<template>
  <BaseDialog
    :open="props.open"
    :busy="props.busy"
    :aria-labelledby="UNBIND_STEAM_DIALOG_TITLE_ID"
    @close="requestClose"
    @opened="handleDialogOpened"
  >
    <section class="unbind-steam-dialog__body">
      <header class="unbind-steam-dialog__header">
        <h3 :id="UNBIND_STEAM_DIALOG_TITLE_ID" class="unbind-steam-dialog__title">
          解绑 Steam 账号
        </h3>
        <button
          v-if="!props.busy"
          class="unbind-steam-dialog__close-button"
          type="button"
          aria-label="关闭"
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

      <div class="unbind-steam-dialog__content">
        <p class="unbind-steam-dialog__lead">
          解绑后，社区荣誉、游戏赠送等依赖 Steam 账号的功能将不可用，直到重新绑定。
        </p>
        <ul class="unbind-steam-dialog__consequences">
          <li>服务账号尚未处理的好友请求会被撤回；</li>
          <li>未支付的游戏与社区荣誉订单会被取消，预扣余额与点数会释放；</li>
          <li>已同步的 Steam 好友缓存会被清除；</li>
          <li>已支付与历史订单会保留并可继续查看。</li>
        </ul>

        <output v-if="props.error" class="unbind-steam-dialog__alert" role="alert">
          <span class="unbind-steam-dialog__alert-mark" aria-hidden="true">!</span>
          <span>{{ props.error }}</span>
        </output>
      </div>

      <footer class="unbind-steam-dialog__actions">
        <button
          ref="cancelButtonRef"
          class="unbind-steam-dialog__button unbind-steam-dialog__button--secondary"
          type="button"
          :disabled="props.busy"
          @click="requestClose"
        >
          取消
        </button>
        <button
          class="unbind-steam-dialog__button unbind-steam-dialog__button--danger"
          type="button"
          :disabled="props.busy"
          :aria-busy="props.busy"
          @click="requestConfirm"
        >
          {{ props.busy ? '解绑中…' : '确认解绑' }}
        </button>
      </footer>
    </section>
  </BaseDialog>
</template>

<style scoped src="./UnbindSteamDialog.css"></style>
