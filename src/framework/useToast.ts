import { readonly, ref } from 'vue'

export type ToastKind = 'success' | 'error' | 'info'

export interface ToastMessage {
  id: number
  type: ToastKind
  text: string
}

const current = ref<ToastMessage | null>(null)
let nextId = 1
let timer: number | undefined

function clearToast(): void {
  if (timer !== undefined) {
    window.clearTimeout(timer)
    timer = undefined
  }
  current.value = null
}

function showToast(text: string, type: ToastKind = 'success', durationMs = 2800): void {
  if (!text) return
  if (timer !== undefined) window.clearTimeout(timer)
  const id = nextId++
  current.value = { id, type, text }
  if (durationMs > 0) {
    timer = window.setTimeout(() => {
      if (current.value?.id === id) current.value = null
      timer = undefined
    }, durationMs)
  }
}

/** 全局轻提示钩子；由 AppShell 中的 ToastHost 统一渲染。 */
export function useToast() {
  return {
    toast: readonly(current),
    show: showToast,
    clear: clearToast,
  }
}
