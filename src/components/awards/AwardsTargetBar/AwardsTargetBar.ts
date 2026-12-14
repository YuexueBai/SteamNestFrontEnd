import { computed, onMounted, useTemplateRef } from 'vue'
import type { RouteLocationRaw } from 'vue-router'

import { useAuthStore } from '@/stores/auth'
import { useAwardAssetsStore } from '@/stores/awardAssets'
import type { AwardAccessState, AwardTarget } from '@/types/awards'
import type { SteamAccount } from '@/types/steam'

export interface AwardsTargetBarProps {
  mode: AwardAccessState
  loading?: boolean
  error?: string
  target: AwardTarget | null
  account: SteamAccount | null
  profileUrl?: string
  avatarTo?: RouteLocationRaw
}
export type AwardsTargetBarEmit = { login: []; bind: []; retry: [] }
type AwardsTargetBarEmitFn = {
  (event: 'login'): void
  (event: 'bind'): void
  (event: 'retry'): void
}
export function useAwardsTargetBarLogic(
  props: Readonly<Required<AwardsTargetBarProps>>,
  emit: AwardsTargetBarEmitFn,
) {
  const authStore = useAuthStore()
  const awardAssetsStore = useAwardAssetsStore()
  const containerRef = useTemplateRef<HTMLElement>('containerRef')
  const bindButtonRef = useTemplateRef<HTMLButtonElement>('bindButtonRef')
  onMounted(() => void awardAssetsStore.ensureLoaded())
  const isLoading = computed(() => props.loading || props.mode === 'loading')
  const isError = computed(() => props.mode === 'error')
  const isUnbound = computed(() => props.mode === 'unbound')
  const steamId = computed(() => isUnbound.value || isError.value ? '' : (props.target?.steam_id || props.account?.steam_id || ''))
  const avatarSrc = computed(() => isUnbound.value || isError.value ? null : (props.target?.avatar_url ?? null))
  const displayName = computed(() => {
    if (isUnbound.value || isError.value) return authStore.session?.username?.trim() || '当前账号'
    return props.target?.personaname || awardAssetsStore.userName(steamId.value) || steamId.value || '已绑定的 Steam 账号'
  })
  const errorMessage = computed(() => props.error || (isError.value ? '读取绑定状态失败，请稍后重试。' : ''))
  /** 只有已绑定且拿到资料地址时，整条栏才是跳转入口。 */
  const profileLink = computed(() => props.mode === 'ready' && !isLoading.value && props.profileUrl ? props.profileUrl : '')
  const isProfileLink = computed(() => Boolean(profileLink.value))
  function openSteamProfile(): void { window.open(profileLink.value, '_blank', 'noopener,noreferrer') }
  function handleBarClick(event: MouseEvent): void {
    if (!profileLink.value || (event.target as HTMLElement | null)?.closest('button, a')) return
    openSteamProfile()
  }
  function handleBarKeydown(event: KeyboardEvent): void { if (profileLink.value && event.target === event.currentTarget) openSteamProfile() }
  /** 绑定流程关闭后恢复焦点：优先回到「绑定steam」，已绑定时回到整条栏。 */
  function focusBind(): void {
    if (bindButtonRef.value) bindButtonRef.value.focus()
    else containerRef.value?.focus()
  }
  return {
    isLoading, isError, isUnbound, steamId, avatarSrc, displayName, errorMessage, isProfileLink,
    handleBarClick, handleBarKeydown, handleLoginClick: () => emit('login'),
    handleBindClick: () => emit('bind'), handleRetryClick: () => emit('retry'), focusBind,
  }
}