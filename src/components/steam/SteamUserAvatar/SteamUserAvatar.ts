import { computed, onMounted } from 'vue'

import { useAwardAssetsStore } from '@/stores/awardAssets'

export interface SteamUserAvatarProps {
  steamId?: string | null
  src?: string | null
  name?: string | null
  size?: number
}

/**
 * Steam 用户头像逻辑（基于框架层 `SmartImage`）。
 * 优先级：显式 `src` → `/avatars/users` 本地缓存 → 首字母占位。
 */
export function useSteamUserAvatarLogic(props: Readonly<Required<SteamUserAvatarProps>>) {
  const awardAssetsStore = useAwardAssetsStore()

  onMounted(() => {
    void awardAssetsStore.ensureLoaded()
  })

  const avatarSources = computed(() => [
    props.src ?? '',
    awardAssetsStore.userAvatar(props.steamId),
  ])

  const fallbackText = computed(
    () => props.name || awardAssetsStore.userName(props.steamId) || props.steamId || '?',
  )

  const isAvatarReady = computed(
    () => Boolean(props.src) || awardAssetsStore.avatarsLoaded,
  )

  const avatarSizeStyle = computed(() => ({
    '--sn-steam-avatar-size': `${props.size}px`,
  }))

  return {
    avatarSources,
    fallbackText,
    isAvatarReady,
    avatarSizeStyle,
  }
}
