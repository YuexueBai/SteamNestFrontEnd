<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { ApiError } from '@/api/http'
import { useIdentityGate } from '@/composables/useIdentityGate'
import { useAuthStore } from '@/stores/auth'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { SteamAccount } from '@/types/steam'

import SteamAccountCard from '@/components/steam/SteamAccountCard.vue'
import SteamBindFlow from '@/components/steam/SteamBindFlow.vue'
import UnbindSteamDialog from '@/components/steam/UnbindSteamDialog.vue'

const auth = useAuthStore()
const steamBinding = useSteamBindingStore()
const gate = useIdentityGate()

const cardRef = ref<InstanceType<typeof SteamAccountCard> | null>(null)

const showFlow = ref(false)
const unbindOpen = ref(false)
const unbindBusy = ref(false)
const unbindError = ref('')
const logoutBusy = ref(false)

const toast = ref('')
let toastTimer: number | undefined

const username = computed(() => auth.session?.username ?? '')
const userInitial = computed(() => username.value.slice(0, 1).toUpperCase() || '?')
const token = computed(() => auth.session?.accessToken ?? '')
const expiresText = computed(() => formatTime(auth.session?.expiresAt ?? ''))

const bindingStatus = computed(() => steamBinding.status)
const bindingAccount = computed(() => steamBinding.account)
const bindingError = computed(() => steamBinding.error)

