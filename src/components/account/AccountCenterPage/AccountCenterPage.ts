import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { ApiError } from '@/api/http'
import {
  fetchPaymentConfig,
  syncAlipayOrder,
  type PaymentConfig,
  type PaymentOrderType,
} from '@/api/payments'
import type LoginCard from '@/components/auth/LoginCard/LoginCard.vue'
import type AwardsTargetBar from '@/components/awards/AwardsTargetBar/AwardsTargetBar.vue'
import { useAwardOrders } from '@/composables/useAwardOrders'
import type { AwardOrderActionResult } from '@/composables/useAwardOrders'
import { useGameOrders } from '@/composables/useGameOrders'
import { useIdentityGate } from '@/composables/useIdentityGate'
import { useToast } from '@/framework'
import {
  broadcastAlipayReturn,
  useAlipayPaymentStore,
} from '@/stores/alipayPayment'
import { useAuthStore } from '@/stores/auth'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { AwardAccessState, AwardOrder } from '@/types/awards'
import type { GameOrder } from '@/types/orders'

export type OrderTab = 'game' | 'award'

type AwardOrderFailure = Extract<AwardOrderActionResult, { ok: false }>

export function useAccountCenterPageLogic() {
  const authStore = useAuthStore()
  const alipayPaymentStore = useAlipayPaymentStore()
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
    cancel: cancelAwardOrder,
    retry: retryAwardOrder,
  } = useAwardOrders({
    onUnauthorized: () => identityGate.handleUnauthorized(),
  })

  const targetBarRef = useTemplateRef<InstanceType<typeof AwardsTargetBar>>('targetBarRef')
  const loginCardRef = useTemplateRef<InstanceType<typeof LoginCard>>('loginCardRef')

  const isUnbindDialogOpen = ref(false)
  const isUnbindPending = ref(false)
  const unbindErrorMessage = ref('')
  const isLogoutPending = ref(false)
  const paymentConfig = ref<PaymentConfig | null>(null)

  const PAYMENT_RETURN_ERRORS: Record<string, string> = {
    invalid_signature: '支付宝回跳验签失败，请联系管理员或在订单中刷新核对。',
    app_id_mismatch: '支付宝应用标识不匹配，无法确认付款。',
    seller_id_mismatch: '支付宝收款商户标识不匹配，已拦截入账。',
    order_not_found: '未找到对应的支付订单。',
    amount_mismatch: '支付宝实付金额与订单金额不一致，已拦截入账。',
    order_expired: '订单已超过支付时限，请核对支付宝扣款记录。',
    order_expired_refunded: '订单已超过支付时限，支付宝款项已自动原路退回。',
    order_refunding: '该订单正在自动原路退款处理中，请稍后刷新查看结果。',
    order_refunded: '该订单已完成原路退款。',
    rate_limited: '支付回跳请求过于频繁，请稍后刷新订单列表查看状态。',
    not_configured: '服务端尚未配置支付宝参数。',
  }

  async function ensurePaymentConfig(force = false): Promise<PaymentConfig | null> {
    try {
      const cfg = await fetchPaymentConfig(force)
      paymentConfig.value = cfg
      return cfg
    } catch {
      return paymentConfig.value
    }
  }

  async function handleAlipayReturnQuery(): Promise<void> {
    const paymentState = typeof route.query.payment === 'string' ? route.query.payment : ''
    if (!paymentState) return

    const orderTab: OrderTab = route.query.orders === 'game' ? 'game' : 'award'
    const rawOrderId = typeof route.query.order_id === 'string' ? Number(route.query.order_id) : NaN
    const orderId = Number.isInteger(rawOrderId) && rawOrderId > 0 ? rawOrderId : null
    const reason = typeof route.query.reason === 'string' ? route.query.reason : ''

    activeOrderTab.value = orderTab

    // 清理回跳 query，避免用户手动刷新页面时重复触发提示。
    const cleanedQuery = { ...route.query }
    delete cleanedQuery.payment
    delete cleanedQuery.order_id
    delete cleanedQuery.reason
    if (orderTab === 'game') cleanedQuery.orders = 'game'
    else delete cleanedQuery.orders
    void router.replace({ query: cleanedQuery })

    const reloadCurrent = () =>
      orderTab === 'game' ? loadGameOrders() : loadAwardOrders()

    if (paymentState === 'success') {
      // 不盲信 URL 中的 payment=success（防止手工构造链接误导或跨账号伪造），
      // 必须经服务端 syncAlipayOrder 核验订单归属与真实付款状态后再提示并广播。
      const token = authStore.session?.accessToken
      if (token && orderId) {
        try {
          const synced = await syncAlipayOrder(token, orderTab, orderId)
          if (synced.paid) {
            broadcastAlipayReturn({ orderType: orderTab, orderId, payment: 'success' })
            showNotification(
              synced.message || `支付宝支付成功，订单 #${orderId} 已进入交付流程。`,
            )
          } else {
            showNotification(
              synced.message || `订单 #${orderId} 尚未核实付款，请刷新查看最新状态。`,
              'error',
            )
          }
        } catch (caught) {
          if (caught instanceof ApiError && caught.status === 401) {
            identityGate.handleUnauthorized()
            return
          }
          showNotification('未能核实该订单的支付状态，请刷新订单列表核对。', 'error')
        }
        void reloadCurrent()
        return
      }
      if (authStore.isAuthenticated) {
        showNotification('请查看下方订单列表以确认最新支付状态。')
        void reloadCurrent()
      }
      return
    }

    if (paymentState === 'pending') {
      const token = authStore.session?.accessToken
      if (token && orderId) {
        try {
          const synced = await syncAlipayOrder(token, orderTab, orderId)
          if (synced.paid) {
            broadcastAlipayReturn({ orderType: orderTab, orderId, payment: 'success' })
            showNotification(`支付宝支付已确认，订单 #${orderId} 正在处理交付。`)
            void reloadCurrent()
            return
          }
          showNotification(synced.message || '支付宝尚未确认该笔付款，请稍后刷新核对。', 'error')
        } catch {
          showNotification('支付宝付款确认中，请稍后点击刷新查看订单状态。', 'error')
        }
      } else {
        showNotification('支付宝付款尚未确认，请稍后点击刷新查看订单状态。', 'error')
      }
      if (authStore.isAuthenticated) void reloadCurrent()
      return
    }

    broadcastAlipayReturn({ orderType: orderTab, orderId, payment: 'error', reason })
    const message = PAYMENT_RETURN_ERRORS[reason] || '支付宝回跳校验失败，请刷新订单核对状态。'
    showNotification(message, 'error')
    if (authStore.isAuthenticated) void reloadCurrent()
  }

  async function syncPendingAlipayOrders(orderType: PaymentOrderType): Promise<boolean> {
    const token = authStore.session?.accessToken
    if (!token) return false
    const cfg = await ensurePaymentConfig()
    if (!cfg?.alipay_enabled) return false

    const pendingIds = (orderType === 'game' ? gameOrders.value : awardOrders.value)
      .filter((item) => item.status === 'pending_payment')
      .slice(0, 3)
      .map((item) => item.id)

    if (pendingIds.length === 0) return false

    let anyConfirmed = false
    for (const id of pendingIds) {
      try {
        const res = await syncAlipayOrder(token, orderType, id)
        if (res.paid) anyConfirmed = true
      } catch (caught) {
        if (caught instanceof ApiError && caught.status === 401) {
          identityGate.handleUnauthorized()
          return false
        }
      }
    }
    return anyConfirmed
  }

  async function startAlipayPayment(
    orderType: PaymentOrderType,
    orderId: number,
  ): Promise<boolean> {
    const result = await alipayPaymentStore.startCheckout({
      orderType,
      orderId,
      onPaid: (syncResult) => {
        showNotification(
          syncResult.message || `订单 #${orderId} 支付宝支付成功，正在处理交付。`,
        )
        if (orderType === 'game') void loadGameOrders()
        else void loadAwardOrders()
      },
      onTerminal: () => {
        if (orderType === 'game') void loadGameOrders()
        else void loadAwardOrders()
      },
      onUnauthorized: () => identityGate.handleUnauthorized(),
    })
    return result.opened
  }

  const isAuthenticated = computed(() => authStore.isAuthenticated)

  const steamBindingStatus = computed(() => steamBindingStore.status)
  const boundSteamAccount = computed(() => steamBindingStore.account)
  const steamBindingError = computed(() => steamBindingStore.error)

  const steamProfileUrl = computed(() => {
    const steamId = boundSteamAccount.value?.steam_id
    return steamId ? `https://steamcommunity.com/profiles/${encodeURIComponent(steamId)}` : ''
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
      isUnbindDialogOpen.value = false
      isUnbindPending.value = false
      unbindErrorMessage.value = ''
    },
    { immediate: true },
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
    void ensurePaymentConfig()
    void handleAlipayReturnQuery()
    if (authStore.isAuthenticated && steamBindingStore.status === 'idle') {
      void steamBindingStore.load()
    }
  })

  watch(
    () => route.query.payment,
    (paymentState) => {
      if (typeof paymentState === 'string' && paymentState) {
        void handleAlipayReturnQuery()
      }
    },
  )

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
      loginCardRef.value?.focus()
    }
  }

  async function handleRefreshAwardOrders(): Promise<void> {
    if (!authStore.isAuthenticated) return
    const confirmed = await syncPendingAlipayOrders('award')
    if (confirmed) {
      showNotification('已同步支付宝付款结果，订单正在交付。')
    }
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

  async function handleRefreshGameOrders(): Promise<void> {
    if (activeOrderTab.value !== 'game') return
    const confirmed = await syncPendingAlipayOrders('game')
    if (confirmed) {
      showNotification('已同步支付宝付款结果，订单正在交付。')
    }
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
    if (await startAlipayPayment('game', order.id)) return
    showNotification('支付宝支付暂不可用，请检查服务端支付宝沙箱配置。', 'error')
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
    if (await startAlipayPayment('award', order.id)) return
    showNotification('支付宝支付暂不可用，请检查服务端支付宝沙箱配置。', 'error')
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

  async function handleBindSteam(): Promise<void> {
    const wasBound = steamBindingStore.status === 'bound'
    const account = await identityGate.promptBind({ context: 'account' })
    if (account) {
      if (!wasBound) showNotification('Steam 账号绑定成功。')
      void nextTick(() => targetBarRef.value?.focusBind())
    } else if (authStore.isAuthenticated) {
      void nextTick(() => targetBarRef.value?.focusBind())
    }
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
      isUnbindDialogOpen.value = false
    } finally {
      isLogoutPending.value = false
    }
  }

  return {
    isAuthenticated,
    activeOrderTab,
    isUnbindDialogOpen,
    isUnbindPending,
    unbindErrorMessage,
    isLogoutPending,
    steamBindingStatus,
    boundSteamAccount,
    steamBindingError,
    steamProfileUrl,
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
    handleBindSteam,
    handleRetrySteamBinding,
    openUnbindDialog,
    closeUnbindDialog,
    confirmUnbindSteam,
    handleLogout,
  }
}
