import { computed, nextTick, onMounted, useTemplateRef, watch } from 'vue'

import { useProgressiveList } from '@/composables/useProgressiveList'
import { useScrollCue } from '@/composables/useScrollCue'
import { useAwardAssetsStore } from '@/stores/awardAssets'
import type { GiftProvider } from '@/types/gifts'
import { providerAvatarUrl } from '@/utils/awards'

const INITIAL_PROVIDER_COUNT = 8
const PROVIDER_BATCH_SIZE = 8
const PROVIDER_SCROLL_THRESHOLD_PX = 120
const PROVIDER_SCROLL_THROTTLE_MS = 200

export interface GameServiceAccountPickerProps {
  providers: GiftProvider[]
  providerId: string | null
  loading: boolean
  error: string
  /** 赠送资格刷新中 */
  refreshing: boolean
  /** 资格接口返回的错误文案（tone=error 时展示，避免和账号状态重复） */
  eligibilityError: string
  showAddFriend: boolean
  /** 结算栏里占满剩余高度，列表内部滚动 */
  scrollable?: boolean
}

export interface GameServiceAccountPickerEmits {
  (event: 'select', steamId: string): void
  (event: 'refresh'): void
  (event: 'add-friend'): void
}

export function useGameServiceAccountPickerLogic(
  props: Readonly<GameServiceAccountPickerProps>,
  emit: GameServiceAccountPickerEmits,
) {
  const awardAssetsStore = useAwardAssetsStore()

  onMounted(() => {
    void awardAssetsStore.ensureLoaded()
  })

  const providerListElement = useTemplateRef<HTMLElement>('providerListElement')
  const {
    overflowing: isScrollOverflowing,
    canScrollUp,
    canScrollDown,
    thumbStyle: scrollThumbStyle,
    update: updateScrollCue,
  } = useScrollCue(providerListElement)

  const providerList = computed(() => props.providers)
  const selectedProviderIndex = computed(() =>
    props.providerId
      ? props.providers.findIndex((provider) => provider.steam_id === props.providerId)
      : -1,
  )

  const {
    visibleItems: visibleProviders,
    remainingCount: remainingProviderCount,
    hasMore: hasMoreProviders,
    loadMore: loadMoreProviders,
  } = useProgressiveList({
    items: providerList,
    container: providerListElement,
    initialCount: INITIAL_PROVIDER_COUNT,
    batchSize: PROVIDER_BATCH_SIZE,
    thresholdPx: PROVIDER_SCROLL_THRESHOLD_PX,
    throttleMs: PROVIDER_SCROLL_THROTTLE_MS,
    ensureVisibleIndex: selectedProviderIndex,
    observeWindow: true,
  })

  watch(
    () => [visibleProviders.value.length, hasMoreProviders.value] as const,
    async () => {
      await nextTick()
      updateScrollCue()
    },
  )

  const hasProviders = computed(() => props.providers.length > 0)
  const isRefreshBusy = computed(() => props.loading || props.refreshing)

  function getProviderDisplayName(provider: GiftProvider): string {
    return (
      provider.nickname ||
      awardAssetsStore.providerName(provider.steam_id) ||
      provider.steam_id
    )
  }

  /** 本地头像清单就绪前先用接口地址，避免先请求远端再切回本地。 */
  function getProviderAvatarUrl(provider: GiftProvider): string {
    if (awardAssetsStore.avatarsLoaded) {
      return providerAvatarUrl(
        provider.steam_id,
        provider.avatar_url,
        awardAssetsStore.providers,
      )
    }
    return provider.avatar_url ?? ''
  }

  function getProviderStatusText(provider: GiftProvider): string {
    switch (provider.reason) {
      case 'eligible':
        return provider.friendship_days !== null
          ? `好友 ${provider.friendship_days} 天 · 可赠送`
          : '可赠送'
      case 'check_disabled':
        return provider.eligible ? '已关闭好友时长检查 · 可赠送' : '已关闭好友时长检查'
      case 'not_friend':
        return '尚未添加你为好友'
      case 'friendship_too_recent':
        return `好友 ${provider.friendship_days ?? 0} 天 · 需满 ${provider.required_friend_days} 天`
      case 'friend_since_unknown':
        return provider.eligible ? '好友时长未知 · 可赠送' : '好友时长未知'
      case 'unavailable':
        return '暂时不可用'
      default:
        return provider.eligible ? '可赠送' : '暂不可赠送'
    }
  }

  /** 余额只在后端读取成功时展示；未知时整行不出现，避免伪造 “0”。 */
  function getProviderBalanceText(provider: GiftProvider): string {
    if (provider.balance_status !== 'ready' || !provider.balance_formatted) return ''
    return `余额 ${provider.balance_formatted}`
  }

  function getProviderTooltip(provider: GiftProvider): string {
    const balance = getProviderBalanceText(provider)
    const baseText = `${getProviderDisplayName(provider)}：${balance ? `${balance} · ` : ''}${getProviderStatusText(provider)}`
    return provider.error ? `${baseText}（${provider.error}）` : baseText
  }

  function isProviderDisabled(provider: GiftProvider): boolean {
    return provider.reason === 'unavailable'
  }

  function handleSelectProvider(provider: GiftProvider): void {
    if (isProviderDisabled(provider)) return
    emit('select', provider.steam_id)
  }

  function handleRefresh(): void {
    emit('refresh')
  }

  function handleAddFriend(): void {
    emit('add-friend')
  }

  function handleLoadMoreProviders(): void {
    loadMoreProviders()
  }

  return {
    isScrollOverflowing,
    canScrollUp,
    canScrollDown,
    scrollThumbStyle,
    hasProviders,
    visibleProviders,
    remainingProviderCount,
    hasMoreProviders,
    isRefreshBusy,
    getProviderDisplayName,
    getProviderAvatarUrl,
    getProviderStatusText,
    getProviderBalanceText,
    getProviderTooltip,
    isProviderDisabled,
    handleSelectProvider,
    handleRefresh,
    handleAddFriend,
    handleLoadMoreProviders,
  }
}
