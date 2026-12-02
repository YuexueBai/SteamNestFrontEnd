import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { ApiError } from '@/api/http'
import type AwardsTargetBar from '@/components/awards/AwardsTargetBar/AwardsTargetBar.vue'
import { useAwardOrders } from '@/composables/useAwardOrders'
import type { AwardOrderActionResult } from '@/composables/useAwardOrders'
import { useGameOrders } from '@/composables/useGameOrders'
import { useIdentityGate } from '@/composables/useIdentityGate'
import { useToast } from '@/framework'
import { useAuthStore } from '@/stores/auth'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { AwardAccessState, AwardOrder } from '@/types/awards'
import type { GameOrder } from '@/types/orders'
import type { SteamAccount } from '@/types/steam'

export type OrderTab = 'game' | 'award'
export type BindingBadgeState = 'loading' | 'unbound' | 'bound' | 'error'

type AwardOrderFailure = Extract<AwardOrderActionResult, { ok: false }>

export function useAccountCenterPageLogic() {
  const authStore = useAuthStore()
  const steamBindingStore = useSteamBindingStore()
  const identityGate = useIdentityGate()
  const toast = useToast()
  const route = useRoute()
  const router = useRouter()

  const activeOrderTab = ref<OrderTab>(route.query.orders === 'game' ? 'game' : 'award')

  const {
    items: gameOrders,
    status: gameOrdersStatus,
    error: gameOrdersError,
    actionError: gameOrdersActionError,
    busy: gameOrdersBusy,
    loaded: gameOrdersLoaded,
    load: loadGameOrders,
    pay: payGameOrder,
    cancel: cancelGameOrder,
    retry: retryGameOrder,
    clear: clearGameOrders,
  } = useGameOrders({
    onUnauthorized: () => identityGate.handleUnauthorized(),
  })

  const {
    orders: awardOrders,
    loaded: awardOrdersLoaded,
    loading: awardOrdersLoading,
    error: awardOrdersError,
    busy: awardOrdersBusy,
    load: loadAwardOrders,
    reset: resetAwardOrders,
    pay: payAwardOrder,
    cancel: cancelAwardOrder,
    retry: retryAwardOrder,
  } = useAwardOrders({
    onUnauthorized: () => identityGate.handleUnauthorized(),
  })

  const targetBarRef = useTemplateRef<InstanceType<typeof AwardsTargetBar>>('targetBarRef')

  const isBindFlowVisible = ref(false)
  const isUnbindDialogOpen = ref(false)
  const isUnbindPending = ref(false)
  const unbindErrorMessage = ref('')
  const isLogoutPending = ref(false)

  const isAuthenticated = computed(() => authStore.isAuthenticated)
  const accessToken = computed(() => authStore.session?.accessToken ?? '')

  const steamBindingStatus = computed(() => steamBindingStore.status)
  const boundSteamAccount = computed(() => steamBindingStore.account)
  const steamBindingError = computed(() => steamBindingStore.error)

  const steamProfileUrl = computed(() => {
    const steamId = boundSteamAccount.value?.steam_id
    return steamId ? `https://steamcommunity.com/profiles/${encodeURIComponent(steamId)}` : ''
  })

  /** 已绑定时卡片内容本身即说明状态，不再挂徽标。 */
  const bindingBadgeState = computed<BindingBadgeState>(() => {
    if (steamBindingStatus.value === 'bound') return 'bound'
    if (steamBindingStatus.value === 'unbound') return 'unbound'
    if (steamBindingStatus.value === 'error') return 'error'
    return 'loading'
  })

  const bindingBadgeLabel = computed(() => {
    switch (bindingBadgeState.value) {
      case 'unbound':
        return '未绑定'
      case 'error':
        return '读取失败'
      default:
        return '读取中'
    }
  })

  const targetBarMode = computed<AwardAccessState>(() =>
    steamBindingStatus.value === 'bound' ? 'ready' : 'unbound',
  )

  const isTargetBarLoading = computed(
    () => steamBindingStatus.value === 'idle' || steamBindingStatus.value === 'loading',
  )

  watch(
    () => authStore.isAuthenticated,
    (authenticated) => {
      if (authenticated) {
        if (steamBindingStore.status === 'idle') void steamBindingStore.load()
        return
      }
      isBindFlowVisible.value = false
      isUnbindDialogOpen.value = false
      isUnbindPending.value = false
      unbindErrorMessage.value = ''
    },
    { immediate: true },
  )

  watch(
    () => steamBindingStore.status,
    (status) => {
      if (status !== 'unbound') isBindFlowVisible.value = false
    },
  )

  // 订单切换：奖励与游戏历史订单均按站点账号归属，登录即可查看（解绑后历史订单保持可见）。
  watch(
    () => [authStore.isAuthenticated, activeOrderTab.value] as const,
    ([authenticated, tab]) => {
      if (!authenticated) {
        resetAwardOrders()
        clearGameOrders()
        return
      }
      if (tab === 'game') {
        if (gameOrdersStatus.value === 'idle') void loadGameOrders()
        return
      }
      void loadAwardOrders()
    },
    { immediate: true },
  )

  watch(
    () => route.query.orders,
    (queryTab) => {
      const nextTab: OrderTab = queryTab === 'game' ? 'game' : 'award'
      if (activeOrderTab.value !== nextTab) activeOrderTab.value = nextTab
    },
  )

  const areOrdersLocked = computed(() => !authStore.isAuthenticated)

  const awardOrdersStatusLine = computed(() => {
    if (!authStore.isAuthenticated) return '登录后查看订单'
    if (awardOrdersError.value) return awardOrdersError.value
    if (awardOrdersLoading.value) return '正在读取…'
    if (!awardOrdersLoaded.value) return ''
    if (awardOrders.value.length === 0) return '暂无订单'
    return `共 ${awardOrders.value.length} 笔`
  })

  onMounted(() => {
    if (authStore.isAuthenticated && steamBindingStore.status === 'idle') {
      void steamBindingStore.load()
    }
  })

  function handleBack(): void {
    const historyState = window.history.state as { back?: string | null } | null
    if (historyState?.back) {
      router.back()
      return
    }
    void router.push('/')
  }

  function showNotification(message: string, variant: 'success' | 'error' = 'success'): void {
    toast.show(message, variant, 2600)
  }

  function handleOrdersUnlock(): void {
    if (!authStore.isAuthenticated) {
      void identityGate.openLogin()
    }
  }

  function handleRefreshAwardOrders(): void {
    if (!authStore.isAuthenticated) return
    void loadAwardOrders()
  }

  function selectOrderTab(nextTab: OrderTab): void {
    if (activeOrderTab.value === nextTab) return
    activeOrderTab.value = nextTab
    const nextQuery = { ...route.query }
    if (nextTab === 'game') nextQuery.orders = 'game'
    else delete nextQuery.orders
    void router.replace({ query: nextQuery })
  }

  function handleRefreshGameOrders(): void {
    if (activeOrderTab.value !== 'game') return
    void loadGameOrders()
  }

  function handleGameOrderFailure(result: { kind: string; message: string }): void {
    if (result.kind === 'unauthorized') {
      identityGate.handleUnauthorized()
      return
    }
    if (result.message) showNotification(result.message, 'error')
  }

  async function handlePayGameOrder(order: GameOrder): Promise<void> {
    const result = await payGameOrder(order)
    if (!result.ok) {
      handleGameOrderFailure(result)
      return
    }
    if (result.order.status === 'gifted') {
      showNotification(`支付成功，服务账号已赠送「${result.order.game_name}」。`)
    } else {
      showNotification('支付成功，赠送尚未完成，可稍后重试。')
    }
  }

  async function handleCancelGameOrder(order: GameOrder): Promise<void> {
    const result = await cancelGameOrder(order)
    if (!result.ok) {
      handleGameOrderFailure(result)
      return
    }
    showNotification('订单已取消，已释放预扣余额。')
  }

  async function handleRetryGameOrder(order: GameOrder): Promise<void> {
    const result = await retryGameOrder(order)
    if (!result.ok) {
      handleGameOrderFailure(result)
      return
    }
    if (result.order.status === 'gifted') {
      showNotification(`服务账号已赠送「${result.order.game_name}」。`)
    }
  }

  function handleAwardOrderFailure(result: AwardOrderFailure): void {
    if (result.kind === 'unauthorized') {
      identityGate.handleUnauthorized()
      return
    }
    if (result.message) showNotification(result.message, 'error')
  }

  async function handlePayAwardOrder(order: AwardOrder): Promise<void> {
    const result = await payAwardOrder(order)
    if (!result.ok) {
      handleAwardOrderFailure(result)
      return
    }
    const orderStatus = result.order.status
    if (orderStatus === 'delivered') {
      showNotification('支付成功，社区奖励已全部赠送。')
    } else if (orderStatus === 'paid' || orderStatus === 'delivering') {
      showNotification('支付成功，已开始后台交付，状态将自动更新。')
    } else {
      showNotification('支付成功，交付尚未完成，可在订单中重试。')
    }
  }

  async function handleCancelAwardOrder(order: AwardOrder): Promise<void> {
    const result = await cancelAwardOrder(order)
    if (!result.ok) {
      handleAwardOrderFailure(result)
      return
    }
    showNotification('奖励订单已取消，占用的点数已释放。')
  }

  async function handleRetryAwardOrder(order: AwardOrder): Promise<void> {
    const result = await retryAwardOrder(order)
    if (!result.ok) {
      handleAwardOrderFailure(result)
      return
    }
    const orderStatus = result.order.status
    if (orderStatus === 'delivered') {
      showNotification('社区奖励已全部赠送。')
    } else if (orderStatus === 'paid' || orderStatus === 'delivering') {
      showNotification('已提交后台交付，状态将自动更新。')
    } else {
      showNotification('已重试交付，仍有未成功的奖励，可稍后再次重试。')
    }
  }

  function handleOpenLogin(): void {
    void identityGate.openLogin()
  }

  function openBindFlow(): void {
    isBindFlowVisible.value = true
  }

  function closeBindFlow(restoreFocus = true): void {
    isBindFlowVisible.value = false
    if (restoreFocus) void nextTick(() => targetBarRef.value?.focusBind())
  }

  function handleSteamBound(account: SteamAccount): void {
    steamBindingStore.setBound(account)
    closeBindFlow()
    showNotification('Steam 账号绑定成功。')
  }

  function handleBindCancel(): void {
    closeBindFlow()
  }

  function handleBindUnauthorized(): void {
    closeBindFlow(false)
    identityGate.handleUnauthorized()
  }

  function handleBindConflict(): void {
    closeBindFlow(false)
    void steamBindingStore.load(true)
  }

  function handleRetrySteamBinding(): void {
    void steamBindingStore.load(true)
  }

  function openUnbindDialog(): void {
    unbindErrorMessage.value = ''
    isUnbindDialogOpen.value = true
  }

  function closeUnbindDialog(): void {
    if (isUnbindPending.value) return
    isUnbindDialogOpen.value = false
  }

  async function confirmUnbindSteam(): Promise<void> {
    if (isUnbindPending.value) return
    isUnbindPending.value = true
    unbindErrorMessage.value = ''

    try {
      await steamBindingStore.unbind()
      isUnbindDialogOpen.value = false
      showNotification('已解绑 Steam 账号。')
      // 解绑会取消未支付奖励订单，静默刷新列表同步最新状态。
      if (activeOrderTab.value === 'award') void loadAwardOrders(true)
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        isUnbindDialogOpen.value = false
        identityGate.handleUnauthorized()
        return
      }
      unbindErrorMessage.value =
        caught instanceof ApiError ? caught.message : '解绑失败，请稍后重试。'
    } finally {
      isUnbindPending.value = false
    }
  }

  async function handleLogout(): Promise<void> {
    if (isLogoutPending.value) return
    isLogoutPending.value = true
    try {
      await authStore.logout()
      steamBindingStore.clear()
      isBindFlowVisible.value = false
      isUnbindDialogOpen.value = false
    } finally {
      isLogoutPending.value = false
    }
  }

  return {
    isAuthenticated,
    accessToken,
    activeOrderTab,
    isBindFlowVisible,
    isUnbindDialogOpen,
    isUnbindPending,
    unbindErrorMessage,
    isLogoutPending,
    steamBindingStatus,
    boundSteamAccount,
    steamBindingError,
    steamProfileUrl,
    bindingBadgeState,
    bindingBadgeLabel,
    targetBarMode,
    isTargetBarLoading,
    gameOrders,
    gameOrdersStatus,
    gameOrdersError,
    gameOrdersActionError,
    gameOrdersBusy,
    gameOrdersLoaded,
    awardOrders,
    awardOrdersLoaded,
    awardOrdersLoading,
    awardOrdersBusy,
    areOrdersLocked,
    awardOrdersStatusLine,
    selectOrderTab,
    handleBack,
    handleOrdersUnlock,
    handleRefreshAwardOrders,
    handleRefreshGameOrders,
    handlePayGameOrder,
    handleCancelGameOrder,
    handleRetryGameOrder,
    handlePayAwardOrder,
    handleCancelAwardOrder,
    handleRetryAwardOrder,
    handleOpenLogin,
    openBindFlow,
    handleSteamBound,
    handleBindCancel,
    handleBindUnauthorized,
    handleBindConflict,
    handleRetrySteamBinding,
    openUnbindDialog,
    closeUnbindDialog,
    confirmUnbindSteam,
    handleLogout,
  }
}
