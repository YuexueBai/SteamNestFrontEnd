<script setup lang="ts">
import { BaseDialog } from '@/framework'
import type { SteamAccount } from '@/types/steam'

import SteamBindFlow from '../SteamBindFlow/SteamBindFlow.vue'
import {
  STEAM_BIND_DIALOG_TITLE_ID,
  useSteamBindDialogLogic,
  type SteamBindDialogProps,
} from './SteamBindDialog'

const props = withDefaults(defineProps<SteamBindDialogProps>(), {
  context: 'checkout',
})

const emit = defineEmits<{
  close: []
  bound: [account: SteamAccount]
  unauthorized: []
  conflict: []
}>()

const {
  isBusy,
  handleDialogOpened,
  handleBusyChange,
  requestClose,
  handleBound,
  handleUnauthorized,
  handleConflict,
} = useSteamBindDialogLogic(props, {
  onClose: () => emit('close'),
  onBound: (account) => emit('bound', account),
  onUnauthorized: () => emit('unauthorized'),
  onConflict: () => emit('conflict'),
})
</script>

<template>
  <BaseDialog
    :open="props.open"
    :busy="isBusy"
    :aria-labelledby="STEAM_BIND_DIALOG_TITLE_ID"
    @close="requestClose"
    @opened="handleDialogOpened"
  >
    <div class="steam-bind-dialog__body sn-dialog-surface">
      <SteamBindFlow
        v-if="props.open"
        ref="bindFlowRef"
        :token="props.token"
        :context="props.context"
        :title-id="STEAM_BIND_DIALOG_TITLE_ID"
        @bound="handleBound"
        @cancel="requestClose"
        @busy-change="handleBusyChange"
        @unauthorized="handleUnauthorized"
        @conflict="handleConflict"
      />
    </div>
  </BaseDialog>
</template>

<style scoped src="./SteamBindDialog.css"></style>
