<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import type { SteamAccount } from '@/types/steam'

import SteamBindFlow from './SteamBindFlow.vue'

const DIALOG_TITLE_ID = 'sn-bind-dialog-title'

const props = withDefaults(
  defineProps<{
    open: boolean
    token: string
    context?: 'checkout'
  }>(),
  {
    context: 'checkout',
  },
)

const emit = defineEmits<{
  close: []
  bound: [account: SteamAccount]
  unauthorized: []
  conflict: []
}>()

const dialogRef = ref<HTMLDialogElement | null>(null)
const flowRef = ref<InstanceType<typeof SteamBindFlow> | null>(null)
const busy = ref(false)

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
  // 子组件在遮罩未打开时挂载，聚焦会失败；showModal() 后再聚焦输入框。
  flowRef.value?.focusInput()
}

function closeDialog(): void {
  const dialog = dialogRef.value
  if (dialog?.open) dialog.close()
  unlockScroll()
  busy.value = false
}

watch(
  () => props.open,
  async (open) => {
    if (open) {
      busy.value = false
      await openDialog()
    } else {
      closeDialog()
    }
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
  if (busy.value) return
  emit('close')
}

function onFlowBusy(value: boolean): void {
  busy.value = value
}

function onFlowCancel(): void {
  if (busy.value) return
  emit('close')
}

function onFlowBound(account: SteamAccount): void {
  emit('bound', account)
}

function onFlowUnauthorized(): void {
  emit('unauthorized')
}

function onFlowConflict(): void {
  emit('conflict')
}
</script>

<template>
  <dialog
    ref="dialogRef"
    class="sn-bind-dialog"
    aria-modal="true"
    aria-labelledby="sn-bind-dialog-title"
    @cancel.prevent="requestClose"
    @click.self="requestClose"
  >
    <div v-if="props.open" class="sn-bind-dialog-body">
      <SteamBindFlow
        ref="flowRef"
        :token="props.token"
        :context="props.context"
        :title-id="DIALOG_TITLE_ID"
        @bound="onFlowBound"
        @cancel="onFlowCancel"
        @busy-change="onFlowBusy"
        @unauthorized="onFlowUnauthorized"
        @conflict="onFlowConflict"
      />
    </div>
  </dialog>
</template>

<style scoped>
.sn-bind-dialog {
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

.sn-bind-dialog::backdrop {
  background: rgba(0, 0, 0, 0.62);
}

.sn-bind-dialog-body {
  box-sizing: border-box;
  width: min(460px, calc(100vw - 32px));
  max-height: calc(100vh - 32px);
  overflow-y: auto;
  padding: 24px;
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
}

.sn-bind-dialog-body :deep(.sn-flow-title) {
  font-size: 19px;
  letter-spacing: -0.005em;
}

@media (max-width: 480px) {
  .sn-bind-dialog-body {
    width: calc(100vw - 24px);
    max-height: calc(100vh - 24px);
    padding: 20px;
  }
}
</style>
