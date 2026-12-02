import { computed, onMounted } from 'vue'

import { useAwardAssetsStore } from '@/stores/awardAssets'
import type { AwardProviderView, ProviderDotState } from '@/types/awards'
import {
  AWARD_PROVIDER_REASON_LABELS,
  formatPoints,
  providerAvatarUrl,
  providerHardBlocked,
} from '@/utils/awards'
import { AVATAR_BASE } from '@/utils/avatars'

export interface AwardProviderRowProps {
  provider: AwardProviderView
  selected: boolean
  /** 只在选中行展示 pending / available，未选中行保持灰色。 */
  dotState?: ProviderDotState
  /** 覆盖副标题（例如游戏模式下展示「可用余额…」）。 */
  subtitleOverride?: string | null
  /** 覆盖整行提示文案。 */
  tooltipOverride?: string | null
  /** 覆盖硬禁用状态（游戏模式下由赠送资格可用性决定）。 */
  disabledOverride?: boolean | null
}

export type AwardProviderRowEmit = {
  select: [steamId: string]
}

export function useAwardProviderRowLogic(
  props: Readonly<Required<AwardProviderRowProps>>,
  emit: (event: 'select', steamId: string) => void,
) {
  const awardAssetsStore = useAwardAssetsStore()

  onMounted(() => {
    void awardAssetsStore.ensureLoaded()
  })

  const displayName = computed(
    () =>
      props.provider.nickname ||
      awardAssetsStore.providerName(props.provider.steam_id) ||
      props.provider.steam_id,
  )

  const localAvatarUrl = computed(() =>
    providerAvatarUrl(props.provider.steam_id, null, awardAssetsStore.providers),
  )
  const apiAvatarUrl = computed(() => props.provider.avatar_url ?? '')
  const isApiAvatarLocal = computed(
    () => Boolean(apiAvatarUrl.value) && apiAvatarUrl.value.startsWith(`${AVATAR_BASE}/`),
  )
  const avatarSources = computed(() =>
    isApiAvatarLocal.value
      ? [apiAvatarUrl.value, localAvatarUrl.value]
      : [localAvatarUrl.value, apiAvatarUrl.value],
  )
  const isAvatarReady = computed(
    () => isApiAvatarLocal.value || awardAssetsStore.avatarsLoaded,
  )

  const isHardBlocked = computed(() =>
    typeof props.disabledOverride === 'boolean'
      ? props.disabledOverride
      : providerHardBlocked(props.provider),
  )

  const dotStatusAnnouncement = computed(() => {
    if (props.dotState === 'pending') return '正在读取可赠送状态'
    if (props.dotState === 'available') return '该账号有可赠送的荣誉'
    if (props.dotState === 'unavailable') return '该账号暂无可赠送的荣誉'
    return ''
  })

  const dotShortLabel = computed(() => {
    if (props.dotState === 'pending') return '读取中'
    if (props.dotState === 'available') return '可赠送'
    if (props.dotState === 'unavailable') return '暂无可赠送'
    return ''
  })

  const pointsSummaryText = computed(() => {
    if (props.subtitleOverride !== null && props.subtitleOverride !== undefined) {
      return props.subtitleOverride
    }
    const provider = props.provider
    if (provider.points === null || provider.available_points === null) {
      return AWARD_PROVIDER_REASON_LABELS[provider.reason] || '点数不可用'
    }
    if (
      provider.reason === 'target_is_provider' ||
      provider.reason === 'cookie_expired' ||
      provider.reason === 'points_unavailable'
    ) {
      return AWARD_PROVIDER_REASON_LABELS[provider.reason] || provider.reason
    }
    const availableText = `可用点数 ${formatPoints(provider.available_points)}`
    return provider.reason === 'insufficient_points'
      ? `${availableText} · 点数不足`
      : availableText
  })

  const tooltipText = computed(() => {
    if (props.tooltipOverride) return props.tooltipOverride
    const base = `${displayName.value}：${pointsSummaryText.value}`
    const reservedPoints = props.provider.reserved_points
    const withReserved =
      props.provider.personalized && reservedPoints !== null && !isHardBlocked.value
        ? `${base}（已占用 ${formatPoints(reservedPoints)} 点）`
        : base
    return dotShortLabel.value ? `${withReserved}（${dotShortLabel.value}）` : withReserved
  })

  const rowAriaLabel = computed(() => {
    const base = `${displayName.value}，${pointsSummaryText.value}`
    return dotStatusAnnouncement.value ? `${base}，${dotStatusAnnouncement.value}` : base
  })

  function handleSelectProvider(): void {
    if (isHardBlocked.value) return
    emit('select', props.provider.steam_id)
  }

  return {
    displayName,
    avatarSources,
    isAvatarReady,
    isHardBlocked,
    dotStatusAnnouncement,
    pointsSummaryText,
    tooltipText,
    rowAriaLabel,
    handleSelectProvider,
  }
}
