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

export type ProviderFriendActionKind = 'add' | 'sending' | 'sent' | 'days' | 'copy-code'

export type ProviderFriendActionTone = 'ok' | 'warn' | 'muted'

export interface ProviderFriendAction {
  kind: ProviderFriendActionKind
  label: string
  tone?: ProviderFriendActionTone
  tooltip?: string
}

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
  /** 游戏模式下的好友操作点或好友天数标签（非好友可点「添加好友」，发送后显示「已发送」，成为好友后显示天数）。 */
  friendAction?: ProviderFriendAction | null
  /** 播报上下文：区分社区荣誉与游戏赠送，避免在游戏页读屏播报“荣誉”。 */
  announcementKind?: 'awards' | 'games'
}

export type AwardProviderRowEmit = {
  select: [steamId: string]
  'add-friend': [steamId: string]
  'copy-friend-code': [steamId: string]
}

type AwardProviderRowEmitFn = {
  (event: 'select', steamId: string): void
  (event: 'add-friend', steamId: string): void
  (event: 'copy-friend-code', steamId: string): void
}

export function useAwardProviderRowLogic(
  props: Readonly<Required<AwardProviderRowProps>>,
  emit: AwardProviderRowEmitFn,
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
    if (props.announcementKind === 'games') {
      if (props.dotState === 'pending') return '正在读取赠送资格'
      if (props.dotState === 'available') return '该账号可赠送游戏'
      if (props.dotState === 'unavailable') return '该账号暂不可赠送游戏'
      return ''
    }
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

  // 可用点数用官方点数图标代替文字标签；状态类文案保持纯文本。
  const pointsDisplay = computed<{ showCoin: boolean; text: string }>(() => {
    if (props.subtitleOverride !== null && props.subtitleOverride !== undefined) {
      return { showCoin: false, text: props.subtitleOverride }
    }
    const provider = props.provider
    if (provider.points === null || provider.available_points === null) {
      return {
        showCoin: false,
        text: AWARD_PROVIDER_REASON_LABELS[provider.reason] || '点数不可用',
      }
    }
    if (
      provider.reason === 'target_is_provider' ||
      provider.reason === 'cookie_expired' ||
      provider.reason === 'points_unavailable'
    ) {
      return {
        showCoin: false,
        text: AWARD_PROVIDER_REASON_LABELS[provider.reason] || provider.reason,
      }
    }
    const amountText = formatPoints(provider.available_points)
    return {
      showCoin: true,
      text: provider.reason === 'insufficient_points' ? `${amountText} · 点数不足` : amountText,
    }
  })

  const showPointsCoin = computed(() => pointsDisplay.value.showCoin)
  const pointsText = computed(() => pointsDisplay.value.text)
  // 供 tooltip / aria-label 播报，保留「可用点数」语义，读屏不丢上下文。
  const pointsSummaryText = computed(() =>
    pointsDisplay.value.showCoin ? `可用点数 ${pointsText.value}` : pointsText.value,
  )

  const tooltipText = computed(() => {
    if (props.tooltipOverride) return props.tooltipOverride
    const base = `${displayName.value}：${pointsSummaryText.value}`
    const reservedPoints = props.provider.reserved_points
    const withReserved =
      props.provider.personalized &&
      reservedPoints !== null &&
      reservedPoints > 0 &&
      !isHardBlocked.value
        ? `${base}（已占用 ${formatPoints(reservedPoints)} 点）`
        : base
    return dotShortLabel.value ? `${withReserved}（${dotShortLabel.value}）` : withReserved
  })

  const rowAriaLabel = computed(() => {
    const base = `${displayName.value}，${pointsSummaryText.value}`
    const withFriend = props.friendAction ? `${base}，${props.friendAction.label}` : base
    return dotStatusAnnouncement.value
      ? `${withFriend}，${dotStatusAnnouncement.value}`
      : withFriend
  })

  const isFriendActionButton = computed(() => {
    const kind = props.friendAction?.kind
    return kind === 'add' || kind === 'sending' || kind === 'copy-code'
  })

  const friendButtonToneClass = computed(() => {
    const action = props.friendAction
    if (!action || action.kind !== 'copy-code') return ''
    return action.tone === 'ok'
      ? 'award-provider-row__friend-btn--ok'
      : 'award-provider-row__friend-btn--warn'
  })

  const friendTagToneClass = computed(() => {
    const action = props.friendAction
    if (!action) return ''
    if (action.kind === 'sent') return 'award-provider-row__friend-tag--sent'
    if (action.tone === 'ok') return 'award-provider-row__friend-tag--ok'
    if (action.tone === 'warn') return 'award-provider-row__friend-tag--warn'
    return 'award-provider-row__friend-tag--muted'
  })

  function handleSelectProvider(): void {
    if (isHardBlocked.value) return
    emit('select', props.provider.steam_id)
  }

  function handleRowKeydown(event: KeyboardEvent): void {
    if (event.target !== event.currentTarget) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      handleSelectProvider()
    }
  }

  function handleAddFriend(): void {
    if (isHardBlocked.value) return
    if (props.friendAction?.kind === 'add') {
      emit('add-friend', props.provider.steam_id)
      return
    }
    if (props.friendAction?.kind === 'copy-code') {
      emit('copy-friend-code', props.provider.steam_id)
    }
  }

  return {
    displayName,
    avatarSources,
    isAvatarReady,
    isHardBlocked,
    dotStatusAnnouncement,
    showPointsCoin,
    pointsText,
    pointsSummaryText,
    tooltipText,
    rowAriaLabel,
    isFriendActionButton,
    friendButtonToneClass,
    friendTagToneClass,
    handleSelectProvider,
    handleRowKeydown,
    handleAddFriend,
  }
}
