import { computed, nextTick, useTemplateRef, watch } from 'vue'

import { useProgressiveList } from '@/composables/useProgressiveList'
import { useScrollCue } from '@/composables/useScrollCue'
import type { AwardProviderView, ProviderDotState } from '@/types/awards'
import { formatPoints } from '@/utils/awards'

import type { ProviderFriendAction } from '../AwardProviderRow/AwardProviderRow'

const INITIAL_PROVIDER_COUNT = 8
const PROVIDER_BATCH_SIZE = 8
const PROVIDER_SCROLL_THRESHOLD_PX = 120
const PROVIDER_SCROLL_THROTTLE_MS = 200

export interface AwardsSettlePanelProps {
  providers: AwardProviderView[]
  providerId: string | null
  providerStates: Record<string, ProviderDotState>
  pointDiff: number
  /** 首次加载：只在没有服务账号时显示骨架 */
  loading?: boolean
  /** 可选：覆盖每个服务账号的副标题（例如游戏模式下展示可用余额）。 */
  providerSubtitles?: Record<string, string>
  /** 可选：覆盖每个服务账号的提示文案。 */
  providerTooltips?: Record<string, string>
  /** 可选：覆盖每个服务账号的禁用态。 */
  providerDisabled?: Record<string, boolean>
  /** 可选：游戏模式下每个服务账号的好友操作按钮或成为好友天数标签。 */
  providerFriendActions?: Record<string, ProviderFriendAction>
  /** 可选：右侧状态提示文案（未传时按 pointDiff 生成点数不足提示）。 */
  statusHint?: string
  /** 可选：列表所属场景键（如切换荣誉/游戏 Tab 时重置已渲染批数与滚动位置）。 */
  listKey?: string
}

export type AwardsSettlePanelEmit = {
  'select-provider': [steamId: string]
  'add-friend': [steamId: string]
}

type AwardsSettlePanelEmitFn = {
  (event: 'select-provider', steamId: string): void
  (event: 'add-friend', steamId: string): void
}

export function useAwardsSettlePanelLogic(
  props: Readonly<AwardsSettlePanelProps>,
  emit: AwardsSettlePanelEmitFn,
) {
  const shortageHintText = computed(() => {
    if (props.statusHint !== undefined) return props.statusHint
    return props.pointDiff > 0 ? `还差 ${formatPoints(props.pointDiff)} 点` : ''
  })
  const isInitialLoading = computed(() => Boolean(props.loading) && props.providers.length === 0)

  const providerListRef = useTemplateRef<HTMLElement>('providerListRef')
  const { overflowing, canScrollUp, canScrollDown, thumbStyle, update } =
    useScrollCue(providerListRef)

  const providerList = computed(() => props.providers)
  const providerResetKey = computed(() => props.listKey ?? '')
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
  watch(
    () => [visibleProviders.value.length, hasMoreProviders.value] as const,
    async () => {
      await nextTick()
      update()
    },
  )

  function getProviderDotState(steamId: string): ProviderDotState {
    return props.providerStates[steamId] ?? 'unknown'
  }

  function getProviderSubtitle(steamId: string): string | null {
    return props.providerSubtitles ? (props.providerSubtitles[steamId] ?? null) : null
  }

  function getProviderTooltip(steamId: string): string | null {
    return props.providerTooltips ? (props.providerTooltips[steamId] ?? null) : null
  }

  function getProviderDisabled(steamId: string): boolean | null {
    return props.providerDisabled && steamId in props.providerDisabled
      ? Boolean(props.providerDisabled[steamId])
      : null
  }

  function getProviderFriendAction(steamId: string): ProviderFriendAction | null {
    return props.providerFriendActions ? (props.providerFriendActions[steamId] ?? null) : null
  }

  function handleSelectProvider(steamId: string): void {
    emit('select-provider', steamId)
  }

  function handleAddFriend(steamId: string): void {
    emit('add-friend', steamId)
  }

  function handleLoadMoreProviders(): void {
    loadMoreProviders()
  }

  return {
    shortageHintText,
    isInitialLoading,
    visibleProviders,
    remainingProviderCount,
    hasMoreProviders,
    overflowing,
    canScrollUp,
    canScrollDown,
    thumbStyle,
    getProviderDotState,
    getProviderSubtitle,
    getProviderTooltip,
    getProviderDisabled,
    getProviderFriendAction,
    handleSelectProvider,
    handleAddFriend,
    handleLoadMoreProviders,
  }
}
