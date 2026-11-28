<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { ApiError, backendMessage } from '@/api/http'
import { fetchServiceFriendRequest, requestServiceAccountFriend } from '@/api/steam'
import SteamBindFlow from '@/components/steam/SteamBindFlow.vue'
import type { ListStatus } from '@/types/games'
import type { GiftEligibility } from '@/types/gifts'
import type {
  ServiceFriendRequest,
  SteamAccount,
  SteamBindingStatus,
} from '@/types/steam'
import { formatGameDateTime } from '@/utils/games'

const STEAM_FRIEND_REQUEST_URL = 'https://steamcommunity.com/my/friends/'

const props = defineProps<{
  open: boolean
  token: string
  bindingStatus: SteamBindingStatus
  eligibility: GiftEligibility | null
  eligibilityStatus: ListStatus
  eligibilityError: string
}>()

const emit = defineEmits<{
  close: []
  bound: [account: SteamAccount]
  conflict: []
  recheck: []
  unauthorized: []
}>()

const dialogRef = ref<HTMLDialogElement | null>(null)
const closeRef = ref<HTMLButtonElement | null>(null)
const bindFlowRef = ref<InstanceType<typeof SteamBindFlow> | null>(null)

const currentRequest = ref<ServiceFriendRequest | null>(null)
const requestLoading = ref(false)
const requestBusy = ref(false)
const requestError = ref('')
const bindBusy = ref(false)

let requestSeq = 0

let previousOverflow = ''
let scrollLocked = false

const bound = computed(() => props.bindingStatus === 'bound')
const bindingLoading = computed(
  () => props.bindingStatus === 'idle' || props.bindingStatus === 'loading',
)
const bindingFailed = computed(() => props.bindingStatus === 'error')

const eligibilityLoading = computed(
  () =>
    bound.value &&
    (props.eligibilityStatus === 'idle' || props.eligibilityStatus === 'loading'),
)
const eligibilityFailed = computed(
  () => bound.value && props.eligibilityStatus === 'error',
)

const serviceSteamId = computed(
  () => props.eligibility?.service_steam_id ?? currentRequest.value?.service_steam_id ?? null,
)
const reason = computed(() => props.eligibility?.reason ?? null)
const friendshipDays = computed(() => props.eligibility?.friendship_days ?? null)
const requiredDays = computed(() => props.eligibility?.required_friend_days ?? 0)
const eligibleAt = computed(() => formatGameDateTime(props.eligibility?.eligible_at))

const eligibilityFriend = computed(() => {
  if (reason.value === 'eligible' || reason.value === 'check_disabled') return true
  if (reason.value === 'friendship_too_recent') return true
  if (reason.value === 'friend_since_unknown') {
    return props.eligibility?.eligible === true
  }
  return false
})

const acceptedRequest = computed(() => currentRequest.value?.status === 'accepted')
const pendingRequest = computed(() => currentRequest.value?.status === 'pending')
const failedRequest = computed(() => currentRequest.value?.status === 'failed')
const isFriend = computed(() => eligibilityFriend.value || acceptedRequest.value)
const tooRecent = computed(() => reason.value === 'friendship_too_recent')
const requestExpiresAt = computed(() => formatGameDateTime(currentRequest.value?.expires_at))

const requestStateError = computed(() => {
  if (requestError.value) return requestError.value
  if (!failedRequest.value) return ''
  const detail = currentRequest.value?.error ?? ''
  return backendMessage(detail) ?? '好友申请发送失败，请稍后重试。'
})

const stateText = computed(() => {
  if (isFriend.value) {
    if (tooRecent.value && friendshipDays.value !== null) {
      return `已是好友 · ${friendshipDays.value} 天`
    }
    return '已是好友'
  }
  if (pendingRequest.value) return '请求已发送 · 待通过'
  if (failedRequest.value) return '申请失败'
  if (requestLoading.value) return '正在读取…'
  return '尚未添加'
})

const noteText = computed(() => {
  if (isFriend.value) {
    if (tooRecent.value) {
      return `需满 ${requiredDays.value} 天${eligibleAt.value ? `，${eligibleAt.value} 后可赠送` : ''}。`
    }
    if (reason.value === 'friend_since_unknown') {
      return '无法确认成为好友时间，当前配置允许赠送。'
    }
    return '好友关系已满足赠送条件。'
  }
  if (pendingRequest.value) {
    return requestExpiresAt.value
      ? `请在 Steam 中通过好友请求；${requestExpiresAt.value} 前有效，超时需重新申请。`
      : '请在 Steam 中通过好友请求，然后点击「重新检查」。'
  }
  if (failedRequest.value || requestError.value) return ''
  return '点击后由服务账号向你发送好友请求。'
})

