import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'

import { useGameOrders } from '@/composables/useGameOrders'
import { useGameShop } from '@/composables/useGameShop'
import { useGiftEligibility } from '@/composables/useGiftEligibility'
import { useIdentityGate } from '@/composables/useIdentityGate'
import { useAuthStore } from '@/stores/auth'
import { useFeaturesStore } from '@/stores/features'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { GameSummary } from '@/types/games'
import type { SteamAccount } from '@/types/steam'

export type PageNoticeType = 'success' | 'error' | 'info'

export interface PageNotice {
  type: PageNoticeType
  text: string
}

export interface GamePurchaseDialogHandle {
  reloadDetail: () => Promise<void>
}

export function useGameGiftingPageLogic() {
  const authStore = useAuthStore()
  const bindingStore = useSteamBindingStore()
  const featuresStore = useFeaturesStore()
  const identityGate = useIdentityGate()

  const activeNotice = ref<PageNotice | null>(null)
  let noticeTimer: ReturnType<typeof setTimeout> | null = null

  const selectedGame = ref<GameSummary | null>(null)
  const isPurchaseDialogOpen = ref(false)
  const isPurchaseSubmitting = ref(false)
  const purchaseErrorMessage = ref('')
  const purchaseDialogRef = useTemplateRef<GamePurchaseDialogHandle>('purchaseDialogRef')

  const isFriendDialogOpen = ref(false)

  const isBootstrapped = ref(false)
  let signedInLoadTask: Promise<void> | null = null
  let hasRetriedRequiresBinding = false

  /** 401 统一交给全局 gate：清会话、关弹层并打开登录；页面不自己开登录遮罩。 */
  function handleUnauthorized(): void {
    isFriendDialogOpen.value = false
    isPurchaseDialogOpen.value = false
    isPurchaseSubmitting.value = false
    identityGate.handleUnauthorized()
  }

  const { create: createGameOrder } = useGameOrders({
    onUnauthorized: handleUnauthorized,
  })

  const {
    mode: shopMode,
    query: shopQuery,
    page: shopPage,
    items: shopItems,
    status: shopStatus,
    error: shopError,
    totalPages: shopTotalPages,
    showPager: shopShowPager,
    statusLine: shopStatusLine,
    loadFeatured,
    loadCatalog,
    search: searchShop,
    goToPage,
    retry: retryShop,
    reloadCurrent: reloadShop,
    reset: resetShop,
  } = useGameShop({
    onUnauthorized: handleUnauthorized,
    onForbidden: () => {
      void featuresStore.load(true)
    },
    providerId: () => eligibilityProviderId.value,
  })

  const {
    data: eligibilityData,
    status: eligibilityStatus,
    error: eligibilityError,
    requiresBinding,
    providers: eligibilityProviders,
    providersStatus: eligibilityProvidersStatus,
    providersError: eligibilityProvidersError,
    providerId: eligibilityProviderId,
    selectedProvider: eligibilitySelectedProvider,
    selectProvider: selectEligibilityProvider,
    view: eligibilityView,
    load: loadEligibility,
    clear: clearEligibility,
  } = useGiftEligibility({ onUnauthorized: handleUnauthorized })

  const accessToken = computed(() => authStore.session?.accessToken ?? '')
  const isAuthenticated = computed(() => authStore.isAuthenticated)
  const isSteamBound = computed(() => bindingStore.status === 'bound')
  const isBindingLoading = computed(
    () => bindingStore.status === 'idle' || bindingStore.status === 'loading',
  )
  const isBindingFailed = computed(() => bindingStore.status === 'error')
  const bindingErrorMessage = computed(() =>
    isBindingFailed.value ? bindingStore.error : '',
  )
  const boundSteamAccount = computed(() => bindingStore.account)
  const bindingStatus = computed(() => bindingStore.status)
  const boundSteamId = computed(() => bindingStore.account?.steam_id ?? '')
  const selectedProviderName = computed(
    () =>
      eligibilitySelectedProvider.value?.nickname ||
      eligibilityData.value?.service_personaname ||
      '',
  )

  const isShopFeatureEnabled = computed(() => featuresStore.enabled('game_shop'))
  const shopAvailabilityState = computed<'pending' | 'open' | 'closed'>(() => {
    if (featuresStore.status === 'ready') return isShopFeatureEnabled.value ? 'open' : 'closed'
    if (featuresStore.status === 'error') return 'closed'
    return isShopFeatureEnabled.value ? 'open' : 'pending'
  })
  const shouldShowShopPanel = computed(() => shopAvailabilityState.value === 'open')
  const shouldShowShopPending = computed(() => shopAvailabilityState.value === 'pending')
  const shouldShowShopClosed = computed(() => shopAvailabilityState.value === 'closed')
  const isEligibilityRefreshing = computed(() => eligibilityStatus.value === 'loading')

  function showNotice(type: PageNoticeType, text: string): void {
    if (noticeTimer) clearTimeout(noticeTimer)
    activeNotice.value = { type, text }
    noticeTimer = setTimeout(() => {
      activeNotice.value = null
      noticeTimer = null
    }, 4200)
  }

  function clearNotice(): void {
    if (noticeTimer) clearTimeout(noticeTimer)
    noticeTimer = null
    activeNotice.value = null
  }

  function loadSignedInState(): Promise<void> {
    if (!isAuthenticated.value) return Promise.resolve()
    if (signedInLoadTask) return signedInLoadTask

    signedInLoadTask = (async () => {
      if (featuresStore.status === 'idle' || featuresStore.status === 'error') {
        void featuresStore.load()
      }

      // 绑定只作为资格检查的前提；不阻塞游戏目录浏览。
      if (bindingStore.status === 'idle') void bindingStore.load()
      if (bindingStore.status === 'bound') {
        void loadEligibility(false)
      }

      // 开关已就绪时立即拉推荐；仍在加载时由 shopAvailabilityState watcher 接手。
      if (shopAvailabilityState.value === 'open' && shopStatus.value === 'idle') {
        void loadFeatured()
      }
    })().finally(() => {
      signedInLoadTask = null
    })

    return signedInLoadTask
  }

  function resetSignedInState(): void {
    resetShop()
    clearEligibility()
    selectedGame.value = null
    isPurchaseDialogOpen.value = false
    isPurchaseSubmitting.value = false
    purchaseErrorMessage.value = ''
    isFriendDialogOpen.value = false
    clearNotice()
  }

  onMounted(() => {
    isBootstrapped.value = true
    if (isAuthenticated.value) void loadSignedInState()
    // 会话已同步水合；GET /auth/me 只做后台校验，401 时由 watcher 清空页面。
    void authStore.restore()
  })

  onBeforeUnmount(() => {
    if (noticeTimer) {
      clearTimeout(noticeTimer)
      noticeTimer = null
    }
  })

  // 登录成功：加载目录与记录；不自动打开登录或绑定遮罩。
  watch(isAuthenticated, (authenticated, previouslyAuthenticated) => {
    if (!isBootstrapped.value) return
    if (!authenticated) {
      resetSignedInState()
      return
    }
    if (!previouslyAuthenticated) void loadSignedInState()
  })

  // 绑定成功后重新读资格；解绑后清资格。
  watch(
    () => bindingStore.status,
    (status, previousStatus) => {
      if (!isAuthenticated.value) return
      if (status === 'bound') {
        void loadEligibility(false)
        return
      }
      if (status === 'unbound' && previousStatus !== 'unbound') {
        clearEligibility()
      }
    },
  )

  // 资格接口返回「请先绑定」时，转为绑定引导；每次回退只重试一次。
  watch(requiresBinding, (needsBind) => {
    if (!needsBind) {
      hasRetriedRequiresBinding = false
      return
    }
    if (hasRetriedRequiresBinding) return
    hasRetriedRequiresBinding = true
    void bindingStore.load(true)
  })

  watch(shopAvailabilityState, (state) => {
    if (state !== 'open' || !isAuthenticated.value) return
    if (shopStatus.value === 'idle') void loadFeatured()
    // 开关重新打开时静默刷新当前列表，避免沿用关闭前的可购状态。
    else if (shopStatus.value === 'ready') void reloadShop()
  })

  // 切换服务账号后静默刷新列表，可购状态跟着余额变化。
  watch(eligibilityProviderId, () => {
    if (!isAuthenticated.value || shopStatus.value !== 'ready') return
    void reloadShop()
  })

  // 列表刷新后同步选中项的最新价格与可购状态；翻页后保留原选中。
  watch(shopItems, (items) => {
    if (!selectedGame.value) return
    const matchedGame = items.find((game) => game.app_id === selectedGame.value?.app_id)
    if (matchedGame) selectedGame.value = matchedGame
  })

  async function handleLogin(): Promise<void> {
    await identityGate.openLogin()
  }

  function handleClosePurchaseDialog(): void {
    if (isPurchaseSubmitting.value) return
    isPurchaseDialogOpen.value = false
    purchaseErrorMessage.value = ''
  }

  function handleSelectGame(game: GameSummary): void {
    selectedGame.value = game
  }

  async function handleStartPurchase(): Promise<void> {
    const game = selectedGame.value
    if (!game || game.purchasable === false) return

    const wasBound = isSteamBound.value
    const account = await identityGate.promptBind({ context: 'checkout' })
    if (!account) return // 取消：保留列表、筛选与滚动位置
    if (!isAuthenticated.value) return

    // 绑定成功后必须重新 loadEligibility()，不能沿用绑定前的空状态。
    if (!wasBound || eligibilityStatus.value !== 'ready' || requiresBinding.value) {
      await loadEligibility(false)
    }
    if (!isAuthenticated.value || requiresBinding.value) return

    if (
      eligibilityStatus.value === 'ready' &&
      eligibilityData.value !== null &&
      !eligibilityData.value.eligible
    ) {
      // 具体原因由结算面板承担，不打开确认弹层，避免重复文案。
      return
    }

    purchaseErrorMessage.value = ''
    isPurchaseDialogOpen.value = true
  }

  async function handlePurchaseSubmit(message: string): Promise<void> {
    const game = selectedGame.value
    if (!game || isPurchaseSubmitting.value) return

    isPurchaseSubmitting.value = true
    purchaseErrorMessage.value = ''

    const result = await createGameOrder(game.app_id, message, eligibilityProviderId.value)
    isPurchaseSubmitting.value = false

    if (result.ok) {
      isPurchaseDialogOpen.value = false
      showNotice(
        'success',
        `已下单「${result.order.game_name || game.name}」，请在 15 分钟内完成支付。`,
      )
      void reloadShop()
      return
    }

    if (result.kind === 'unauthorized') {
      isPurchaseDialogOpen.value = false
      handleUnauthorized()
      return
    }

    if (result.kind === 'forbidden') {
      isPurchaseDialogOpen.value = false
      showNotice('info', '游戏出售服务暂未开放。')
      void featuresStore.load(true)
      return
    }

    purchaseErrorMessage.value = result.message
    if (result.kind === 'conflict') {
      void loadEligibility(true)
      void reloadShop()
      void purchaseDialogRef.value?.reloadDetail()
    }
  }

  function handlePurchaseForbidden(): void {
    isPurchaseDialogOpen.value = false
    purchaseErrorMessage.value = ''
    showNotice('info', '游戏出售服务暂未开放。')
    void featuresStore.load(true)
  }

  function handleShopModeChange(mode: 'featured' | 'catalog'): void {
    if (mode === 'featured') void loadFeatured()
    else void loadCatalog(1)
  }

  function handleShopPageChange(targetPage: number): void {
    void goToPage(targetPage)
  }

  function handleShopSearch(query: string): void {
    void searchShop(query)
  }

  function handleRefreshEligibility(): void {
    if (isSteamBound.value) void loadEligibility(true)
  }

  /** 切换服务账号：重新检查该账号的赠送资格。 */
  function handleSelectProvider(steamId: string): void {
    selectEligibilityProvider(steamId)
  }

  function handleRetryBinding(): void {
    void bindingStore.load(true)
  }

  function handleRecheckFeatures(): void {
    void featuresStore.load(true)
  }

  async function handleBindSteam(): Promise<void> {
    // 绑定成功后由绑定状态 watcher 重新加载资格；不自动提交。
    await identityGate.promptBind({ context: 'checkout' })
  }

  async function handleOpenFriendDialog(): Promise<void> {
    if (!isAuthenticated.value) return
    isFriendDialogOpen.value = true
    if (isSteamBound.value && eligibilityStatus.value === 'idle') {
      void loadEligibility(false)
    }
  }

  function handleCloseFriendDialog(): void {
    isFriendDialogOpen.value = false
  }

  function handleFriendDialogBound(account: SteamAccount): void {
    // 绑定成功后不关闭弹窗，继续显示服务账号。
    bindingStore.setBound(account)
    if (eligibilityStatus.value !== 'ready') void loadEligibility(false)
  }

  function handleFriendDialogConflict(): void {
    void bindingStore.load(true)
  }

  function handleFriendDialogRecheck(): void {
    if (isSteamBound.value) {
      void loadEligibility(true)
      return
    }
    void bindingStore.load(true)
  }

  return {
    activeNotice,
    selectedGame,
    isPurchaseDialogOpen,
    isPurchaseSubmitting,
    purchaseErrorMessage,
    isFriendDialogOpen,
    shopMode,
    shopQuery,
    shopPage,
    shopItems,
    shopStatus,
    shopError,
    shopTotalPages,
    shopShowPager,
    shopStatusLine,
    retryShop,
    eligibilityData,
    eligibilityStatus,
    eligibilityError,
    eligibilityProviders,
    eligibilityProvidersStatus,
    eligibilityProvidersError,
    eligibilityProviderId,
    eligibilityView,
    isEligibilityRefreshing,
    accessToken,
    isAuthenticated,
    isSteamBound,
    isBindingLoading,
    bindingErrorMessage,
    boundSteamAccount,
    bindingStatus,
    boundSteamId,
    selectedProviderName,
    shouldShowShopPanel,
    shouldShowShopPending,
    shouldShowShopClosed,
    handleUnauthorized,
    handleLogin,
    handleClosePurchaseDialog,
    handleSelectGame,
    handleStartPurchase,
    handlePurchaseSubmit,
    handlePurchaseForbidden,
    handleShopModeChange,
    handleShopPageChange,
    handleShopSearch,
    handleRefreshEligibility,
    handleSelectProvider,
    handleRetryBinding,
    handleRecheckFeatures,
    handleBindSteam,
    handleOpenFriendDialog,
    handleCloseFriendDialog,
    handleFriendDialogBound,
    handleFriendDialogConflict,
    handleFriendDialogRecheck,
  }
}
