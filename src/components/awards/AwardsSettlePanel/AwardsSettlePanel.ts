import { computed, nextTick, useTemplateRef, watch } from 'vue'

import { useScrollCue } from '@/composables/useScrollCue'
import type { AwardProviderView, ProviderDotState } from '@/types/awards'
import { formatPoints } from '@/utils/awards'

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
  /** 可选：右侧状态提示文案（未传时按 pointDiff 生成点数不足提示）。 */
  statusHint?: string
}

export type AwardsSettlePanelEmit = {
  'select-provider': [steamId: string]
}

export function useAwardsSettlePanelLogic(
  props: Readonly<AwardsSettlePanelProps>,
  emit: (event: 'select-provider', steamId: string) => void,
) {
  const shortageHintText = computed(() => {
    if (props.statusHint !== undefined) return props.statusHint
    return props.pointDiff > 0 ? `还差 ${formatPoints(props.pointDiff)} 点` : ''
  })
  const isInitialLoading = computed(() => Boolean(props.loading) && props.providers.length === 0)

  const providerListRef = useTemplateRef<HTMLElement>('providerListRef')
  const { overflowing, canScrollUp, canScrollDown, thumbStyle, update } =
    useScrollCue(providerListRef)

  // 账号增删只改变列表内容高度，容器尺寸不变：手动重算一次。
  watch(
    () => props.providers.length,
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

  function handleSelectProvider(steamId: string): void {
    emit('select-provider', steamId)
  }

  return {
    shortageHintText,
    isInitialLoading,
    overflowing,
    canScrollUp,
    canScrollDown,
    thumbStyle,
    getProviderDotState,
    getProviderSubtitle,
    getProviderTooltip,
    getProviderDisabled,
    handleSelectProvider,
  }
}
