<script setup lang="ts">
import { BaseDialog } from '@/framework'
import type { AuthSession } from '@/types/auth'

import LoginCard from '../LoginCard/LoginCard.vue'
import { useLoginDialogLogic, type LoginDialogProps } from './LoginDialog'

const props = withDefaults(defineProps<LoginDialogProps>(), {
  initialTab: 'login',
  allowRegister: true,
})

const emit = defineEmits<{
  close: []
  success: [session: AuthSession]
  registered: [username: string]
}>()

const {
  handleDialogOpened,
  handleClose,
  handleSuccess,
  handleRegistered,
} = useLoginDialogLogic({
  onClose: () => emit('close'),
  onSuccess: (session) => emit('success', session),
  onRegistered: (username) => emit('registered', username),
})
</script>

<template>
  <BaseDialog
    :open="props.open"
    aria-label="登录"
    @close="handleClose"
    @opened="handleDialogOpened"
  >
    <div class="login-dialog__shell">
      <button
        class="login-dialog__close-button sn-icon-btn sn-focus"
        type="button"
        aria-label="关闭登录"
        @click="handleClose"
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

      <LoginCard
        ref="loginCardRef"
        :initial-tab="props.initialTab"
        :allow-register="props.allowRegister"
        :autofocus="false"
        @success="handleSuccess"
        @registered="handleRegistered"
      />
    </div>
  </BaseDialog>
</template>

<style scoped src="./LoginDialog.css"></style>
