<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    busy?: boolean
    error?: string
  }>(),
  {
    busy: false,
    error: '',
  },
)

const emit = defineEmits<{
  close: []
  confirm: []
}>()

const UNBIND_TITLE_ID = 'sn-unbind-title'

const dialogRef = ref<HTMLDialogElement | null>(null)
const cancelRef = ref<HTMLButtonElement | null>(null)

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
      dialog.setAttribute('open', '')
    }
  }
  lockScroll()
  await nextTick()
  cancelRef.value?.focus()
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
  if (props.busy) return
  emit('close')
}

function requestConfirm(): void {
  if (props.busy) return
  emit('confirm')
}
</script>

<template>
  <dialog
    ref="dialogRef"
    class="sn-unbind-dialog"
    aria-modal="true"
    aria-labelledby="sn-unbind-title"
    :aria-busy="props.busy"
    @cancel.prevent="requestClose"
    @click.self="requestClose"
  >
    <div v-if="props.open" class="sn-unbind-body">
      <div class="sn-unbind-head">
        <h3 :id="UNBIND_TITLE_ID" class="sn-unbind-title">解绑 Steam 账号</h3>
        <button
          v-if="!props.busy"
          class="sn-icon-btn"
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
      </div>

      <div class="sn-unbind-main">
        <p class="sn-unbind-lead">
          解绑后，社区荣誉、游戏赠送等依赖 Steam 账号的功能将不可用，直到重新绑定。
        </p>
        <ul class="sn-consequences">
          <li>服务账号尚未处理的好友请求会被撤回；</li>
          <li>未支付的游戏订单会被取消，锁定的礼物库存会释放；</li>
          <li>已同步的 Steam 好友缓存会被清除；</li>
          <li>赠送记录与已支付订单会保留。</li>
        </ul>

        <div v-if="props.error" class="sn-inline-alert" role="alert">
          <span class="sn-alert-mark" aria-hidden="true">!</span>
          <span>{{ props.error }}</span>
        </div>
      </div>

      <div class="sn-unbind-actions">
        <button
          ref="cancelRef"
          class="sn-btn is-secondary"
          type="button"
          :disabled="props.busy"
          @click="requestClose"
        >
          取消
        </button>
        <button
          class="sn-btn is-danger"
          type="button"
          :disabled="props.busy"
          :aria-busy="props.busy"
          @click="requestConfirm"
        >
          {{ props.busy ? '解绑中…' : '确认解绑' }}
        </button>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.sn-unbind-dialog {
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

.sn-unbind-dialog::backdrop {
  background: rgba(0, 0, 0, 0.62);
}

.sn-unbind-body {
  box-sizing: border-box;
  width: min(460px, calc(100vw - 32px));
  max-height: calc(100vh - 32px);
  overflow-y: auto;
  border-radius: var(--sn-r-card, 14px);
  background: linear-gradient(
    180deg,
    var(--sn-surface-top, #1c1c1e) 0%,
    var(--sn-surface, #19191b) 100%
  );
  color: var(--sn-text, #ededed);
  box-shadow:
    0 24px 64px rgba(0, 0, 0, 0.5),
    inset 0 1px 0 rgba(237, 237, 237, 0.04);
  font-family: var(--sn-font, "Inter", "Segoe UI Variable Text", "Segoe UI", "PingFang SC",
    "HarmonyOS Sans SC", "Microsoft YaHei", system-ui, sans-serif);
}

.sn-unbind-body,
.sn-unbind-body * {
  box-sizing: border-box;
}

.sn-unbind-head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 24px 24px 0;
}

.sn-unbind-title {
  margin: 0;
  font-size: 19px;
  font-weight: var(--sn-w-medium, 460);
  letter-spacing: -0.005em;
  color: var(--sn-text, #ededed);
}

.sn-icon-btn {
  display: grid;
  flex: none;
  place-items: center;
  width: 28px;
  height: 28px;
  margin-left: auto;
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

.sn-unbind-main {
  padding: 12px 24px 0;
}

.sn-unbind-lead {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.7;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-text-2, #a1a1a6);
}

.sn-consequences {
  margin: 14px 0 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid var(--sn-line-soft, rgba(237, 237, 237, 0.07));
}

.sn-consequences li {
  position: relative;
  padding: 9px 0 9px 18px;
  border-bottom: 1px solid var(--sn-line-soft, rgba(237, 237, 237, 0.07));
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--sn-text-2, #a1a1a6);
}

.sn-consequences li::before {
  content: "";
  position: absolute;
  left: 2px;
  top: 16px;
  width: 5px;
  height: 5px;
  background: var(--sn-text-3, #85858b);
}

.sn-inline-alert {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 14px;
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

.sn-unbind-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  padding: 20px 24px 24px;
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

.sn-btn.is-secondary {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
}

.sn-btn.is-secondary:hover:not(:disabled) {
  background: var(--sn-step-4, #333336);
}

.sn-btn.is-danger {
  background: rgba(229, 72, 77, 0.20);
  color: var(--sn-danger-text, #f0a3a6);
}

.sn-btn.is-danger:hover:not(:disabled) {
  background: rgba(229, 72, 77, 0.28);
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

@media (max-width: 480px) {
  .sn-unbind-body {
    width: calc(100vw - 24px);
    max-height: calc(100vh - 24px);
  }

  .sn-unbind-head {
    padding: 20px 20px 0;
  }

  .sn-unbind-main {
    padding: 12px 20px 0;
  }

  .sn-unbind-actions {
    padding: 18px 20px 20px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sn-btn,
  .sn-icon-btn {
    transition: none;
  }
}
</style>
