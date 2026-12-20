import { computed, onMounted } from 'vue'

import { useAwardAssetsStore } from '@/stores/awardAssets'
import type { AwardProviderView, ProviderDotState } from '@/types/awards'
import { providerAvatarUrl } from '@/utils/awards'
import { AVATAR_BASE } from '@/utils/avatars'

import type { ProviderRowContent } from '../AwardProviderRow/ProviderRowContent'

export interface MobileProviderBarProps {
  provider: AwardProviderView | null
  content: ProviderRowContent | null
  providerCount: number
  loading?: boolean
  isGamesTab: boolean
}
export type MobileProviderBarEmit = { 'open-sheet': [] }
type MobileProviderBarEmitFn = (event: 'open-sheet') => void
type FriendPill = { label: string; tone: 'warn' | 'muted' | 'ok'; title: string }
export function useMobileProviderBarLogic(
  props: Readonly<MobileProviderBarProps>,
  emit: MobileProviderBarEmitFn,
) {
  const awardAssetsStore = useAwardAssetsStore()
  onMounted(() => void awardAssetsStore.ensureLoaded())
  const isLoading = computed(() => Boolean(props.loading) && !props.provider)
  const isEmpty = computed(() => !isLoading.value && (!props.provider || !props.content))
  const displayName = computed(() => props.content?.displayName || props.provider?.nickname || props.provider?.steam_id || '服务账号')
  const localAvatarUrl = computed(() => providerAvatarUrl(props.provider?.steam_id ?? '', null, awardAssetsStore.providers))
  const apiAvatarUrl = computed(() => props.provider?.avatar_url ?? '')
  const isApiAvatarLocal = computed(() => Boolean(apiAvatarUrl.value) && apiAvatarUrl.value.startsWith(`${AVATAR_BASE}/`))
  const avatarSources = computed(() => isApiAvatarLocal.value ? [apiAvatarUrl.value, localAvatarUrl.value] : [localAvatarUrl.value, apiAvatarUrl.value])
  const isAvatarReady = computed(() => Boolean(props.provider) && (isApiAvatarLocal.value || awardAssetsStore.avatarsLoaded))
  const dotState = computed<ProviderDotState>(() => props.content?.dotState ?? 'unknown')
  const dotToneClass = computed(() => {
    switch (dotState.value) {
      case 'available': return 'mobile-provider-bar__dot--available'
      case 'pending':
      case 'unavailable': return 'mobile-provider-bar__dot--warn'
      default: return 'mobile-provider-bar__dot--muted'
    }
  })
  const isDotPending = computed(() => dotState.value === 'pending')
  const showCoin = computed(() => Boolean(props.content?.showCoin))
  const metricText = computed(() => props.content?.metricText ?? '')
  const friendPill = computed<FriendPill | null>(() => {
    if (!props.isGamesTab) return null
    const action = props.content?.friendAction
    if (!action) return null
    const isBlocking = action.kind === 'add' || action.kind === 'copy-code' || action.tone === 'warn'
    if (!isBlocking) return null
    return { label: action.label, tone: action.tone ?? 'muted', title: action.tooltip ?? '' }
  })
  const barAriaLabel = computed(() => {
    if (isEmpty.value) return '暂无可用服务账号'
    const metric = metricText.value ? `，${metricText.value}` : ''
    return `当前服务账号 ${displayName.value}${metric}，切换服务账号`
  })
  function handleOpenSheet(): void {
    if (isLoading.value || isEmpty.value) return
    emit('open-sheet')
  }
  return {
    isLoading, isEmpty, displayName, avatarSources, isAvatarReady, dotToneClass, isDotPending,
    showCoin, metricText, friendPill, barAriaLabel, handleOpenSheet,
  }
}