const actionLabel = computed(() => {
  if (isFriend.value) return '已是好友'
  if (pendingRequest.value) return '已申请'
  if (requestBusy.value) return '申请中…'
  return failedRequest.value ? '重新申请' : '申请添加'
})

const actionDisabled = computed(
  () =>
    isFriend.value ||
    pendingRequest.value ||
    requestBusy.value ||
    requestLoading.value,
)

const showSteamLink = computed(() => pendingRequest.value)
const showFooterRecheck = computed(() => props.bindingStatus !== 'unbound')
const footerRecheckDisabled = computed(() => {
  if (bindingLoading.value || requestLoading.value) return true
  if (bound.value && (props.eligibilityStatus === 'idle' || props.eligibilityStatus === 'loading')) {
    return true
  }
  return requestBusy.value
})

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
      dialog.setAttribute('open', '')
    }
  }
  lockScroll()
  await nextTick()
  if (props.bindingStatus === 'unbound') bindFlowRef.value?.focusInput()
  else closeRef.value?.focus()
}

function closeDialog(): void {
  const dialog = dialogRef.value
  if (dialog?.open) dialog.close()
  unlockScroll()
}

watch(
  () => props.open,
  async (open) => {
    if (open) {
      requestError.value = ''
      await openDialog()
      if (bound.value) void loadRequest()
    } else {
      requestSeq += 1
      requestLoading.value = false
      closeDialog()
    }
  },
  { flush: 'post' },
)

// 切换登录账号或重新登录后，不沿用上一个账号的请求状态。
watch(
  () => props.token,
  () => {
    requestSeq += 1
    requestLoading.value = false
    currentRequest.value = null
    requestError.value = ''
  },
)

watch(
  () => props.eligibility?.service_steam_id ?? '',
  (next) => {
    // 资格读取中 service_steam_id 为空时保留已读到的请求状态；
    // 只有服务账号真的换成另一个时才作废旧请求。
    if (!next) return
    if (currentRequest.value?.service_steam_id === next) return
    requestSeq += 1
    requestLoading.value = false
    currentRequest.value = null
    requestError.value = ''
  },
)

onMounted(() => {
  if (props.open) {
    void openDialog()
    if (bound.value) void loadRequest()
  }
})

onBeforeUnmount(() => {
  closeDialog()
})

function requestClose(): void {
  if (bindBusy.value || requestBusy.value) return
  emit('close')
}

function onCancel(): void {
  requestClose()
}

function onBackdrop(event: MouseEvent): void {
  if (event.target !== dialogRef.value) return
  requestClose()
}

function onFlowBound(account: SteamAccount): void {
  // 绑定成功后不关闭弹窗，由父级写 store 并重新加载资格。
  bindBusy.value = false
  requestSeq += 1
  requestLoading.value = false
  currentRequest.value = null
  requestError.value = ''
  emit('bound', account)
}

function onFlowCancel(): void {
  if (bindBusy.value) return
  emit('close')
}

function onFlowBusy(value: boolean): void {
  bindBusy.value = value
}

function onFlowUnauthorized(): void {
  bindBusy.value = false
  emit('unauthorized')
}

function onFlowConflict(): void {
  bindBusy.value = false
  emit('conflict')
}

async function loadRequest(announceAccepted = true): Promise<void> {
  if (!props.open || !bound.value || !props.token) return

  const mySeq = ++requestSeq
  requestLoading.value = true
  try {
    const data = await fetchServiceFriendRequest(props.token)
    if (mySeq !== requestSeq) return
    currentRequest.value = data
    if (data?.status === 'accepted' && announceAccepted && !eligibilityFriend.value) {
      emit('recheck')
    }
  } catch (caught) {
    if (mySeq !== requestSeq) return
    if (caught instanceof ApiError && caught.status === 401) {
      emit('unauthorized')
      return
    }
    requestError.value =
      caught instanceof ApiError ? caught.message : '读取好友请求状态失败，请稍后重试。'
  } finally {
    if (mySeq === requestSeq) requestLoading.value = false
  }
}

async function requestFriend(): Promise<void> {
  if (actionDisabled.value) return

  const mySeq = ++requestSeq
  requestLoading.value = false
  requestBusy.value = true
  requestError.value = ''

  try {
    const row = await requestServiceAccountFriend(props.token)
    if (mySeq !== requestSeq) return
    currentRequest.value = row
    if (row.status === 'accepted' && !eligibilityFriend.value) emit('recheck')
  } catch (caught) {
    if (mySeq !== requestSeq) return
    if (caught instanceof ApiError && caught.status === 401) {
      emit('unauthorized')
      return
    }
    requestError.value =
      caught instanceof ApiError ? caught.message : '好友申请发送失败，请稍后重试。'
  } finally {
    requestBusy.value = false
  }
}

