import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { ApiError } from '@/api/http'
import type LoginCard from '@/components/auth/LoginCard/LoginCard.vue'
import type AwardsTargetBar from '@/components/awards/AwardsTargetBar/AwardsTargetBar.vue'
import { useAwardOrders } from '@/composables/useAwardOrders'
import { useBoundSteamProfile } from '@/composables/useBoundSteamProfile'
import { useGameOrders } from '@/composables/useGameOrders'
import { useIdentityGate } from '@/composables/useIdentityGate'
import { useToast } from '@/framework'
import { useAuthStore } from '@/stores/auth'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { AwardAccessState, AwardOrder } from '@/types/awards'
import type { GameOrder } from '@/types/orders'

export type OrderTab = 'game' | 'award'
export function useAccountCenterPageLogic() {
  const authStore = useAuthStore()
  const steamBindingStore = useSteamBindingStore()
  const identityGate = useIdentityGate()
  const toast = useToast()
  const route = useRoute()
  const router = useRouter()
  const activeOrderTab = ref<OrderTab>(route.query.orders === 'game' ? 'game' : 'award')
  const targetBarRef = useTemplateRef<InstanceType<typeof AwardsTargetBar>>('targetBarRef')
  const loginCardRef = useTemplateRef<InstanceType<typeof LoginCard>>('loginCardRef')
  const isUnbindDialogOpen = ref(false)
  const isUnbindPending = ref(false)
  const unbindErrorMessage = ref('')
  const isLogoutPending = ref(false)
  const { items: gameOrders, status: gameOrdersStatus, error: gameOrdersError, actionError: gameOrdersActionError, busy: gameOrdersBusy, loaded: gameOrdersLoaded, load: loadGameOrders, cancel: cancelGameOrder, retry: retryGameOrder, clear: clearGameOrders } =
    useGameOrders({ onUnauthorized: () => identityGate.handleUnauthorized() })
  const { orders: awardOrders, loaded: awardOrdersLoaded, loading: awardOrdersLoading, error: awardOrdersError, busy: awardOrdersBusy, load: loadAwardOrders, reset: resetAwardOrders, cancel: cancelAwardOrder, retry: retryAwardOrder } =
    useAwardOrders({ onUnauthorized: () => identityGate.handleUnauthorized() })
  const isAuthenticated = computed(() => authStore.isAuthenticated)
  const isSessionValidating = computed(() => authStore.sessionStatus === 'validating')
  const sessionKey = computed(() => authStore.sessionKey)
  const accountEmail = computed(() => authStore.session?.email?.trim() || '')
  const steamBindingStatus = computed(() => steamBindingStore.status)
  const boundSteamAccount = computed(() => steamBindingStore.account)
  const targetProfile = useBoundSteamProfile()
  const steamBindingError = computed(() => steamBindingStore.error)
  const steamProfileUrl = computed(() => {
    const steamId = boundSteamAccount.value?.steam_id
    return steamId ? `https://steamcommunity.com/profiles/${encodeURIComponent(steamId)}` : ''
  })
  const targetBarMode = computed<AwardAccessState>(() =>
    steamBindingStatus.value === 'bound' ? 'ready' : steamBindingStatus.value === 'unbound' ? 'unbound' : steamBindingStatus.value === 'error' ? 'error' : 'loading',
  )
  const isTargetBarLoading = computed(() => steamBindingStatus.value === 'idle' || steamBindingStatus.value === 'loading')
  const areOrdersLocked = computed(() => authStore.sessionStatus === 'anonymous')
  const awardOrdersStatusLine = computed(() => {
    if (isSessionValidating.value) return '正在读取…'
    if (!authStore.isAuthenticated) return '登录后查看订单'
    if (awardOrdersError.value) return awardOrdersError.value
    if (awardOrdersLoading.value) return '正在读取…'
    if (!awardOrdersLoaded.value) return ''
    return awardOrders.value.length === 0 ? '暂无订单' : `共 ${awardOrders.value.length} 笔`
  })
  function resetAccountState(): void {
    resetAwardOrders()
    clearGameOrders()
    isUnbindDialogOpen.value = false
    isUnbindPending.value = false
    unbindErrorMessage.value = ''
  }
  function loadOrdersForTab(tab: OrderTab): void {
    if (!sessionKey.value) return
    if (tab === 'game') {
      if (gameOrdersStatus.value === 'idle') void loadGameOrders()
      return
    }
    void loadAwardOrders()
  }
  // 仅在会话通过 /auth/me 校验后加载账号级数据；tokened 账号切换或登出时先清空旧账号状态。
  watch(sessionKey, (key, previousKey) => {
    if (key === previousKey) return
    resetAccountState()
    if (!key) return
    if (steamBindingStore.status === 'idle') void steamBindingStore.load()
    loadOrdersForTab(activeOrderTab.value)
  }, { immediate: true })
  watch(activeOrderTab, (tab) => {
    if (!sessionKey.value) return
    if (tab === 'game') {
      if (gameOrdersStatus.value === 'idle') void loadGameOrders()
      return
    }
    void loadAwardOrders()
  })
  watch(() => route.query.orders, (queryTab) => {
    const nextTab: OrderTab = queryTab === 'game' ? 'game' : 'award'
    if (activeOrderTab.value !== nextTab) activeOrderTab.value = nextTab
  })
  function showNotification(message: string, variant: 'success' | 'error' = 'success'): void { toast.show(message, variant, 2600) }
  function reportFailure(result: { ok: true } | { ok: false; kind: string; message: string }): boolean {
    if (result.ok) return false
    if (result.kind === 'unauthorized') identityGate.handleUnauthorized()
    else if (result.message) showNotification(result.message, 'error')
    return true
  }
  function handleBack(): void {
    const historyState = window.history.state as { back?: string | null } | null
    if (historyState?.back) router.back()
    else void router.push('/')
  }
  function selectOrderTab(nextTab: OrderTab): void {
    if (activeOrderTab.value === nextTab) return
    activeOrderTab.value = nextTab
    const nextQuery = { ...route.query }
    if (nextTab === 'game') nextQuery.orders = 'game'
    else delete nextQuery.orders
    void router.replace({ query: nextQuery })
  }
  async function handleCancelGameOrder(order: GameOrder): Promise<void> { if (!reportFailure(await cancelGameOrder(order))) showNotification('订单已取消。') }
  async function handleRetryGameOrder(order: GameOrder): Promise<void> {
    const result = await retryGameOrder(order)
    if (reportFailure(result) || !result.ok) return
    if (result.order.status === 'gifted') showNotification(`服务账号已赠送「${result.order.game_name}」。`)
  }
  async function handleCancelAwardOrder(order: AwardOrder): Promise<void> { if (!reportFailure(await cancelAwardOrder(order))) showNotification('奖励订单已取消。') }
  async function handleRetryAwardOrder(order: AwardOrder): Promise<void> {
    const result = await retryAwardOrder(order)
    if (reportFailure(result) || !result.ok) return
    const orderStatus = result.order.status
    if (orderStatus === 'delivered') showNotification('社区奖励已全部赠送。')
    else if (orderStatus === 'paid' || orderStatus === 'delivering') showNotification('已提交后台交付，状态将自动更新。')
    else showNotification('已重试交付，仍有未成功的奖励，可稍后再次重试。')
  }
  async function handleBindSteam(): Promise<void> {
    const wasBound = steamBindingStore.status === 'bound'
    const account = await identityGate.promptBind({ context: 'account' })
    if (account && !wasBound) showNotification('Steam 账号绑定成功。')
    if (account || authStore.isAuthenticated) void nextTick().then(() => targetBarRef.value?.focusBind())
  }
  function openUnbindDialog(): void {
    unbindErrorMessage.value = ''
    isUnbindDialogOpen.value = true
  }
  function closeUnbindDialog(): void { if (!isUnbindPending.value) isUnbindDialogOpen.value = false }
  async function confirmUnbindSteam(): Promise<void> {
    if (isUnbindPending.value) return
    isUnbindPending.value = true
    unbindErrorMessage.value = ''
    try {
      await steamBindingStore.unbind()
      isUnbindDialogOpen.value = false
      showNotification('已解绑 Steam 账号。')
      // 解绑会取消未支付的奖励订单与游戏订单，静默刷新两份列表同步最新状态。
      if (awardOrdersLoaded.value || activeOrderTab.value === 'award') void loadAwardOrders(true)
      if (gameOrdersLoaded.value || activeOrderTab.value === 'game') void loadGameOrders(true)
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        isUnbindDialogOpen.value = false
        identityGate.handleUnauthorized()
        return
      }
      unbindErrorMessage.value = caught instanceof ApiError ? caught.message : '解绑失败，请稍后重试。'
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
      isUnbindDialogOpen.value = false
    } finally {
      isLogoutPending.value = false
    }
  }
  function handleOrdersUnlock(): void { if (!authStore.validatedSession) loginCardRef.value?.focus() }
  function handleRefreshAwardOrders(): void { if (sessionKey.value) void loadAwardOrders() }
  function handleRefreshGameOrders(): void { if (sessionKey.value && activeOrderTab.value === 'game') void loadGameOrders() }
  return {
    isAuthenticated, accountEmail, activeOrderTab, isUnbindDialogOpen, isUnbindPending, unbindErrorMessage,
    isLogoutPending, steamBindingStatus, targetProfile, steamBindingError, steamProfileUrl, targetBarMode,
    isTargetBarLoading, gameOrders, gameOrdersStatus, gameOrdersError, gameOrdersActionError, gameOrdersBusy,
    gameOrdersLoaded, awardOrders, awardOrdersLoaded, awardOrdersLoading, awardOrdersBusy, areOrdersLocked,
    awardOrdersStatusLine, selectOrderTab, handleBack, handleOrdersUnlock, handleRefreshAwardOrders,
    handleRefreshGameOrders, handleCancelGameOrder, handleRetryGameOrder, handleCancelAwardOrder,
    handleRetryAwardOrder, handleBindSteam, handleRetrySteamBinding: () => void steamBindingStore.load(true),
    openUnbindDialog, closeUnbindDialog, confirmUnbindSteam, handleLogout,
  }
}