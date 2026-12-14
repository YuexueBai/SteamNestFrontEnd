import { computed, nextTick, useTemplateRef, watch } from 'vue'

import { useProgressiveList } from '@/composables/useProgressiveList'
import { useScrollCue } from '@/composables/useScrollCue'
import type { AwardProviderView, ProviderDotState } from '@/types/awards'

import type { ProviderFriendAction } from '../AwardProviderRow/AwardProviderRow'

const INITIAL_PROVIDER_COUNT = 8
const PROVIDER_BATCH_SIZE = 8
const PROVIDER_SCROLL_THRESHOLD_PX = 120
const PROVIDER_SCROLL_THROTTLE_MS = 200
export interface AwardsSettlePanelProps {
  providers: AwardProviderView[]
  providerId: string | null
  providerStates: Record<string, ProviderDotState>
  loading?: boolean
  providerSubtitles?: Record<string, string>
  providerTooltips?: Record<string, string>
  providerDisabled?: Record<string, boolean>
  providerFriendActions?: Record<string, ProviderFriendAction>
  listKey?: string
  announcementKind?: 'awards' | 'games'
}
export type AwardsSettlePanelEmit = {
  'select-provider': [steamId: string]
  'add-friend': [steamId: string]
  'copy-friend-code': [steamId: string]
}
type AwardsSettlePanelEmitFn = {
  (event: 'select-provider', steamId: string): void
  (event: 'add-friend', steamId: string): void
  (event: 'copy-friend-code', steamId: string): void
}
export function useAwardsSettlePanelLogic(
  props: Readonly<AwardsSettlePanelProps>,
  emit: AwardsSettlePanelEmitFn,
) {
  const isInitialLoading = computed(() => Boolean(props.loading) && props.providers.length === 0)
  const providerListRef = useTemplateRef<HTMLElement>('providerListRef')
  const { overflowing, canScrollUp, canScrollDown, thumbStyle, update } = useScrollCue(providerListRef)
  const providerList = computed(() => props.providers)
  const providerResetKey = computed(() => props.listKey ?? '')
  const selectedProviderIndex = computed(() => props.providerId ? props.providers.findIndex((provider) => provider.steam_id === props.providerId) : -1)
  const { visibleItems: visibleProviders, remainingCount: remainingProviderCount, hasMore: hasMoreProviders, loadMore: loadMoreProviders } =
    useProgressiveList({
      items: providerList,
      container: providerListRef,
      initialCount: INITIAL_PROVIDER_COUNT,
      batchSize: PROVIDER_BATCH_SIZE,
      thresholdPx: PROVIDER_SCROLL_THRESHOLD_PX,
      throttleMs: PROVIDER_SCROLL_THROTTLE_MS,
      resetKey: providerResetKey,
      ensureVisibleIndex: selectedProviderIndex,
      observeWindow: false,
    })
  // 已渲染账号增删只改变列表内容高度，容器尺寸不变：手动重算一次。
  watch(() => [visibleProviders.value.length, hasMoreProviders.value] as const, async () => {
    await nextTick()
    update()
  })
  return {
    isInitialLoading, visibleProviders, remainingProviderCount, hasMoreProviders, overflowing, canScrollUp,
    canScrollDown, thumbStyle,
    getProviderDotState: (steamId: string) => props.providerStates[steamId] ?? 'unknown',
    getProviderSubtitle: (steamId: string) => props.providerSubtitles?.[steamId] ?? null,
    getProviderTooltip: (steamId: string) => props.providerTooltips?.[steamId] ?? null,
    getProviderDisabled: (steamId: string) =>
      props.providerDisabled && steamId in props.providerDisabled ? Boolean(props.providerDisabled[steamId]) : null,
    getProviderFriendAction: (steamId: string) => props.providerFriendActions?.[steamId] ?? null,
    handleSelectProvider: (steamId: string) => emit('select-provider', steamId),
    handleAddFriend: (steamId: string) => emit('add-friend', steamId),
    handleCopyFriendCode: (steamId: string) => emit('copy-friend-code', steamId),
    handleLoadMoreProviders: () => loadMoreProviders(),
  }
}