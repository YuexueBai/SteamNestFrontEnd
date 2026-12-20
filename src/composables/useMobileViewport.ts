import { getCurrentScope, onScopeDispose, ref, type Ref } from 'vue'

export const MOBILE_VIEWPORT_QUERY = '(max-width: 899px)'

/** 响应式媒体查询：SSR / Node 环境没有 matchMedia 时固定返回 false。 */
export function useMobileViewport(query = MOBILE_VIEWPORT_QUERY): Readonly<Ref<boolean>> {
  const matches = ref(false)
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return matches
  const mediaQuery = window.matchMedia(query)
  matches.value = mediaQuery.matches
  const update = (event: MediaQueryListEvent): void => {
    matches.value = event.matches
  }
  const hasModernListener = typeof mediaQuery.addEventListener === 'function'
  if (hasModernListener) mediaQuery.addEventListener('change', update)
  else if (typeof mediaQuery.addListener === 'function') mediaQuery.addListener(update)
  if (getCurrentScope()) {
    onScopeDispose(() => {
      if (hasModernListener) mediaQuery.removeEventListener('change', update)
      else if (typeof mediaQuery.removeListener === 'function') mediaQuery.removeListener(update)
    })
  }
  return matches
}
