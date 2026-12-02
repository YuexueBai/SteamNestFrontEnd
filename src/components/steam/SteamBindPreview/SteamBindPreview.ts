import { computed, ref, watch } from 'vue'

import type { SteamBindPreview } from '@/types/steam'

export interface SteamBindPreviewProps {
  preview: SteamBindPreview
}

export function useSteamBindPreviewLogic(props: Readonly<SteamBindPreviewProps>) {
  const isAvatarLoadFailed = ref(false)

  watch(
    () => [props.preview.steam_id, props.preview.avatar_url] as const,
    () => {
      isAvatarLoadFailed.value = false
    },
  )

  const avatarSource = computed(() => props.preview.avatar_url?.trim() || '')
  const displayName = computed(
    () => props.preview.personaname?.trim() || props.preview.steam_id,
  )
  const avatarInitial = computed(() => displayName.value.slice(0, 1).toUpperCase() || '?')

  /** 资料链接只接受 http(s)，避免 javascript: 等伪协议。 */
  const safeProfileUrl = computed(() => {
    const rawProfileUrl = props.preview.profile_url?.trim()
    if (!rawProfileUrl) return ''
    try {
      const parsedUrl = new URL(rawProfileUrl)
      return parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:'
        ? parsedUrl.toString()
        : ''
    } catch {
      return ''
    }
  })

  function handleAvatarError(): void {
    isAvatarLoadFailed.value = true
  }

  return {
    isAvatarLoadFailed,
    avatarSource,
    displayName,
    avatarInitial,
    safeProfileUrl,
    handleAvatarError,
  }
}