function onRecheck(): void {
  if (footerRecheckDisabled.value) return
  emit('recheck')
  if (bound.value) void loadRequest(false)
}
</script>

<template>
  <dialog
    ref="dialogRef"
    class="sn-friend-dialog"
    aria-modal="true"
    aria-labelledby="sn-friend-title"
    @cancel.prevent="onCancel"
    @click="onBackdrop"
  >
    <div class="sn-friend-inner">
      <header class="sn-friend-head">
        <h2 id="sn-friend-title" class="sn-friend-title">添加服务账号好友</h2>
        <button
          ref="closeRef"
          class="sn-friend-close"
          type="button"
          aria-label="关闭"
          :disabled="bindBusy || requestBusy"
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

      <p class="sn-friend-lead">赠送由服务账号送出，需要先成为好友。</p>

      <div class="sn-friend-body">
        <p v-if="bindingLoading" class="sn-friend-note">正在读取绑定状态…</p>

        <p v-else-if="bindingFailed" class="sn-friend-alert" role="alert">
          <span class="sn-alert-mark" aria-hidden="true">!</span>
          <span>读取绑定状态失败，请稍后重试。</span>
        </p>

        <template v-else-if="!bound">
          <SteamBindFlow
            v-if="props.open"
            ref="bindFlowRef"
            :token="props.token"
            context="account"
            embedded
            :autofocus="false"
            @bound="onFlowBound"
            @cancel="onFlowCancel"
            @busy-change="onFlowBusy"
            @unauthorized="onFlowUnauthorized"
            @conflict="onFlowConflict"
          />
        </template>

        <template v-else>
          <p v-if="eligibilityLoading" class="sn-friend-note">正在读取服务账号…</p>

          <p v-else-if="eligibilityFailed" class="sn-friend-alert" role="alert">
            <span class="sn-alert-mark" aria-hidden="true">!</span>
            <span>{{ props.eligibilityError || '赠送资格检查失败，请稍后重试。' }}</span>
          </p>

          <p v-else-if="!serviceSteamId" class="sn-friend-note">未能读取服务账号。</p>

          <template v-else>
            <div class="sn-service-row">
              <span class="sn-service-avatar" aria-hidden="true">礼</span>
              <span class="sn-service-meta">
                <span class="sn-service-name">SteamNest 礼物号</span>
                <span class="sn-service-id">{{ serviceSteamId }}</span>
                <span
                  class="sn-service-state"
                  :class="{ 'is-friend': isFriend, 'is-pending': pendingRequest && !isFriend }"
                >
                  {{ stateText }}
                </span>
              </span>
              <button
                class="sn-service-action"
                type="button"
                :disabled="actionDisabled"
                :aria-busy="requestBusy"
                @click="requestFriend"
              >
                {{ actionLabel }}
              </button>
            </div>

            <p v-if="noteText" class="sn-friend-note">{{ noteText }}</p>

            <p v-if="requestStateError" class="sn-friend-alert" role="alert">
              <span class="sn-alert-mark" aria-hidden="true">!</span>
              <span>{{ requestStateError }}</span>
            </p>

            <p v-if="showSteamLink" class="sn-friend-link">
              <a :href="STEAM_FRIEND_REQUEST_URL" target="_blank" rel="noopener noreferrer">
                打开 Steam 好友请求 ↗
              </a>
            </p>
          </template>
        </template>
      </div>

      <footer class="sn-friend-actions">
        <button
          class="sn-btn is-secondary"
          type="button"
          :disabled="bindBusy || requestBusy"
          @click="requestClose"
        >
          关闭
        </button>
        <button
          v-if="showFooterRecheck"
          class="sn-btn is-paper"
          type="button"
          :disabled="footerRecheckDisabled"
          @click="onRecheck"
        >
          重新检查
        </button>
      </footer>
    </div>
  </dialog>
</template>

