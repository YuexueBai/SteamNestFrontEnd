import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from 'vue'

import { useAwardAssetsStore } from '@/stores/awardAssets'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { AwardTarget } from '@/types/awards'

/** 绑定用户资料的唯一投影：offer.target 最新值 → 绑定账号字段 → 头像清单 → SteamID。 */
export function useBoundSteamProfile(
  offerTarget: MaybeRefOrGetter<AwardTarget | null | undefined> = null,
): ComputedRef<AwardTarget | null> {
  const bindingStore = useSteamBindingStore()
  const awardAssetsStore = useAwardAssetsStore()
  return computed(() => {
    const target = toValue(offerTarget)
    const account = bindingStore.account
    const steamId = target?.steam_id || account?.steam_id || ''
    if (!steamId) return null
    const accountMatches = account?.steam_id === steamId ? account : null
    return {
      steam_id: steamId,
      personaname:
        target?.personaname || accountMatches?.personaname || awardAssetsStore.userName(steamId) || steamId,
      avatar_url:
        target?.avatar_url || accountMatches?.avatar_url || awardAssetsStore.userAvatar(steamId) || null,
      profile_public: target?.profile_public ?? true,
    }
  })
}
