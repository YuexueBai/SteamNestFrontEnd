<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useId,
  watch,
} from 'vue'

import { ApiError } from '@/api/http'
import { bindSteamAccount, fetchSteamBinding, previewSteamBinding } from '@/api/steam'
import type { SteamAccount, SteamBindPreview } from '@/types/steam'

import SteamBindPreviewCard from './SteamBindPreview.vue'

type BindStep = 'input' | 'previewing' | 'preview' | 'binding'

const props = withDefaults(
  defineProps<{
    context?: 'account' | 'checkout'
    initialSteamId?: string
    autofocus?: boolean
    /** 流程不读 Pinia；会话 Token 由宿主传入。 */
    token: string
    /** 弹层用它把 aria-labelledby 指向流程标题。 */
    titleId?: string
    /** 内嵌到其它弹层时隐藏自身标题与关闭按钮，由宿主提供标题。 */
    embedded?: boolean
  }>(),
  {
    context: 'account',
    initialSteamId: '',
    autofocus: true,
    titleId: '',
    embedded: false,
  },
)

const emit = defineEmits<{
  bound: [account: SteamAccount]
  cancel: []
  previewed: [preview: SteamBindPreview]
  'busy-change': [busy: boolean]
  unauthorized: []
  conflict: []
}>()

const uid = useId()
const headingId = computed(() => props.titleId || `sn-bind-title-${uid}`)
const inputId = `sn-bind-input-${uid}`

const step = ref<BindStep>('input')
const input = ref(props.initialSteamId)
const preview = ref<SteamBindPreview | null>(null)
const error = ref('')

const inputRef = ref<HTMLInputElement | null>(null)
const confirmRef = ref<HTMLButtonElement | null>(null)

function focusInput(): void {
  void nextTick(() => inputRef.value?.focus())
}

defineExpose({ focusInput })

let disposed = false
let previewSeq = 0
let bindSeq = 0

const isPreviewing = computed(() => step.value === 'previewing')
const isBinding = computed(() => step.value === 'binding')
const isRequestBusy = computed(() => isPreviewing.value || isBinding.value)
const showPreview = computed(() => step.value === 'preview' || step.value === 'binding')
const showBack = computed(() => step.value === 'preview')
const inputValue = computed(() => input.value.trim())
const canQuery = computed(() => step.value === 'input' && inputValue.value.length > 0)

watch(isBinding, (busy) => emit('busy-change', busy))

onMounted(() => {
  if (props.autofocus) focusInput()
})

onBeforeUnmount(() => {
  disposed = true
  previewSeq += 1
  bindSeq += 1
  emit('busy-change', false)
})

function detailOf(payload: unknown): string {
  if (payload && typeof payload === 'object' && 'detail' in payload) {
    const detail = (payload as { detail?: unknown }).detail
    if (typeof detail === 'string') return detail
  }
  return ''
}

function isUnauthorized(caught: unknown): boolean {
  return caught instanceof ApiError && caught.status === 401
}

function isAccountConflict(caught: unknown): boolean {
  return (
    caught instanceof ApiError &&
    caught.status === 409 &&
    detailOf(caught.payload) === 'This account already has a bound Steam account'
  )
}

function messageOf(caught: unknown): string {
  return caught instanceof ApiError ? caught.message : '请求失败，请稍后重试。'
}

function onInput(): void {
  if (error.value) error.value = ''
}

async function runPreview(): Promise<void> {
  if (step.value !== 'input') return

  const value = inputValue.value
  if (!value) {
    inputRef.value?.focus()
    return
  }

  const seq = ++previewSeq
  error.value = ''
  step.value = 'previewing'

  try {
    const result = await previewSteamBinding(props.token, value)
    if (disposed || seq !== previewSeq) return
    preview.value = result
    step.value = 'preview'
    emit('previewed', result)
    await nextTick()
    if (!disposed && seq === previewSeq) confirmRef.value?.focus()
  } catch (caught) {
    if (disposed || seq !== previewSeq) return
    if (isUnauthorized(caught)) {
      step.value = 'input'
      emit('unauthorized')
      return
    }
    if (isAccountConflict(caught)) {
      step.value = 'input'
      emit('conflict')
      return
    }
    error.value = messageOf(caught)
    step.value = 'input'
    void nextTick(() => inputRef.value?.focus())
  }
}

