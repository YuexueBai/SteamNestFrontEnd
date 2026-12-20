import { computed, onMounted } from 'vue'

import { useAwardAssetsStore } from '@/stores/awardAssets'
import type { AwardProviderView } from '@/types/awards'
import { providerAvatarUrl } from '@/utils/awards'
import { AVATAR_BASE } from '@/utils/avatars'

import type { ProviderRowContent } from './ProviderRowContent'

export interface AwardProviderRowProps {
  provider: AwardProviderView
  content: ProviderRowContent
  selected?: boolean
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
  onMounted(() => void awardAssetsStore.ensureLoaded())
  const displayName = computed(() => props.content.displayName)
  const localAvatarUrl = computed(() => providerAvatarUrl(props.provider.steam_id, null, awardAssetsStore.providers))
  const apiAvatarUrl = computed(() => props.provider.avatar_url ?? '')
  const isApiAvatarLocal = computed(() => Boolean(apiAvatarUrl.value) && apiAvatarUrl.value.startsWith(`${AVATAR_BASE}/`))
  const avatarSources = computed(() => isApiAvatarLocal.value ? [apiAvatarUrl.value, localAvatarUrl.value] : [localAvatarUrl.value, apiAvatarUrl.value])
  const isAvatarReady = computed(() => isApiAvatarLocal.value || awardAssetsStore.avatarsLoaded)
  const friendAction = computed(() => props.content.friendAction)
  const dotState = computed(() => props.content.dotState)
  const dotStatusAnnouncement = computed(() => props.content.dotAnnouncement)
  const isFriendActionButton = computed(() => ['add', 'sending', 'copy-code'].includes(friendAction.value?.kind ?? ''))
  const friendButtonToneClass = computed(() => {
    const action = friendAction.value
    if (action?.kind !== 'copy-code') return ''
    return action.tone === 'ok' ? 'award-provider-row__friend-btn--ok' : 'award-provider-row__friend-btn--warn'
  })
  const friendTagToneClass = computed(() => {
    const action = friendAction.value
    if (!action) return ''
    if (action.kind === 'sent') return 'award-provider-row__friend-tag--sent'
    if (action.tone === 'ok') return 'award-provider-row__friend-tag--ok'
    if (action.tone === 'warn') return 'award-provider-row__friend-tag--warn'
    return 'award-provider-row__friend-tag--muted'
  })
  function handleSelectProvider(): void { if (!props.content.disabled) emit('select', props.provider.steam_id) }
  function handleRowKeydown(event: KeyboardEvent): void {
    if (event.target !== event.currentTarget) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      handleSelectProvider()
    }
  }
  function handleAddFriend(): void {
    if (props.content.disabled) return
    if (friendAction.value?.kind === 'add') emit('add-friend', props.provider.steam_id)
    else if (friendAction.value?.kind === 'copy-code') emit('copy-friend-code', props.provider.steam_id)
  }
  return {
    displayName, avatarSources, isAvatarReady, dotState, dotStatusAnnouncement,
    showPointsCoin: computed(() => props.content.showCoin),
    pointsText: computed(() => props.content.metricText),
    tooltipText: computed(() => props.content.tooltip),
    rowAriaLabel: computed(() => props.content.ariaLabel),
    friendAction, isFriendActionButton, friendButtonToneClass, friendTagToneClass,
    handleSelectProvider, handleRowKeydown, handleAddFriend,
  }
}
