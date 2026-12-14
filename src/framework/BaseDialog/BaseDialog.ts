import { nextTick, onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue'

import { acquireBackgroundPause } from '../motionBudget'
import { acquireScrollLock } from '../useScrollLock'

export interface BaseDialogProps {
  open: boolean
  busy?: boolean
  ariaLabel?: string
  ariaLabelledby?: string
  dialogClass?: string
}
export interface BaseDialogCallbacks {
  onClose: () => void
  onOpened: () => void
}
/** 统一原生 `<dialog>` 模态框：showModal 降级、引用计数滚动锁、ESC/遮罩关闭与 busy 锁定。 */
export function useBaseDialogLogic(props: Readonly<BaseDialogProps>, callbacks: BaseDialogCallbacks) {
  const dialogElementRef = useTemplateRef<HTMLDialogElement>('dialogElementRef')
  let releaseScrollLock: (() => void) | null = null
  let releaseBackgroundPause: (() => void) | null = null
  function releasePageLocks(): void {
    releaseScrollLock?.()
    releaseScrollLock = null
    releaseBackgroundPause?.()
    releaseBackgroundPause = null
  }
  async function openNativeDialog(): Promise<void> {
    const dialogElement = dialogElementRef.value
    if (!dialogElement) return
    if (!dialogElement.open) {
      try {
        dialogElement.showModal()
      } catch {
        dialogElement.setAttribute('open', '')
      }
    }
    releaseScrollLock ||= acquireScrollLock()
    releaseBackgroundPause ||= acquireBackgroundPause()
    await nextTick()
    callbacks.onOpened()
  }
  function closeNativeDialog(): void {
    const dialogElement = dialogElementRef.value
    if (dialogElement?.open) dialogElement.close()
    releasePageLocks()
  }
  watch(
    () => props.open,
    async (isOpen) => {
      if (isOpen) await openNativeDialog()
      else closeNativeDialog()
    },
    { flush: 'post' },
  )
  onMounted(() => {
    if (props.open) void openNativeDialog()
  })
  onBeforeUnmount(closeNativeDialog)
  return {
    handleDismissRequest: () => {
      if (!props.busy) callbacks.onClose()
    },
  }
}