async function confirmBind(): Promise<void> {
  if (step.value !== 'preview' || !preview.value) return

  const seq = ++bindSeq
  error.value = ''
  step.value = 'binding'

  try {
    // 只提交预览返回的 steam_id，保证展示与写库是同一个账号。
    const account = await bindSteamAccount(props.token, preview.value.steam_id)
    if (disposed || seq !== bindSeq) return
    emit('bound', account)
  } catch (caught) {
    if (disposed || seq !== bindSeq) return
    if (isUnauthorized(caught)) {
      emit('unauthorized')
      return
    }
    if (isAccountConflict(caught)) {
      emit('conflict')
      return
    }

    // 网络中断等：先确认是否已经写入，避免重复绑定。
    try {
      const data = await fetchSteamBinding(props.token)
      if (disposed || seq !== bindSeq) return
      if (data.bound && data.steam_account) {
        emit('bound', data.steam_account)
        return
      }
    } catch (verifyError) {
      if (disposed || seq !== bindSeq) return
      if (isUnauthorized(verifyError)) {
        emit('unauthorized')
        return
      }
    }

    error.value = messageOf(caught)
    step.value = 'preview'
    void nextTick(() => confirmRef.value?.focus())
  }
}

function backToInput(): void {
  if (step.value !== 'preview') return
  step.value = 'input'
  preview.value = null
  error.value = ''
  void nextTick(() => inputRef.value?.focus())
}

function requestCancel(): void {
  if (isBinding.value) return
  emit('cancel')
}
</script>

