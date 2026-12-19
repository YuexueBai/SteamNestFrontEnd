import { computed, onMounted } from 'vue'

import { useAwardAssetsStore } from '@/stores/awardAssets'
import type { AwardProviderView, ProviderDotState } from '@/types/awards'
import { AWARD_PROVIDER_REASON_LABELS, formatPoints, providerAvatarUrl, providerHardBlocked } from '@/utils/awards'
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
  dotState?: ProviderDotState
  subtitleOverride?: string | null
  tooltipOverride?: string | null
  disabledOverride?: boolean | null
  friendAction?: ProviderFriendAction | null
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
const DOT_ANNOUNCEMENTS: Record<string, Record<string, string>> = {
  awards: { pending: '正在读取可赠送状态', available: '该账号有可赠送的荣誉', unavailable: '该账号暂无可赠送的荣誉', all_ordered: '该账号已为当前目标下单全部奖励' },
  games: { pending: '正在读取赠送资格', available: '该账号可赠送游戏', unavailable: '该账号暂不可赠送游戏' },
}
const DOT_SHORT_LABELS: Record<string, string> = { pending: '读取中', available: '可赠送', unavailable: '暂无可赠送', all_ordered: '已全部下单' }
const BLOCKED_REASONS = new Set(['target_is_provider', 'cookie_expired', 'points_unavailable'])
export function useAwardProviderRowLogic(
  props: Readonly<Required<AwardProviderRowProps>>,
  emit: AwardProviderRowEmitFn,
) {
  const awardAssetsStore = useAwardAssetsStore()
  onMounted(() => void awardAssetsStore.ensureLoaded())
  const displayName = computed(
    () => props.provider.nickname || awardAssetsStore.providerName(props.provider.steam_id) || props.provider.steam_id,
  )
  const localAvatarUrl = computed(() => providerAvatarUrl(props.provider.steam_id, null, awardAssetsStore.providers))
  const apiAvatarUrl = computed(() => props.provider.avatar_url ?? '')
  const isApiAvatarLocal = computed(() => Boolean(apiAvatarUrl.value) && apiAvatarUrl.value.startsWith(`${AVATAR_BASE}/`))
  const avatarSources = computed(() => isApiAvatarLocal.value ? [apiAvatarUrl.value, localAvatarUrl.value] : [localAvatarUrl.value, apiAvatarUrl.value])
  const isAvatarReady = computed(() => isApiAvatarLocal.value || awardAssetsStore.avatarsLoaded)
  const isHardBlocked = computed(() => typeof props.disabledOverride === 'boolean' ? props.disabledOverride : providerHardBlocked(props.provider))
  const dotStatusAnnouncement = computed(() => DOT_ANNOUNCEMENTS[props.announcementKind]?.[props.dotState] ?? '')
  const dotShortLabel = computed(() => DOT_SHORT_LABELS[props.dotState] ?? '')
  // 可用点数用官方点数图标代替文字标签；状态类文案保持纯文本。
  const pointsDisplay = computed<{ showCoin: boolean; text: string }>(() => {
    if (props.subtitleOverride !== null && props.subtitleOverride !== undefined) {
      return { showCoin: false, text: props.subtitleOverride }
    }
    const provider = props.provider
    if (provider.points === null || provider.available_points === null) {
      return { showCoin: false, text: AWARD_PROVIDER_REASON_LABELS[provider.reason] || '点数不可用' }
    }
    if (BLOCKED_REASONS.has(provider.reason)) {
      return { showCoin: false, text: AWARD_PROVIDER_REASON_LABELS[provider.reason] || provider.reason }
    }
    if (provider.reason === 'all_ordered') {
      return { showCoin: false, text: AWARD_PROVIDER_REASON_LABELS.all_ordered }
    }
    const amountText = formatPoints(provider.available_points)
    return {
      showCoin: true,
      text: provider.reason === 'insufficient_points' ? `${amountText} · 点数不足` : amountText,
    }
  })
  const pointsSummaryText = computed(() => pointsDisplay.value.showCoin ? `可用点数 ${pointsDisplay.value.text}` : pointsDisplay.value.text)
  const tooltipText = computed(() => {
    if (props.tooltipOverride) return props.tooltipOverride
    const base = `${displayName.value}：${pointsSummaryText.value}`
    const reservedPoints = props.provider.reserved_points
    const withReserved =
      props.provider.personalized && reservedPoints !== null && reservedPoints > 0 && !isHardBlocked.value
        ? `${base}（已占用 ${formatPoints(reservedPoints)} 点）`
        : base
    return dotShortLabel.value ? `${withReserved}（${dotShortLabel.value}）` : withReserved
  })
  const rowAriaLabel = computed(() => {
    const base = `${displayName.value}，${pointsSummaryText.value}`
    const withFriend = props.friendAction ? `${base}，${props.friendAction.label}` : base
    return dotStatusAnnouncement.value ? `${withFriend}，${dotStatusAnnouncement.value}` : withFriend
  })
  const isFriendActionButton = computed(() => ['add', 'sending', 'copy-code'].includes(props.friendAction?.kind ?? ''))
  const friendButtonToneClass = computed(() => {
    const action = props.friendAction
    if (action?.kind !== 'copy-code') return ''
    return action.tone === 'ok' ? 'award-provider-row__friend-btn--ok' : 'award-provider-row__friend-btn--warn'
  })
  const friendTagToneClass = computed(() => {
    const action = props.friendAction
    if (!action) return ''
    if (action.kind === 'sent') return 'award-provider-row__friend-tag--sent'
    if (action.tone === 'ok') return 'award-provider-row__friend-tag--ok'
    if (action.tone === 'warn') return 'award-provider-row__friend-tag--warn'
    return 'award-provider-row__friend-tag--muted'
  })
  function handleSelectProvider(): void { if (!isHardBlocked.value) emit('select', props.provider.steam_id) }
  function handleRowKeydown(event: KeyboardEvent): void {
    if (event.target !== event.currentTarget) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      handleSelectProvider()
    }
  }
  function handleAddFriend(): void {
    if (isHardBlocked.value) return
    if (props.friendAction?.kind === 'add') emit('add-friend', props.provider.steam_id)
    else if (props.friendAction?.kind === 'copy-code') emit('copy-friend-code', props.provider.steam_id)
  }
  return {
    displayName, avatarSources, isAvatarReady, isHardBlocked, dotStatusAnnouncement,
    showPointsCoin: computed(() => pointsDisplay.value.showCoin),
    pointsText: computed(() => pointsDisplay.value.text),
    tooltipText, rowAriaLabel, isFriendActionButton, friendButtonToneClass, friendTagToneClass,
    handleSelectProvider, handleRowKeydown, handleAddFriend,
  }
}