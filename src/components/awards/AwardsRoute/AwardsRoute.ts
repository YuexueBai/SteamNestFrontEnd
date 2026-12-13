import { computed, useTemplateRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { useIdentityGate } from '@/composables/useIdentityGate'
import { useFeaturesStore } from '@/stores/features'

import type {
  CommunityAwardsPageExposed,
  CommunityAwardsTab,
} from '../CommunityAwardsPage/CommunityAwardsPage'

export function useAwardsRouteLogic() {
  const route = useRoute()
  const router = useRouter()
  const identityGate = useIdentityGate()
  const featuresStore = useFeaturesStore()

  const awardsPageRef = useTemplateRef<CommunityAwardsPageExposed>('awardsPageRef')

  const initialTab = computed<CommunityAwardsTab>(() =>
    route.path === '/games' || route.query.tab === 'games' ? 'games' : 'awards',
  )

  // 荣誉与游戏两个开关独立生效：仅荣誉页签受 community_rewards 控制，不误伤 /games。
  const isRewardsEnabled = computed(
    () => featuresStore.status !== 'ready' || featuresStore.enabled('community_rewards'),
  )

  function handleTabChange(tab: CommunityAwardsTab): void {
    const targetPath = tab === 'games' ? '/games' : '/rewards'
    if (route.path === targetPath) return
    void router.replace({ path: targetPath })
  }

  async function handleBindSteam(): Promise<void> {
    const account = await identityGate.promptBind({ context: 'checkout' })
    if (account) {
      await awardsPageRef.value?.resumeAfterAuth()
    } else {
      awardsPageRef.value?.cancelPendingCheckout()
    }
  }

  async function handleRequireAuth(): Promise<void> {
    const isLoggedIn = await identityGate.openLogin()
    if (!isLoggedIn) awardsPageRef.value?.cancelPendingCheckout()
  }

  return {
    initialTab,
    isRewardsEnabled,
    handleTabChange,
    handleBindSteam,
    handleRequireAuth,
  }
}