function formatTime(value: string): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const pad = (count: number) => String(count).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`
}

watch(
  () => auth.isAuthenticated,
  (authenticated) => {
    if (authenticated) {
      if (steamBinding.status === 'idle') void steamBinding.load()
      return
    }
    showFlow.value = false
    unbindOpen.value = false
    unbindBusy.value = false
    unbindError.value = ''
  },
  { immediate: true },
)

watch(
  () => steamBinding.status,
  (value) => {
    if (value !== 'unbound') showFlow.value = false
  },
)

onMounted(() => {
  if (auth.isAuthenticated && steamBinding.status === 'idle') void steamBinding.load()
})

onBeforeUnmount(() => {
  if (toastTimer !== undefined) window.clearTimeout(toastTimer)
})

function showToast(text: string): void {
  toast.value = text
  if (toastTimer !== undefined) window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    toast.value = ''
    toastTimer = undefined
  }, 2600)
}

function onLogin(): void {
  void gate.openLogin()
}

function openBindFlow(): void {
  showFlow.value = true
}

function closeBindFlow(restoreFocus = true): void {
  showFlow.value = false
  if (restoreFocus) void nextTick(() => cardRef.value?.focusBind())
}

function onBound(account: SteamAccount): void {
  steamBinding.setBound(account)
  closeBindFlow()
  showToast('Steam 账号绑定成功。')
}

function onBindCancel(): void {
  closeBindFlow()
}

function onBindUnauthorized(): void {
  closeBindFlow(false)
  gate.handleUnauthorized()
}

function onBindConflict(): void {
  closeBindFlow(false)
  void steamBinding.load(true)
}

function onRetryBinding(): void {
  void steamBinding.load(true)
}

function openUnbind(): void {
  unbindError.value = ''
  unbindOpen.value = true
}

function closeUnbind(): void {
  if (unbindBusy.value) return
  unbindOpen.value = false
}

async function confirmUnbind(): Promise<void> {
  if (unbindBusy.value) return
  unbindBusy.value = true
  unbindError.value = ''

  try {
    await steamBinding.unbind()
    unbindOpen.value = false
    showToast('已解绑 Steam 账号。')
  } catch (caught) {
    if (caught instanceof ApiError && caught.status === 401) {
      unbindOpen.value = false
      gate.handleUnauthorized()
      return
    }
    unbindError.value = caught instanceof ApiError ? caught.message : '解绑失败，请稍后重试。'
  } finally {
    unbindBusy.value = false
  }
}

async function onLogout(): Promise<void> {
  if (logoutBusy.value) return
  logoutBusy.value = true
  try {
    await auth.logout()
    steamBinding.clear()
    showFlow.value = false
    unbindOpen.value = false
  } finally {
    logoutBusy.value = false
  }
}
</script>

<template>
  <section class="sn-account-page">
    <header class="sn-account-head">
      <h1 class="sn-account-title">账号中心</h1>
      <p class="sn-account-sub">管理登录状态与 Steam 绑定。</p>
    </header>

    <template v-if="!auth.restored">
      <section class="sn-account-card" aria-label="账号" aria-busy="true">
        <div class="sn-account-card-head">
          <span class="sn-card-label">账号</span>
        </div>
        <div class="sn-account-in">
          <span class="sn-user-avatar is-placeholder" aria-hidden="true" />
          <div class="sn-account-restore" aria-hidden="true">
            <span class="sn-restore-bar" />
            <span class="sn-restore-bar is-short" />
          </div>
        </div>
      </section>
    </template>

    <template v-else-if="auth.isAuthenticated">
      <section class="sn-account-card" aria-label="账号">
        <div class="sn-account-card-head">
          <span class="sn-card-label">账号</span>
        </div>

        <div class="sn-account-in">
          <span class="sn-user-avatar" aria-hidden="true">{{ userInitial }}</span>
          <div class="sn-account-meta">
            <div class="sn-account-name">{{ username }}</div>
            <div v-if="expiresText" class="sn-account-validity">
              登录有效期至 <span class="sn-mono">{{ expiresText }}</span>
            </div>
          </div>
          <div class="sn-account-actions">
            <button
              class="sn-btn is-secondary"
              type="button"
              :disabled="logoutBusy"
              @click="onLogout"
            >
              {{ logoutBusy ? '退出中…' : '退出登录' }}
            </button>
          </div>
        </div>
      </section>

      <SteamAccountCard
        ref="cardRef"
        class="sn-steam-block"
        :status="bindingStatus"
        :account="bindingAccount"
        :error="bindingError"
        :flow-open="showFlow"
        @bind="openBindFlow"
        @unbind="openUnbind"
        @retry="onRetryBinding"
      >
        <SteamBindFlow
          v-if="showFlow"
          :token="token"
          context="account"
          @bound="onBound"
          @cancel="onBindCancel"
          @unauthorized="onBindUnauthorized"
          @conflict="onBindConflict"
        />
      </SteamAccountCard>
    </template>

    <section v-else class="sn-account-card" aria-label="账号">
      <div class="sn-account-card-head">
        <span class="sn-card-label">账号</span>
      </div>
      <div class="sn-account-out">
        <h2 class="sn-account-out-title">登录后管理账号</h2>
        <button class="sn-btn is-paper" type="button" @click="onLogin">登录</button>
      </div>
    </section>

    <UnbindSteamDialog
      :open="unbindOpen"
      :busy="unbindBusy"
      :error="unbindError"
      @close="closeUnbind"
      @confirm="confirmUnbind"
    />

    <div v-if="toast" class="sn-toast" role="status" aria-live="polite">{{ toast }}</div>
  </section>
</template>

<style scoped>
.sn-account-page {
  box-sizing: border-box;
  max-width: 720px;
  margin: 0 auto;
  padding: 32px;
  color: var(--sn-text, #ededed);
  font-family: var(--sn-font, "Inter", "Segoe UI Variable Text", "Segoe UI", "PingFang SC",
    "HarmonyOS Sans SC", "Microsoft YaHei", system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
}

.sn-account-page,
.sn-account-page * {
  box-sizing: border-box;
}

.sn-account-head {
  margin-bottom: 20px;
}

.sn-account-title {
  margin: 0;
  font-size: 28px;
  line-height: 1.2;
  font-weight: var(--sn-w-medium, 460);
  letter-spacing: -0.012em;
  color: var(--sn-text, #ededed);
}

.sn-account-sub {
  margin: 6px 0 0;
  font-size: 13.5px;
  line-height: 1.6;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-text-3, #85858b);
}

.sn-account-card {
  overflow: hidden;
  border-radius: var(--sn-r-card, 14px);
  background: linear-gradient(
    180deg,
    var(--sn-surface-top, #1c1c1e) 0%,
    var(--sn-surface, #19191b) 100%
  );
  box-shadow: inset 0 1px 0 rgba(237, 237, 237, 0.035);
}

.sn-steam-block {
  display: block;
  margin-top: 16px;
}

.sn-account-card-head {
  padding: 16px 22px 2px;
}

.sn-card-label {
  font-size: 12px;
  letter-spacing: 0.02em;
  color: var(--sn-text-3, #85858b);
}

.sn-account-in {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  padding: 18px 22px 22px;
}

.sn-user-avatar {
  display: grid;
  flex: none;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--sn-accent-soft, rgba(226, 96, 60, 0.14));
  color: var(--sn-accent, #e2603c);
  font-size: 14px;
  font-weight: var(--sn-w-medium, 460);
}

.sn-user-avatar.is-placeholder {
  background: var(--sn-step-2, #232325);
}

.sn-account-restore {
  display: grid;
  flex: 1;
  gap: 8px;
}

.sn-restore-bar {
  width: 160px;
  max-width: 100%;
  height: 10px;
  border-radius: 4px;
  background: linear-gradient(
    90deg,
    var(--sn-step-2, #232325) 0%,
    var(--sn-step-3, #2a2a2d) 50%,
    var(--sn-step-2, #232325) 100%
  );
  background-size: 200% 100%;
  animation: sn-restore 1.6s ease-in-out infinite;
}

.sn-restore-bar.is-short {
  width: 96px;
}

@keyframes sn-restore {
  0% {
    background-position: 200% 0;
  }
  100% {
    background-position: -200% 0;
  }
}

.sn-account-meta {
  min-width: 0;
}

.sn-account-name {
  font-size: 14px;
  line-height: 1.4;
  font-weight: var(--sn-w-medium, 460);
  color: var(--sn-text, #ededed);
  overflow-wrap: anywhere;
}

.sn-account-validity {
  margin-top: 2px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--sn-text-3, #85858b);
}

.sn-mono {
  font-family: var(--sn-mono, ui-monospace, Consolas, monospace);
  font-variant-numeric: tabular-nums;
}

.sn-account-actions {
  margin-left: auto;
}

.sn-account-out {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
  padding: 20px 22px 22px;
}

.sn-account-out-title {
  margin: 0;
  font-size: 16px;
  font-weight: var(--sn-w-medium, 460);
  color: var(--sn-text, #ededed);
}

.sn-account-out .sn-btn {
  margin-left: auto;
}

.sn-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 38px;
  padding: 0 16px;
  border: 0;
  border-radius: 9px;
  font: inherit;
  font-size: 12.5px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    transform 140ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-btn.is-paper {
  background: var(--sn-paper, #ededed);
  color: var(--sn-paper-ink, #101011);
}

.sn-btn.is-paper:hover:not(:disabled) {
  background: var(--sn-paper-hover, #f7f7f7);
}

.sn-btn.is-secondary {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
}

.sn-btn.is-secondary:hover:not(:disabled) {
  background: var(--sn-step-4, #333336);
}

.sn-btn:active:not(:disabled) {
  transform: translateY(1px);
}

.sn-btn:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 3px;
}

.sn-btn:disabled {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text-3, #85858b);
  cursor: not-allowed;
}

.sn-toast {
  position: fixed;
  left: 50%;
  bottom: 22px;
  z-index: 60;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: min(80vw, 420px);
  padding: 9px 14px;
  border-radius: 8px;
  background: var(--sn-success-soft, rgba(76, 195, 138, 0.12));
  color: var(--sn-success, #4cc38a);
  font-size: 12.5px;
  line-height: 1.5;
  text-align: center;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
  transform: translateX(-50%);
  animation: sn-toast-in 180ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)) both;
}

.sn-toast::before {
  content: "";
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

@keyframes sn-toast-in {
  from {
    opacity: 0;
    transform: translate(-50%, 8px);
  }
  to {
    opacity: 1;
    transform: translate(-50%, 0);
  }
}

@media (max-width: 700px) {
  .sn-account-page {
    padding: 20px 16px;
  }

  .sn-account-title {
    font-size: 24px;
  }

  .sn-account-card-head {
    padding: 14px 16px 2px;
  }

  .sn-account-in {
    padding: 16px;
  }

  .sn-account-out {
    padding: 18px 16px;
  }

  .sn-account-actions {
    flex: 1 1 100%;
    margin-left: 0;
  }

  .sn-account-in .sn-btn,
  .sn-account-out .sn-btn {
    width: 100%;
    margin-left: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sn-btn {
    transition: none;
  }

  .sn-toast {
    animation: none;
  }

  .sn-restore-bar {
    animation: none;
  }
}
</style>