<template>
  <section class="sn-bind-flow" :aria-busy="isRequestBusy">
    <header v-if="!props.embedded" class="sn-flow-head">
      <div class="sn-flow-heading">
        <h3 :id="headingId" class="sn-flow-title">绑定 Steam 账号</h3>
        <p class="sn-flow-desc">
          站点账号负责登录，Steam 账号负责好友与赠礼。一个站点账号只能绑定一个 Steam 账号。
        </p>
        <p v-if="props.context === 'checkout'" class="sn-flow-context">
          绑定后才能继续送出/下单。
        </p>
      </div>

      <button
        v-if="!isBinding"
        class="sn-icon-btn"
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

    <div class="sn-flow-body">
      <div v-if="!showPreview" class="sn-step-input">
        <label class="sn-field-label" :for="inputId">SteamID64 或资料链接</label>
        <input
          :id="inputId"
          ref="inputRef"
          v-model="input"
          class="sn-field"
          type="text"
          maxlength="256"
          placeholder="76561190000000000 或 steamcommunity.com/profiles/…"
          autocomplete="off"
          spellcheck="false"
          :disabled="isRequestBusy"
          @input="onInput"
          @keydown.enter.prevent="runPreview"
        />
        <p class="sn-hint">支持 17 位 SteamID64、资料链接、STEAM_0 与 [U:1:] 格式。</p>
      </div>

      <div v-else class="sn-step-preview">
        <p class="sn-preview-kicker">确认要绑定的 Steam 账号</p>
        <SteamBindPreviewCard v-if="preview" :preview="preview" />
        <p class="sn-hint">
          请确认昵称与头像属于你的 Steam 账号；确认后才会写入绑定。
        </p>
        <p v-if="isBinding" class="sn-busy-note">正在写入绑定，请稍候。</p>
      </div>

      <div v-if="error" class="sn-inline-alert" role="alert">
        <span class="sn-alert-mark" aria-hidden="true">!</span>
        <span>{{ error }}</span>
      </div>

      <div class="sn-flow-actions">
        <button
          v-if="showBack"
          class="sn-btn is-ghost sn-back"
          type="button"
          @click="backToInput"
        >
          返回
        </button>
        <button
          v-if="!isBinding && !props.embedded"
          class="sn-btn is-secondary"
          type="button"
          @click="requestCancel"
        >
          取消
        </button>
        <button
          v-if="!showPreview"
          class="sn-btn is-paper"
          type="button"
          :disabled="!canQuery || isRequestBusy"
          :aria-busy="isPreviewing"
          @click="runPreview"
        >
          {{ isPreviewing ? '查询中…' : '查询账号' }}
        </button>
        <button
          v-else
          ref="confirmRef"
          class="sn-btn is-paper"
          type="button"
          :disabled="isBinding"
          :aria-busy="isBinding"
          @click="confirmBind"
        >
          {{ isBinding ? '绑定中…' : '确认绑定' }}
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.sn-bind-flow {
  box-sizing: border-box;
  position: relative;
  color: var(--sn-text, #ededed);
  font-family: var(--sn-font, "Inter", "Segoe UI Variable Text", "Segoe UI", "PingFang SC",
    "HarmonyOS Sans SC", "Microsoft YaHei", system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
}

.sn-bind-flow,
.sn-bind-flow * {
  box-sizing: border-box;
}

.sn-flow-head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.sn-flow-heading {
  min-width: 0;
  flex: 1;
}

.sn-flow-title {
  margin: 0;
  font-size: 16px;
  line-height: 1.35;
  font-weight: var(--sn-w-medium, 460);
  color: var(--sn-text, #ededed);
}

.sn-flow-desc {
  max-width: 54ch;
  margin: 6px 0 0;
  font-size: 12.5px;
  line-height: 1.6;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-text-2, #a1a1a6);
}

.sn-flow-context {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 10px 0 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--sn-accent-soft, rgba(226, 96, 60, 0.14));
  font-size: 12px;
  line-height: 1.4;
  color: var(--sn-accent, #e2603c);
}

.sn-flow-context::before {
  content: "";
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.sn-icon-btn {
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

.sn-icon-btn:hover {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
}

.sn-icon-btn:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

.sn-flow-body {
  margin-top: 16px;
}

.sn-field-label {
  display: block;
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: var(--sn-w-medium, 460);
  color: var(--sn-text-2, #a1a1a6);
}

.sn-field {
  width: 100%;
  height: 44px;
  padding: 0 12px;
  border: 0;
  border-radius: 8px;
  background: var(--sn-step-1, #0f0f10);
  color: var(--sn-text, #ededed);
  font: inherit;
  font-size: 14px;
  font-weight: var(--sn-w-body, 380);
  transition:
    background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    box-shadow 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-field::placeholder {
  color: var(--sn-text-3, #85858b);
}

.sn-field:hover:not(:disabled) {
  background: var(--sn-surface-top, #1c1c1e);
}

.sn-field:focus {
  outline: none;
  background: var(--sn-surface-top, #1c1c1e);
  box-shadow:
    0 0 0 2px var(--sn-focus-ring, rgba(226, 96, 60, 0.62)),
    0 0 0 6px var(--sn-focus-ring-soft, rgba(226, 96, 60, 0.14));
}

.sn-field:disabled {
  background: var(--sn-band, #171718);
  color: var(--sn-text-3, #85858b);
}

.sn-hint {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 1.55;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-text-3, #85858b);
}

.sn-preview-kicker {
  margin: 0 0 8px;
  font-size: 12px;
  font-weight: var(--sn-w-medium, 460);
  color: var(--sn-text-3, #85858b);
}

.sn-busy-note {
  margin: 10px 0 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--sn-text-2, #a1a1a6);
}

.sn-inline-alert {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--sn-danger-soft, rgba(229, 72, 77, 0.14));
  font-size: 12px;
  line-height: 1.5;
  color: var(--sn-danger-text, #f0a3a6);
}

.sn-alert-mark {
  display: grid;
  flex: none;
  place-items: center;
  width: 16px;
  height: 16px;
  margin-top: 1px;
  border: 1px solid currentColor;
  border-radius: 3px;
  font-family: var(--sn-mono, ui-monospace, Consolas, monospace);
  font-size: 10px;
  font-weight: 600;
  line-height: 1;
}

.sn-flow-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
}

.sn-back {
  margin-right: auto;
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

.sn-btn.is-ghost {
  padding: 0 10px;
  background: transparent;
  color: var(--sn-text-2, #a1a1a6);
}

.sn-btn.is-ghost:hover:not(:disabled) {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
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

@media (prefers-reduced-motion: reduce) {
  .sn-btn,
  .sn-icon-btn,
  .sn-field {
    transition: none;
  }
}
</style>
