import { computed, nextTick, useTemplateRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { useIdentityGate } from '@/composables/useIdentityGate'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { SteamAccount } from '@/types/steam'

import type {
  CommunityAwardsPageExposed,
  CommunityAwardsTab,
} from '../CommunityAwardsPage/CommunityAwardsPage'

export function useAwardsRouteLogic() {
  const route = useRoute()
  const router = useRouter()
  const identityGate = useIdentityGate()
  const steamBindingStore = useSteamBindingStore()

  const awardsPageRef = useTemplateRef<CommunityAwardsPageExposed>('awardsPageRef')

  const initialTab = computed<CommunityAwardsTab>(() =>
    route.query.tab === 'games' ? 'games' : 'awards',
  )

  const isSteamBound = computed<boolean | null>(() => {
    if (steamBindingStore.status === 'bound') return true
    if (steamBindingStore.status === 'unbound') return false
    return null
  })

  const boundSteamAccount = computed<SteamAccount | null>(() =>
    steamBindingStore.status === 'bound' ? steamBindingStore.account : null,
  )

  function handleTabChange(tab: CommunityAwardsTab): void {
    const nextQuery = { ...route.query }
    if (tab === 'games') {
      nextQuery.tab = 'games'
    } else {
      delete nextQuery.tab
    }
    void router.replace({ query: nextQuery })
  }

  async function handleBindSteam(): Promise<void> {
    const account = await identityGate.promptBind({ context: 'checkout' })
    if (account) {
      // 等 store 的 bound / steamAccount 经 props 传到页面，再恢复待处理结算。
      await nextTick()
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
    isSteamBound,
    boundSteamAccount,
    handleTabChange,
    handleBindSteam,
    handleRequireAuth,
  }
}
