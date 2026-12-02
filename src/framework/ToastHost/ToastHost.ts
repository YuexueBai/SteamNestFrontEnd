import { computed } from 'vue'

import { useToast } from '../useToast'

/**
 * 全局轻提示宿主逻辑：读取当前提示状态并计算无障碍角色与样式修饰符。
 */
export function useToastHostLogic() {
  const { toast: activeToast } = useToast()

  const toastRole = computed<'alert' | 'status'>(() =>
    activeToast.value?.type === 'error' ? 'alert' : 'status',
  )

  const toastToneClass = computed(() =>
    activeToast.value ? `toast-banner--${activeToast.value.type}` : '',
  )

  return {
    activeToast,
    toastRole,
    toastToneClass,
  }
}
