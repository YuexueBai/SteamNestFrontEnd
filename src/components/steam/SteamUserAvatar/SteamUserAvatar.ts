import { computed, onMounted } from 'vue'

import { useAwardAssetsStore } from '@/stores/awardAssets'

export interface SteamUserAvatarProps {
  steamId?: string | null
  src?: string | null
  name?: string | null
  size?: number
}
/** 头像优先级：显式 src → /avatars/users 本地缓存 → 首字母占位。 */
export function useSteamUserAvatarLogic(props: Readonly<Required<SteamUserAvatarProps>>) {
  const awardAssetsStore = useAwardAssetsStore()
  onMounted(() => void awardAssetsStore.ensureLoaded())
  return {
    avatarSources: computed(() => [props.src ?? '', awardAssetsStore.userAvatar(props.steamId)]),
    fallbackText: computed(() => props.name || awardAssetsStore.userName(props.steamId) || props.steamId || '?'),
    isAvatarReady: computed(() => Boolean(props.src) || awardAssetsStore.avatarsLoaded),
    avatarSizeStyle: computed(() => ({ '--sn-steam-avatar-size': `${props.size}px` })),
  }
}