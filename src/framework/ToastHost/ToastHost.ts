import { computed } from 'vue'

import { useToast } from '../useToast'

export function useToastHostLogic() {
  const { toast: activeToast } = useToast()
  const toastRole = computed<'alert' | 'status'>(() => (activeToast.value?.type === 'error' ? 'alert' : 'status'))
  const toastToneClass = computed(() => (activeToast.value ? `toast-banner--${activeToast.value.type}` : ''))
  return { activeToast, toastRole, toastToneClass }
}