<style scoped>
.sn-friend-dialog {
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

.sn-friend-dialog::backdrop {
  background: rgba(0, 0, 0, 0.62);
}

.sn-friend-inner {
  box-sizing: border-box;
  width: min(460px, calc(100vw - 24px));
  max-height: calc(100vh - 24px);
  overflow-y: auto;
  padding: 20px;
  border-radius: var(--sn-r-card, 14px);
  background: linear-gradient(
    180deg,
    var(--sn-surface-top, #1c1c1e) 0%,
    var(--sn-surface, #19191b) 100%
  );
  color: var(--sn-text, #ededed);
  font-family: var(--sn-font, "Inter", "Segoe UI", "PingFang SC", system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
  box-shadow: var(--sn-shadow-card, 0 22px 56px rgba(0, 0, 0, 0.42));
}

.sn-friend-inner,
.sn-friend-inner * {
  box-sizing: border-box;
}

.sn-friend-head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.sn-friend-title {
  flex: 1;
  margin: 0;
  color: var(--sn-text, #ededed);
  font-size: 19px;
  font-weight: var(--sn-w-medium, 460);
  letter-spacing: -0.005em;
  line-height: 1.35;
}

.sn-friend-close {
  display: grid;
  flex: none;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: var(--sn-step-1, #0f0f10);
  color: var(--sn-text-2, #a1a1a6);
  cursor: pointer;
  transition:
    background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-friend-close:hover:not(:disabled) {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
}

.sn-friend-close:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

.sn-friend-close:disabled {
  opacity: 0.5;
  cursor: default;
}

.sn-friend-lead {
  margin: 8px 0 0;
  color: var(--sn-text-2, #a1a1a6);
  font-size: 13px;
  line-height: 1.6;
}

.sn-friend-body {
  margin-top: 14px;
}

.sn-service-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border-radius: 10px;
  background: var(--sn-step-1, #0f0f10);
}

.sn-service-avatar {
  display: grid;
  flex: none;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 9px;
  background: var(--sn-accent-soft, rgba(226, 96, 60, 0.14));
  color: var(--sn-accent, #e2603c);
  font-size: 15px;
  font-weight: var(--sn-w-medium, 460);
}

.sn-service-meta {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.sn-service-name {
  color: var(--sn-text, #ededed);
  font-size: 13.5px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1.4;
}

.sn-service-id {
  margin-top: 1px;
  color: var(--sn-text-3, #85858b);
  font-family: var(--sn-mono, ui-monospace, Consolas, monospace);
  font-size: 11px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.sn-service-state {
  margin-top: 3px;
  color: var(--sn-text-2, #a1a1a6);
  font-size: 12px;
}

.sn-service-state.is-friend {
  color: var(--sn-success, #4cc38a);
}

.sn-service-state.is-pending {
  color: var(--sn-warn, #c9a227);
}

.sn-service-action {
  flex: none;
  height: 30px;
  padding: 0 10px;
  border: 0;
  border-radius: 8px;
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
  font: inherit;
  font-size: 12px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-service-action:hover:not(:disabled) {
  background: var(--sn-step-4, #333336);
}

.sn-service-action:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

.sn-service-action:disabled {
  color: var(--sn-text-3, #85858b);
  cursor: not-allowed;
}

.sn-friend-note {
  margin: 10px 0 0;
  color: var(--sn-text-3, #85858b);
  font-size: 12px;
  line-height: 1.6;
}

.sn-friend-alert {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 10px 0 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--sn-danger-soft, rgba(229, 72, 77, 0.14));
  color: var(--sn-danger-text, #f0a3a6);
  font-size: 12px;
  line-height: 1.5;
}

.sn-friend-body > .sn-friend-alert:first-child {
  margin-top: 0;
}

.sn-alert-mark {
  display: grid;
  flex: none;
  place-items: center;
  width: 15px;
  height: 15px;
  margin-top: 1px;
  border: 1px solid currentColor;
  border-radius: 3px;
  font-family: var(--sn-mono, ui-monospace, Consolas, monospace);
  font-size: 9px;
  font-weight: 600;
  line-height: 1;
}

.sn-friend-link {
  margin: 10px 0 0;
  font-size: 12px;
}

.sn-friend-link a {
  color: var(--sn-text-2, #a1a1a6);
  text-decoration: underline;
  text-decoration-color: var(--sn-step-4, #333336);
  text-underline-offset: 3px;
}

.sn-friend-link a:hover {
  color: var(--sn-accent, #e2603c);
}

.sn-friend-link a:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 3px;
}

.sn-friend-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 18px;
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
  transition: background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-btn.is-secondary {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
}

.sn-btn.is-secondary:hover:not(:disabled) {
  background: var(--sn-step-4, #333336);
}

.sn-btn.is-paper {
  background: var(--sn-paper, #ededed);
  color: var(--sn-paper-ink, #101011);
}

.sn-btn.is-paper:hover:not(:disabled) {
  background: var(--sn-paper-hover, #f7f7f7);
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

@media (max-width: 480px) {
  .sn-friend-inner {
    padding: 18px;
  }

  .sn-service-row {
    flex-wrap: wrap;
  }

  .sn-service-action {
    margin-left: 52px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sn-friend-close,
  .sn-service-action,
  .sn-btn {
    transition: none;
  }
}
</style>
