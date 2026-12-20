import { computed, nextTick, useTemplateRef, watch } from 'vue'

import { useProgressiveList } from '@/composables/useProgressiveList'
import { useScrollCue } from '@/composables/useScrollCue'
import type { AwardProviderView } from '@/types/awards'

import type { ProviderRowContent } from '../AwardProviderRow/ProviderRowContent'

const INITIAL_PROVIDER_COUNT = 8
const PROVIDER_BATCH_SIZE = 8
const PROVIDER_SCROLL_THRESHOLD_PX = 120
const PROVIDER_SCROLL_THROTTLE_MS = 200
export interface AwardsSettlePanelProps {
  providers: AwardProviderView[]
  providerId: string | null
  rowContents: Record<string, ProviderRowContent>
  loading?: boolean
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
  // 只有服务账号集合或顺序真正变化时才重置滚动位置，标签切换共用同一批账号不跳回顶部。
  const providerResetKey = computed(() => props.providers.map((provider) => provider.steam_id).join('\u001f'))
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
  const visibleRows = computed(() => visibleProviders.value.flatMap((provider) => {
    const content = props.rowContents[provider.steam_id]
    return content ? [{ provider, content }] : []
  }))
  // 已渲染账号增删只改变列表内容高度，容器尺寸不变：手动重算一次。
  watch(() => [visibleProviders.value.length, hasMoreProviders.value] as const, async () => {
    await nextTick()
    update()
  })
  return {
    isInitialLoading, visibleRows, remainingProviderCount, hasMoreProviders, overflowing, canScrollUp,
    canScrollDown, thumbStyle,
    handleSelectProvider: (steamId: string) => emit('select-provider', steamId),
    handleAddFriend: (steamId: string) => emit('add-friend', steamId),
    handleCopyFriendCode: (steamId: string) => emit('copy-friend-code', steamId),
    handleLoadMoreProviders: () => loadMoreProviders(),
  }
}