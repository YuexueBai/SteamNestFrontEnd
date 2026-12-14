import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { fetchGamePricing } from '@/api/games'
import { useGameFriends } from '@/composables/useGameFriends'
import { useGameOptionPicker } from '@/composables/useGameOptionPicker'
import { useGameOrders } from '@/composables/useGameOrders'
import { useGameShop } from '@/composables/useGameShop'
import { useGiftEligibility } from '@/composables/useGiftEligibility'
import { useIdentityGate } from '@/composables/useIdentityGate'
import type { AwardNotice, AwardNoticeType } from '@/composables/useCommunityAwards'
import type { AwardAccessState, AwardProviderView, ProviderDotState } from '@/types/awards'
import type { GameGiftQuote, GamePricing, GameSummary } from '@/types/games'
import type { GiftProvider } from '@/types/gifts'
import type { GameOrder } from '@/types/orders'
import type { ProviderFriendAction } from '@/components/awards/AwardProviderRow/AwardProviderRow'
import { useAuthStore } from '@/stores/auth'
import { useFeaturesStore } from '@/stores/features'
import { useSteamBindingStore } from '@/stores/steamBinding'
import { formatCents } from '@/utils/awards'
import { blockingGameOrderMessage, findBlockingGameOrder, formatGameDiscountRate, gamePayablePriceText, isStoreLinkInput, optionRequiresLiveQuote } from '@/utils/games'

