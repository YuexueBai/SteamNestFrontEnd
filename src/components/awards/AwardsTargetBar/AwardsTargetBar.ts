import { computed, onMounted, useTemplateRef } from 'vue'
import type { RouteLocationRaw } from 'vue-router'

import { useAwardAssetsStore } from '@/stores/awardAssets'
import type { AwardAccessState, AwardTarget, SteamAccount } from '@/types/awards'

export interface AwardsTargetBarProps {
  mode: AwardAccessState
  /** 公开目录或绑定状态读取中：只显示占位，不在页头复述状态 */
  loading?: boolean
  /** 绑定状态查询失败时的内联错误 */
  error?: string
  target: AwardTarget | null
  account: SteamAccount | null
  /** 已绑定时的 Steam 资料地址；传入后整条栏可点击跳转。 */
  profileUrl?: string
  /** 传入后收礼账号头像变为路由跳转入口（例如 `/account`）。 */
  avatarTo?: RouteLocationRaw
}

export type AwardsTargetBarEmit = {
  login: []
  bind: []
  retry: []
}

type AwardsTargetBarEmitFn = {
  (event: 'login'): void
  (event: 'bind'): void
  (event: 'retry'): void
}

export function useAwardsTargetBarLogic(
  props: Readonly<Required<AwardsTargetBarProps>>,
  emit: AwardsTargetBarEmitFn,
) {
  const awardAssetsStore = useAwardAssetsStore()

  const containerRef = useTemplateRef<HTMLElement>('containerRef')
  const bindButtonRef = useTemplateRef<HTMLButtonElement>('bindButtonRef')

  onMounted(() => {
    void awardAssetsStore.ensureLoaded()
  })

  const steamId = computed(() => props.target?.steam_id || props.account?.steam_id || '')
  const displayName = computed(
    () =>
      props.target?.personaname ||
      awardAssetsStore.userName(steamId.value) ||
      steamId.value ||
      '已绑定的 Steam 账号',
  )

  /** 只有已绑定且拿到资料地址时，整条栏才是跳转入口。 */
  const profileLink = computed(() =>
    props.mode === 'ready' && !props.loading && props.profileUrl ? props.profileUrl : '',
  )
  const isProfileLink = computed(() => Boolean(profileLink.value))

  function openSteamProfile(): void {
    window.open(profileLink.value, '_blank', 'noopener,noreferrer')
  }

  function handleBarClick(event: MouseEvent): void {
    if (!profileLink.value) return
    const targetElement = event.target as HTMLElement | null
    // 栏内按钮/链接保持自身行为，不触发跳转。
    if (targetElement?.closest('button, a')) return
    openSteamProfile()
  }

  function handleBarKeydown(event: KeyboardEvent): void {
    if (!profileLink.value || event.target !== event.currentTarget) return
    openSteamProfile()
  }

  function handleLoginClick(): void {
    emit('login')
  }

  function handleBindClick(): void {
    emit('bind')
  }

  function handleRetryClick(): void {
    emit('retry')
  }

  /** 绑定流程关闭后恢复焦点：优先回到「去绑定」，已绑定时回到整条栏。 */
  function focusBind(): void {
    if (bindButtonRef.value) {
      bindButtonRef.value.focus()
      return
    }
    containerRef.value?.focus()
  }

  return {
    steamId,
    displayName,
    isProfileLink,
    handleBarClick,
    handleBarKeydown,
    handleLoginClick,
    handleBindClick,
    handleRetryClick,
    focusBind,
  }
}
