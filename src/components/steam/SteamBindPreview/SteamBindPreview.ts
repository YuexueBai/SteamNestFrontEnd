import { computed } from 'vue'

import type { SteamBindPreview } from '@/types/steam'
import { safeExternalUrl } from '@/utils/url'

export interface SteamBindPreviewProps {
  preview: SteamBindPreview
}
export function useSteamBindPreviewLogic(props: Readonly<SteamBindPreviewProps>) {
  const avatarSources = computed(() => {
    const raw = props.preview.avatar_url?.trim() || ''
    return raw ? [raw] : []
  })
  return {
    avatarSources,
    displayName: computed(() => props.preview.personaname?.trim() || props.preview.steam_id),
    /** 资料链接只接受 http(s)，避免 javascript: 等伪协议。 */
    safeProfileUrl: computed(() => safeExternalUrl(props.preview.profile_url)),
  }
}