const GIFT_PROVIDER_REASON_LABELS: Record<string, (provider: GiftProvider) => string> = {
  eligible: (p) => p.friendship_days !== null ? `好友 ${p.friendship_days} 天 · 可赠送` : '可赠送',
  check_disabled: (p) => p.eligible ? '已关闭好友时长检查 · 可赠送' : '已关闭好友时长检查',
  not_friend: () => '尚未添加你为好友',
  friendship_too_recent: (p) => `好友 ${p.friendship_days ?? 0} 天 · 需满 ${p.required_friend_days} 天`,
  friend_since_unknown: (p) => p.eligible ? '好友时长未知 · 可赠送' : '好友时长未知',
  target_is_provider: () => '收礼账号与服务账号相同',
  unchecked: () => '登录后查看好友状态',
  unavailable: () => '暂时不可用',
}
function giftProviderStatusLabel(provider: GiftProvider): string { return (GIFT_PROVIDER_REASON_LABELS[provider.reason] ?? ((p) => p.eligible ? '可赠送' : '暂不可赠送'))(provider) }
/** 游戏赠送工作台：商店、资格、好友请求、试算与购买弹层；仅在游戏页签下按需加载。 */
export function useGameWorkspace(options: {
  isActive: () => boolean
  fallbackProviders: () => AwardProviderView[]
}) {
  const authStore = useAuthStore()
  const bindingStore = useSteamBindingStore()
  const featuresStore = useFeaturesStore()
  const identityGate = useIdentityGate()
  const accessToken = computed(() => authStore.session?.accessToken ?? '')
  const isAuthenticated = computed(() => authStore.isAuthenticated)
  const isSteamBound = computed(() => bindingStore.status === 'bound')
  const boundSteamId = computed(() => bindingStore.account?.steam_id ?? '')
  const bindingError = computed(() => (bindingStore.status === 'error' ? bindingStore.error : ''))
  const accessState = computed<AwardAccessState>(() =>
    !accessToken.value ? 'anonymous' : bindingStore.status === 'bound' ? 'ready' : bindingStore.status === 'unbound' ? 'unbound' : bindingStore.status === 'error' ? 'error' : 'loading',
  )
  const notice = ref<AwardNotice | null>(null)
  const gamePricing = ref<GamePricing | null>(null)
  const selectedGame = ref<GameSummary | null>(null)
  const isPurchaseDialogOpen = ref(false)
  const isPurchaseSubmitting = ref(false)
  const purchaseErrorMessage = ref('')
  const lastCreatedGameOrder = ref<GameOrder | null>(null)
  let noticeTimer: ReturnType<typeof setTimeout> | null = null
  let gamePricingTask: Promise<void> | null = null
  let gamesLoadTask: Promise<void> | null = null
  let hasRetriedRequiresBinding = false
  const MAX_PENDING_ORDERS_PER_TYPE = 3
  function showNotice(type: AwardNoticeType, text: string, durationMs = 4200): void {
    if (noticeTimer) clearTimeout(noticeTimer)
    notice.value = { type, text }
    noticeTimer = setTimeout(() => {
      notice.value = null
      noticeTimer = null
    }, durationMs)
  }
  function clearNotice(): void {
    if (noticeTimer) clearTimeout(noticeTimer)
    noticeTimer = null
    notice.value = null
  }
  function handleUnauthorized(): void {
    isPurchaseDialogOpen.value = false
    isPurchaseSubmitting.value = false
    lastCreatedGameOrder.value = null
    identityGate.handleUnauthorized()
  }
  const { items: gameOrders, create: createGameOrder, load: loadGameOrders, clear: clearGameOrders } =
    useGameOrders({ onUnauthorized: handleUnauthorized })
  const { mode: shopMode, query: shopQuery, items: shopItems, status: shopStatus, error: shopError, loadFeatured, search: searchShop, retry: retryShop, reloadCurrent: reloadShop } =
    useGameShop({ onUnauthorized: handleUnauthorized, onForbidden: () => void featuresStore.load(true), providerId: () => eligibilityProviderId.value })
  const { data: eligibilityData, status: eligibilityStatus, requiresBinding, providers: eligibilityProviders, providersStatus: eligibilityProvidersStatus, providerId: eligibilityProviderId, selectedProvider: eligibilitySelectedProvider, selectProvider: selectEligibilityProvider, view: eligibilityView, load: loadEligibility, loadProviders: loadGiftProviders, refreshProvider: refreshGiftProvider, clear: clearEligibility, clearFriendState: clearEligibilityFriendState } =
    useGiftEligibility({ onUnauthorized: handleUnauthorized, canCheckEligibility: () => isAuthenticated.value && isSteamBound.value })
  const giftProviderMap = computed(() => new Map(eligibilityProviders.value.map((item) => [item.steam_id, item])))
  const friends = useGameFriends({
    accessToken: () => accessToken.value, isActive: options.isActive, isAuthenticated: () => isAuthenticated.value,
    isSteamBound: () => isSteamBound.value, boundSteamId: () => boundSteamId.value,
    providerMap: () => giftProviderMap.value, selectedProviderId: () => eligibilityProviderId.value,
    showNotice, onUnauthorized: handleUnauthorized, refreshProvider: refreshGiftProvider, loadEligibility,
  })
  const { activeStorePage, activeCoverUrl, storePageStatus, storePageError, inspectingAppId, isInOptionsView, selectedOptionKey, selectedOption: selectedGameOption, quote: gameQuote, quoteStatus: gameQuoteStatus, quoteError: gameQuoteError, effectivePrice: effectiveGamePrice, optionBlockMessage: gameOptionBlockMessage, isOptionBlocked: isGameOptionBlocked, inspectGame, resolveUrl: resolveGameUrl, selectOption: selectGameOption, runQuote: runGameQuote, ensureFreshQuote: ensureFreshGameQuote, clearQuote: clearGameQuote, refreshForProvider: refreshOptionsForProvider, exitOptionsView } =
    useGameOptionPicker({
      providerId: () => eligibilityProviderId.value,
      canQuote: () => isAuthenticated.value && isSteamBound.value && eligibilityView.value.canPurchase,
      onUnauthorized: handleUnauthorized,
      onForbidden: () => {
        isPurchaseDialogOpen.value = false
        purchaseErrorMessage.value = ''
        lastCreatedGameOrder.value = null
        showNotice('info', '游戏出售服务暂未开放。')
        void featuresStore.load(true)
      },
    })
  const selectedGameProviderName = computed(() => eligibilitySelectedProvider.value?.nickname || eligibilityData.value?.service_personaname || '')
  const shopAvailabilityState = computed<'pending' | 'open' | 'closed'>(() =>
    featuresStore.status === 'ready' || featuresStore.status === 'error'
      ? (featuresStore.status === 'ready' && featuresStore.enabled('game_shop') ? 'open' : 'closed')
      : featuresStore.enabled('game_shop') ? 'open' : 'pending',
  )
  const shouldShowShopPending = computed(() => shopAvailabilityState.value === 'pending')
  const shouldShowShopClosed = computed(() => shopAvailabilityState.value === 'closed')
  const isGameSettleLoading = computed(
    () => eligibilityProvidersStatus.value === 'loading' && eligibilityProviders.value.length === 0 && options.fallbackProviders().length === 0,
  )
  function ensureGamePricingLoaded(): Promise<void> {
    if (gamePricing.value) return Promise.resolve()
    if (!gamePricingTask) {
      gamePricingTask = fetchGamePricing()
        .then((data) => { gamePricing.value = data })
        .catch(() => { /* 公开折扣读取失败时不阻塞页面；后续选中游戏仍可从价格快照回填系数。 */ })
        .finally(() => { gamePricingTask = null })
    }
    return gamePricingTask
  }
  function ensureLoaded(): Promise<void> {
    if (!options.isActive()) return Promise.resolve()
    void ensureGamePricingLoaded()
    if (!gamesLoadTask) {
      gamesLoadTask = (async () => {
        if (featuresStore.status === 'idle' || featuresStore.status === 'error') void featuresStore.load()
        const providersIdle = eligibilityProvidersStatus.value === 'idle'
        if (isAuthenticated.value && bindingStore.status === 'idle') void bindingStore.load()
        if (isAuthenticated.value && bindingStore.status === 'bound') {
          void loadEligibility(false)
          void friends.load()
          void loadGameOrders()
        } else if (providersIdle) void loadGiftProviders(false)
        if (shopAvailabilityState.value === 'open' && shopStatus.value === 'idle') void loadFeatured()
      })().finally(() => { gamesLoadTask = null })
    }
    return gamesLoadTask
  }
  function clearAuthenticatedState(): void {
    clearGameQuote()
    friends.clear()
    clearGameOrders()
    isPurchaseDialogOpen.value = false
    isPurchaseSubmitting.value = false
    purchaseErrorMessage.value = ''
    lastCreatedGameOrder.value = null
    clearNotice()
    if (options.isActive()) {
      clearEligibilityFriendState()
      void loadGiftProviders(true)
    } else clearEligibility()
  }
  watch(eligibilityProviders, (list) => {
    for (const item of list) if (item.friend_request) friends.syncBlockedFromRow(item.friend_request)
  })
  watch(isAuthenticated, (authenticated) => {
    if (authenticated) {
      if (options.isActive()) void ensureLoaded()
    } else clearAuthenticatedState()
  }, { immediate: true })
  watch(() => bindingStore.status, (status, previousStatus) => {
    if (!isAuthenticated.value) return
    if (status === 'bound' && options.isActive()) {
      void loadEligibility(false)
      void friends.load()
      void loadGameOrders()
    } else if (status === 'unbound' && previousStatus !== 'unbound') {
      clearEligibilityFriendState()
      friends.clear()
      clearGameOrders()
      if (options.isActive() && (previousStatus === 'bound' || eligibilityProvidersStatus.value === 'idle')) void loadGiftProviders(true)
    }
  })
  watch(requiresBinding, (needsBind) => {
    if (!needsBind) hasRetriedRequiresBinding = false
    else if (!hasRetriedRequiresBinding) {
      hasRetriedRequiresBinding = true
      void bindingStore.load(true)
    }
  })
  watch(shopAvailabilityState, (state) => {
    if (!options.isActive() || state !== 'open') return
    if (shopStatus.value === 'idle') void loadFeatured()
    else if (shopStatus.value === 'ready') void reloadShop()
  })
  watch(eligibilityProviderId, () => {
    if (!options.isActive()) return
    if (shopStatus.value === 'ready') void reloadShop()
    if (activeStorePage.value) void refreshOptionsForProvider()
  })
  watch(() => [isSteamBound.value, eligibilityView.value.canPurchase] as const, ([boundNow, canPurchaseNow]) => {
    if (!options.isActive() || !boundNow || !canPurchaseNow) return
    const opt = selectedGameOption.value
    if (opt && optionRequiresLiveQuote(opt) && gameQuoteStatus.value === 'idle') void runGameQuote(opt, false)
  })
  watch(shopItems, (items) => {
    const matched = selectedGame.value ? items.find((item) => item.app_id === selectedGame.value?.app_id) : null
    if (matched) selectedGame.value = matched
  })
  const gameSettle = computed(() => {
    const views: AwardProviderView[] = eligibilityProviders.value.length > 0
      ? eligibilityProviders.value.map((item) => ({
          steam_id: item.steam_id, nickname: item.nickname, avatar_url: item.avatar_url, points: null, available_points: null,
          selectable: item.reason !== 'unavailable', reason: item.reason === 'unavailable' ? 'points_unavailable' : 'ok',
          reserved_points: null, personalized: true, giftable_reactionids: null, gifted_reactionids: null,
        }))
      : options.fallbackProviders()
    const map = giftProviderMap.value
    const loadingProviders = eligibilityProvidersStatus.value === 'loading'
    const pendingProviders = loadingProviders || eligibilityStatus.value === 'loading'
    const authed = isAuthenticated.value && isSteamBound.value
    const subtitles: Record<string, string> = {}
    const tooltips: Record<string, string> = {}
    const disabled: Record<string, boolean> = {}
    const states: Record<string, ProviderDotState> = {}
    const friendActions: Record<string, ProviderFriendAction> = {}
    for (const item of views) {
      const id = item.steam_id
      const gp = map.get(id)
      const name = item.nickname || id
      const balance = gp?.available_formatted ?? gp?.balance_formatted
      const subtitle = gp ? gp.balance_status === 'ready' && balance ? `可用余额 ${balance}` : gp.reason === 'unavailable' ? '可用余额 不可用' : '可用余额 —'
        : loadingProviders ? '可用余额 读取中…' : '可用余额 —'
      subtitles[id] = subtitle
      if (!gp) tooltips[id] = `${name}：${subtitle}`
      else {
        const status = gp.reason === 'unchecked'
          ? isAuthenticated.value ? '绑定 Steam 后查看好友状态' : '登录后查看好友状态'
          : giftProviderStatusLabel(gp)
        const reserved = gp.reserved_cents && gp.reserved_cents > 0 ? `（已预扣 ${formatCents(gp.reserved_cents, gp.balance_currency ?? 'CNY')}）` : ''
        const base = `${name}：${subtitle}${reserved} · ${status}`
        tooltips[id] = gp.error ? `${base}（${gp.error}）` : base
      }
      disabled[id] = gp ? gp.reason === 'unavailable' || gp.reason === 'target_is_provider' : false
      states[id] = !authed ? 'unknown' : pendingProviders ? 'pending' : !gp ? 'unknown' : gp.eligible ? 'available' : 'unavailable'
      if (authed && gp && gp.reason !== 'unavailable') friendActions[id] = friends.actionFor(item, gp)
    }
    return { providers: views, providerId: eligibilityProviderId.value ?? views[0]?.steam_id ?? null, states, subtitles, tooltips, disabled, friendActions }
  })
  const hasGameSelection = computed(() => isInOptionsView.value && Boolean(selectedGameOption.value))
  const isGameQuoting = computed(() => gameQuoteStatus.value === 'loading')
  const requiresGameLiveQuote = computed(() => optionRequiresLiveQuote(selectedGameOption.value))
  const isGameBalanceBlocked = computed(() => hasGameSelection.value && isGameOptionBlocked.value)
  const gameBalanceBlockedMessage = computed(() => (hasGameSelection.value ? gameOptionBlockMessage.value : ''))
  const isGameEligibilityBlocked = computed(() => isSteamBound.value && !eligibilityView.value.canPurchase)
  const isGamePendingLimitReached = computed(() => isAuthenticated.value && gameOrders.value.filter((order) => order.status === 'pending_payment').length >= MAX_PENDING_ORDERS_PER_TYPE)
  const selectedBlockingGameOrder = computed(() =>
    isAuthenticated.value && isSteamBound.value && selectedGameOption.value ? findBlockingGameOrder(gameOrders.value, selectedGameOption.value, boundSteamId.value) : null,
  )
  const isGameAlreadyOrdered = computed(() => hasGameSelection.value && Boolean(selectedBlockingGameOrder.value))
  const isGameQuoteWaiting = computed(() => requiresGameLiveQuote.value && isSteamBound.value && eligibilityView.value.canPurchase &&
    (isGameQuoting.value || gameQuoteStatus.value === 'error'))
  const gameStatusHint = computed(() => {
    if (!hasGameSelection.value) return '进入游戏选择购买项后继续'
    if (isGameQuoting.value) return '正在按你的 Steam 库核算价格…'
    if (isGameBalanceBlocked.value) return gameBalanceBlockedMessage.value
    if (selectedBlockingGameOrder.value) return blockingGameOrderMessage(selectedBlockingGameOrder.value)
    if (isGamePendingLimitReached.value) return '已经预定到上限'
    if (gameQuoteStatus.value === 'error' && requiresGameLiveQuote.value) return gameQuoteError.value || '核算捆绑包价格失败，请重试'
    if (!isAuthenticated.value) return '登录后购买并赠送'
    if (accessState.value === 'loading') return '正在读取绑定状态'
    if (accessState.value === 'error') return bindingError.value || '读取绑定状态失败，请重试'
    if (!isSteamBound.value) return '绑定 Steam 后购买并赠送'
    if (eligibilityView.value.loading) return eligibilityView.value.text
    if (isGameEligibilityBlocked.value) return eligibilityView.value.text
    return ''
  })
  const isGameBuyDisabled = computed(() => {
    if (!hasGameSelection.value || isGameBalanceBlocked.value || isGameAlreadyOrdered.value || isGamePendingLimitReached.value || isPurchaseSubmitting.value) return true
    if (!isAuthenticated.value) return false
    return accessState.value === 'loading' || accessState.value === 'error' ? true
      : !isSteamBound.value ? false : eligibilityView.value.loading || isGameEligibilityBlocked.value || isGameQuoteWaiting.value
  })
  const isGameEligibilityRefreshing = computed(() => eligibilityStatus.value === 'loading' || eligibilityProvidersStatus.value === 'loading')
  const activeGameDisplayPrice = computed(() => (hasGameSelection.value ? effectiveGamePrice.value : null))
  const selectedGamePayableText = computed(() => options.isActive() && hasGameSelection.value && activeGameDisplayPrice.value ? gamePayablePriceText(activeGameDisplayPrice.value) : '')
  const effectiveGameDiscountRateBps = computed(() => gamePricing.value?.rate_bps ?? activeGameDisplayPrice.value?.discount_rate_bps ?? null)
  const gameDiscountRateLabel = computed(() => (options.isActive() ? formatGameDiscountRate(effectiveGameDiscountRateBps.value) : ''))
  const gameDiscountRateTooltip = computed(() => (options.isActive() && gameDiscountRateLabel.value ? `按服务账号 Steam 最终下单价的 ${gameDiscountRateLabel.value} 结算（0.01 向下取整）` : ''))
  function handleSelectGame(game: GameSummary): Promise<void> | void {
    if (inspectingAppId.value === game.app_id) return
    return inspectGame(game).then((page) => {
      if (page) selectedGame.value = game
    })
  }
  function handleExitOptions(): void {
    selectedGame.value = null
    exitOptionsView()
  }
  function handleRetryQuote(): void { void runGameQuote(selectedGameOption.value, true) }
  function handleShowFeaturedGames(): void {
    selectedGame.value = null
    exitOptionsView()
    void loadFeatured()
  }
  function handleShopSearch(query: string): void {
    selectedGame.value = null
    if (isStoreLinkInput(query)) return void resolveGameUrl(query)
    exitOptionsView()
    void searchShop(query)
  }
  function handleClosePurchaseDialog(): void {
    if (isPurchaseSubmitting.value) return
    isPurchaseDialogOpen.value = false
    purchaseErrorMessage.value = ''
    lastCreatedGameOrder.value = null
  }
  async function startGamePurchase(): Promise<void> {
    if (!hasGameSelection.value || isGameBalanceBlocked.value || isGameAlreadyOrdered.value || isGamePendingLimitReached.value) return
    const wasBound = isSteamBound.value
    const account = await identityGate.promptBind({ context: 'checkout' })
    if (!account || !isAuthenticated.value) return
    if (!wasBound || eligibilityStatus.value !== 'ready' || requiresBinding.value) await loadEligibility(false)
    if (!isAuthenticated.value || requiresBinding.value) return
    if (eligibilityStatus.value === 'ready' && eligibilityData.value !== null && !eligibilityData.value.eligible) return
    purchaseErrorMessage.value = ''
    lastCreatedGameOrder.value = null
    isPurchaseDialogOpen.value = true
    void ensureFreshGameQuote(false)
  }
  async function submitPurchase(dialogQuote: GameGiftQuote | null): Promise<void> {
    const option = selectedGameOption.value
    const game = selectedGame.value
    if ((!option && !game) || isPurchaseSubmitting.value) return
    isPurchaseSubmitting.value = true
    purchaseErrorMessage.value = ''
    const result = option
      ? await createGameOrder({
          appId: activeStorePage.value?.app_id ?? option.parent_app_id ?? option.target_app_id ?? game?.app_id ?? 0,
          itemType: option.item_type, packageId: option.package_id, bundleId: option.bundle_id,
          targetAppId: option.target_app_id, optionName: option.name,
          quoteId: dialogQuote?.quote_id ?? gameQuote.value?.quote_id ?? null,
          providerSteamId: eligibilityProviderId.value,
        })
      : await createGameOrder(game?.app_id ?? 0, eligibilityProviderId.value)
    isPurchaseSubmitting.value = false
    const fallbackTitle = option?.name || game?.name || '所选内容'
    if (result.ok) {
      lastCreatedGameOrder.value = result.order
      void reloadShop()
      if (activeStorePage.value) void refreshOptionsForProvider()
      const name = result.order.option_name || result.order.game_name || fallbackTitle
      showNotice('success', `已提交游戏订购 #${result.order.id}「${name}」，请线下付款并等待管理员按序审批发货（可在账号中心随时撤单）。`, 5600)
      return
    }
    if (result.kind === 'unauthorized' || result.kind === 'forbidden') {
      isPurchaseDialogOpen.value = false
      lastCreatedGameOrder.value = null
      if (result.kind === 'unauthorized') handleUnauthorized()
      else {
        showNotice('info', '游戏出售服务暂未开放。')
        void featuresStore.load(true)
      }
      return
    }
    purchaseErrorMessage.value = result.message
    if (result.kind === 'conflict') {
      void loadEligibility(true)
      void loadGameOrders()
      void reloadShop()
      if (activeStorePage.value) void refreshOptionsForProvider()
      void runGameQuote(selectedGameOption.value, true)
    }
  }
  onMounted(() => {
    window.addEventListener('focus', friends.handleVisibilityRefresh)
    document.addEventListener('visibilitychange', friends.handleVisibilityRefresh)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('focus', friends.handleVisibilityRefresh)
    document.removeEventListener('visibilitychange', friends.handleVisibilityRefresh)
    clearNotice()
    friends.dispose()
  })
  return {
    notice, accessToken, accessState, isAuthenticated, isSteamBound, boundSteamId, bindingError,
    isTargetLoading: computed(() => accessState.value === 'loading'), gameOrders, selectedGame, selectedGameOption,
    activeStorePage, activeCoverUrl, storePageStatus, storePageError, inspectingAppId, isInOptionsView,
    selectedOptionKey, gameQuote, gameQuoteStatus, gameQuoteError, selectedGameProviderName, isPurchaseDialogOpen,
    isPurchaseSubmitting, purchaseErrorMessage, lastCreatedGameOrder, shopMode, shopQuery, shopItems, shopStatus,
    shopError, shouldShowShopPending, shouldShowShopClosed, retryShop, gameSettle, isGameBuyDisabled,
    isGamePendingLimitReached, gameStatusHint, isGameEligibilityRefreshing, isGameSettleLoading,
    selectedGamePayableText, gameDiscountRateLabel, gameDiscountRateTooltip, ensureLoaded, clearAuthenticatedState,
    selectEligibilityProvider, handleSelectGame, handleExitOptions, selectOption: selectGameOption, handleRetryQuote,
    handleShowFeaturedGames, handleShopSearch, handleClosePurchaseDialog, submitPurchase, startGamePurchase,
    showGameRefreshEligibilityAction: computed(() => options.isActive() && isAuthenticated.value && isSteamBound.value),
    handleRecheckFeatures: () => void featuresStore.load(true), handleAddProviderFriend: friends.handleAdd,
    handleCopyProviderFriendCode: friends.handleCopyFriendCode, handleRefreshGameEligibility: friends.handleRefreshEligibility,
  }
}