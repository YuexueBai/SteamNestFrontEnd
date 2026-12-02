import { nextTick, ref, useTemplateRef } from 'vue'

export interface PasswordFieldProps {
  id: string
  label: string
  modelValue: string
  placeholder?: string
  autocomplete?: string
  name?: string
  disabled?: boolean
  invalid?: boolean
  describedBy?: string
}

export interface PasswordFieldCallbacks {
  onUpdateModelValue: (value: string) => void
  onInput: (event: Event) => void
}

export function usePasswordFieldLogic(callbacks: PasswordFieldCallbacks) {
  const isPasswordVisible = ref(false)
  const passwordInputRef = useTemplateRef<HTMLInputElement>('passwordInputRef')

  function handlePasswordInput(event: Event): void {
    const inputElement = event.target as HTMLInputElement
    callbacks.onUpdateModelValue(inputElement.value)
    callbacks.onInput(event)
  }

  /** 切换可见性时保留光标位置，不丢焦点。 */
  async function togglePasswordVisibility(): Promise<void> {
    const inputElement = passwordInputRef.value
    const selectionStart = inputElement?.selectionStart ?? null
    const selectionEnd = inputElement?.selectionEnd ?? null

    isPasswordVisible.value = !isPasswordVisible.value
    await nextTick()

    if (!inputElement) return
    inputElement.focus()
    if (selectionStart !== null && selectionEnd !== null) {
      try {
        inputElement.setSelectionRange(selectionStart, selectionEnd)
      } catch {
        // 某些浏览器在 type 切换瞬间不允许设置选区，忽略即可。
      }
    }
  }

  function focus(): void {
    passwordInputRef.value?.focus()
    passwordInputRef.value?.select()
  }

  return {
    isPasswordVisible,
    handlePasswordInput,
    togglePasswordVisibility,
    focus,
  }
}
