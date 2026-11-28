<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import type { AuthSession, AuthTab } from '@/types/auth'

import LoginCard from './LoginCard.vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    initialTab?: AuthTab
    allowRegister?: boolean
  }>(),
  {
    initialTab: 'login',
    allowRegister: true,
  },
)

const emit = defineEmits<{
  close: []
  success: [session: AuthSession]
  registered: [username: string]
}>()

const dialogRef = ref<HTMLDialogElement | null>(null)
const loginRef = ref<InstanceType<typeof LoginCard> | null>(null)

let previousOverflow = ''
let scrollLocked = false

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
      // 不支持 showModal 的环境退化为普通 open 属性。
      dialog.setAttribute('open', '')
    }
  }
  lockScroll()
  await nextTick()
  loginRef.value?.focus()
}

function closeDialog(): void {
  const dialog = dialogRef.value
  if (dialog?.open) dialog.close()
  unlockScroll()
}

watch(
  () => props.open,
  async (open) => {
    if (open) await openDialog()
    else closeDialog()
  },
  { flush: 'post' },
)

onMounted(() => {
  if (props.open) void openDialog()
})

onBeforeUnmount(() => {
  closeDialog()
})

function requestClose(): void {
  emit('close')
}

function onSuccess(session: AuthSession): void {
  emit('success', session)
}

function onRegistered(username: string): void {
  emit('registered', username)
}
</script>

<template>
  <dialog
    ref="dialogRef"
    class="sn-login-dialog"
    aria-label="登录"
    @cancel.prevent="requestClose"
    @click.self="requestClose"
  >
    <div class="sn-login-dialog-shell">
      <button class="sn-login-dialog-close" type="button" aria-label="关闭登录" @click="requestClose">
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
        v-if="props.open"
        ref="loginRef"
        :initial-tab="props.initialTab"
        :allow-register="props.allowRegister"
        :autofocus="false"
        @success="onSuccess"
        @registered="onRegistered"
      />
    </div>
  </dialog>
</template>

<style scoped>
.sn-login-dialog {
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

.sn-login-dialog::backdrop {
  background: rgba(0, 0, 0, 0.62);
}

.sn-login-dialog-shell {
  position: relative;
  width: min(440px, calc(100vw - 32px));
  max-height: calc(100vh - 32px);
  overflow-y: auto;
  border-radius: var(--sn-r-card, 14px);
}

.sn-login-dialog-close {
  position: absolute;
  top: 12px;
  right: 12px;
  z-index: 2;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: rgba(15, 15, 16, 0.72);
  color: var(--sn-text-2, #a1a1a6);
  cursor: pointer;
  transition:
    background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-login-dialog-close:hover {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
}

.sn-login-dialog-close:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

@media (max-width: 480px) {
  .sn-login-dialog-shell {
    width: calc(100vw - 24px);
    max-height: calc(100vh - 24px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .sn-login-dialog-close {
    transition: none;
  }
}
</style>
