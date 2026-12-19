import { computed, onMounted, ref, toRef, watch } from 'vue'

import { useAwardOrders } from '@/composables/useAwardOrders'
import { useCommunityAwards } from '@/composables/useCommunityAwards'
import { useGameWorkspace } from '@/composables/useGameWorkspace'
import { useIdentityGate } from '@/composables/useIdentityGate'
import { useAuthStore } from '@/stores/auth'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { AwardOrder } from '@/types/awards'
import { formatCents, listPriceCents } from '@/utils/awards'

export type CommunityAwardsTab = 'awards' | 'games'
export interface CommunityAwardsPageProps {
  enabled?: boolean
  initialTab?: CommunityAwardsTab
}
export type CommunityAwardsPageEmit = {
  'require-auth': []
  'bind-steam': []
  'order-created': [order: AwardOrder]
  'tab-change': [tab: CommunityAwardsTab]
}
export type CommunityAwardsPageExposed = Pick<
  ReturnType<typeof useCommunityAwards>,
  'refreshOffer' | 'resumeAfterAuth' | 'cancelPendingCheckout'
>
type CommunityAwardsPageEmitFn = {
  (event: 'require-auth'): void
  (event: 'bind-steam'): void
  (event: 'order-created', order: AwardOrder): void
  (event: 'tab-change', tab: CommunityAwardsTab): void
}
const MAX_PENDING_ORDERS_PER_TYPE = 3
export function useCommunityAwardsPageLogic(
  props: Readonly<Required<CommunityAwardsPageProps>>,
  emit: CommunityAwardsPageEmitFn,
) {
  const authStore = useAuthStore()
  const bindingStore = useSteamBindingStore()
  const identityGate = useIdentityGate()
  const activeTab = ref<CommunityAwardsTab>(props.initialTab)
  const isGamesTab = computed(() => activeTab.value === 'games')
  const sessionKey = computed(() => authStore.sessionKey)
  const { orders: awardOrders, load: loadAwardOrders, reset: resetAwardOrders } =
    useAwardOrders({ onUnauthorized: () => identityGate.handleUnauthorized() })
  const {
    showcase, showcaseLoading, showcaseError, offer, offerLoading, offerError, providers, pricing, catalog,
    selected, providerStates, awardStates, addableCount, providerId, accessState, bindingAccount, bindingError,
    selectedPoints, cta, submitting, dialogStep, dialogError, confirmAwards, successAwards, lastOrder,
    notice: awardNotice, currentProvider, successText, successDetail, initialize, refresh, resumeAfterAuth,
    cancelPendingCheckout, guardCheckout, refreshOffer, selectProvider, toggleAward, selectAll, clearSelection,
    closeDialog, confirmOrder,
  } = useCommunityAwards({
    enabled: toRef(props, 'enabled'),
    isActive: () => !isGamesTab.value,
    onRequireAuth: () => emit('require-auth'),
    onBindSteam: () => emit('bind-steam'),
    onOrderCreated: (order) => {
      void loadAwardOrders(true)
      emit('order-created', order)
    },
  })
  const {
    notice: gameNotice, isAuthenticated, boundSteamId, gameOrders, selectedGame, selectedGameOption,
    activeStorePage, activeCoverUrl, storePageStatus, storePageError, hydrationError, isInOptionsView,
    selectedOptionKey, gameQuote, gameQuoteStatus, gameQuoteError, selectedGameProviderName,
    isPurchaseDialogOpen, dialogRequiresQuote, ownedAppIds, isPurchaseSubmitting, purchaseErrorMessage, lastCreatedGameOrder, shopMode,
    shopQuery, shopItems, shopStatus, shopError, shouldShowShopPending, shouldShowShopClosed, retryShop,
    gameSettle, isGameBuyDisabled, isGamePendingLimitReached, gameStatusHint, showGameRefreshEligibilityAction,
    isGameEligibilityRefreshing, isGameSettleLoading, selectedGamePayableText, gameDiscountRateLabel,
    gameDiscountRateTooltip, ensureLoaded: ensureGamesLoaded, selectEligibilityProvider, handleSelectGame,
    handleExitOptions, selectOption: handleSelectOption, handleRetryQuote, retryStorePage, retryHydration,
    handleShowFeaturedGames, handleShopSearch, handleRecheckFeatures, handleClosePurchaseDialog, submitPurchase: handlePurchaseSubmit,
    startGamePurchase, handleAddProviderFriend, handleCopyProviderFriendCode, handleRefreshGameEligibility,
  } = useGameWorkspace({ isActive: () => isGamesTab.value, fallbackProviders: () => providers.value })
  function setActiveTab(tab: CommunityAwardsTab): void {
    if (activeTab.value === tab) return
    activeTab.value = tab
    emit('tab-change', tab)
    if (tab === 'games') void ensureGamesLoaded()
    else void initialize()
  }
  watch(() => props.initialTab, (nextTab) => {
    if (nextTab !== activeTab.value) activeTab.value = nextTab
    if (nextTab === 'games') void ensureGamesLoaded()
    else void initialize()
  })
  watch(() => props.enabled, (isEnabled) => {
    if (isEnabled && !isGamesTab.value) void initialize()
  })
  // 奖励订单只在已校验会话且当前处于荣誉页签时加载；/games 与登出 / 切换账号时保持清空。
  watch(() => [sessionKey.value, isGamesTab.value] as const, ([key, gamesTab]) => {
    if (!key || gamesTab) {
      resetAwardOrders()
      return
    }
    void loadAwardOrders(true)
  }, { immediate: true })
  onMounted(() => {
    // 荣誉与游戏页签解耦：直达 /games 时不预拉社区荣誉目录或个人 offer。
    if (isGamesTab.value) void ensureGamesLoaded()
    else void initialize()
  })
  const isIdentityPending = computed(() => accessState.value === 'loading')
  // 面板各自的首次加载与错误：工作台外框始终保留，不整块替换。
  const isInitialLoading = computed(() => !isGamesTab.value && catalog.value.length === 0 && (showcaseLoading.value || offerLoading.value || isIdentityPending.value))
  const initialErrorMessage = computed(() => catalog.value.length > 0 || isInitialLoading.value ? '' : showcaseError.value || offerError.value || '')
  const hasWorkspaceError = computed(() => !isGamesTab.value && Boolean(initialErrorMessage.value))
  const isSelectionLoading = isInitialLoading
  const isSettleLoading = computed(() => (isGamesTab.value ? isGameSettleLoading.value : isInitialLoading.value))
  const isCatalogEmpty = computed(() => !isGamesTab.value && !isInitialLoading.value && !initialErrorMessage.value && catalog.value.length === 0)
  const isTargetLoading = isIdentityPending
  const settle = computed(() => isGamesTab.value ? gameSettle.value : {
    providers: providers.value, providerId: providerId.value, states: providerStates.value,
    subtitles: undefined, tooltips: undefined, disabled: undefined, friendActions: undefined,
  })
  const pendingAwardOrderCount = computed(() => isAuthenticated.value ? awardOrders.value.filter((order) => order.status === 'pending_payment').length : 0)
  const isAwardPendingLimitReached = computed(() => pendingAwardOrderCount.value >= MAX_PENDING_ORDERS_PER_TYPE)
  const listPriceAmountCents = computed(() => (pricing.value ? listPriceCents(selectedPoints.value, pricing.value) : 0))
  const payablePriceText = computed(() => {
    if (isGamesTab.value) return ''
    if (selectedPoints.value <= 0 || !pricing.value) return '—'
    return formatCents(listPriceAmountCents.value, pricing.value.currency)
  })
  const priceAriaLabel = computed(() => {
    if (isGamesTab.value) {
      if (selectedGamePayableText.value) {
        return gameDiscountRateLabel.value ? `应付 ${selectedGamePayableText.value}，当前折扣 ${gameDiscountRateLabel.value}` : `应付 ${selectedGamePayableText.value}`
      }
      return gameDiscountRateLabel.value ? `当前折扣 ${gameDiscountRateLabel.value}` : '当前折扣'
    }
    return selectedPoints.value <= 0 || !pricing.value ? '应付 —' : `应付 ${payablePriceText.value}`
  })
  const buyButtonLabel = computed(() => ((isGamesTab.value ? isPurchaseSubmitting.value : submitting.value) ? '订购中…' : '订购'))
  const buyButtonTooltip = computed(() => {
    if (isGamesTab.value) {
      if (isGamePendingLimitReached.value) return '已经预定到上限'
      if (isGameBuyDisabled.value && gameStatusHint.value) return `暂不可订购：${gameStatusHint.value}`
      return gameStatusHint.value || '订购游戏'
    }
    if (submitting.value) return '正在提交订购…'
    return isAwardPendingLimitReached.value ? '已经预定到上限' : cta.value.disabled ? `暂不可订购：${cta.value.label}` : '订购荣誉'
  })
  const isBuyButtonDisabled = computed(() => isGamesTab.value ? isGameBuyDisabled.value : cta.value.disabled || !pricing.value || submitting.value || isAwardPendingLimitReached.value)
  const isBuyButtonBusy = computed(() => (isGamesTab.value ? isPurchaseSubmitting.value : submitting.value))
  const activeNotice = computed(() => (isGamesTab.value ? gameNotice.value : awardNotice.value))
  const isDialogOpen = computed(() => dialogStep.value !== 'closed')
  const activeDialogStep = computed<'confirm' | 'success'>(() => (dialogStep.value === 'success' ? 'success' : 'confirm'))
  function handleSelectSettleProvider(steamId: string): void {
    if (isGamesTab.value) selectEligibilityProvider(steamId)
    else selectProvider(steamId)
  }
  function handleBuyClick(): void {
    if (isBuyButtonDisabled.value) return
    if (isGamesTab.value) void startGamePurchase()
    else void guardCheckout()
  }
  return {
    activeTab, isGamesTab, setActiveTab, showcase, showcaseError, offer, offerError, catalog, selected,
    awardStates, addableCount, accessState, bindingAccount, bindingError, selectedPoints, submitting,
    dialogError, confirmAwards, successAwards, lastOrder, activeNotice, currentProvider, successText,
    successDetail, refresh, resumeAfterAuth, cancelPendingCheckout, refreshOffer, toggleAward, selectAll,
    clearSelection, closeDialog, confirmOrder, initialErrorMessage, hasWorkspaceError, isSelectionLoading,
    isSettleLoading, isCatalogEmpty, isTargetLoading, settle, payablePriceText, selectedGamePayableText,
    gameDiscountRateLabel, gameDiscountRateTooltip, priceAriaLabel, buyButtonLabel, buyButtonTooltip,
    isBuyButtonDisabled, isBuyButtonBusy, isDialogOpen, activeDialogStep, showGameRefreshEligibilityAction,
    isGameEligibilityRefreshing, handleSelectSettleProvider, handleAddProviderFriend,
    handleCopyProviderFriendCode, handleRefreshGameEligibility, handleBuyClick,
    handleRequireAuth: () => emit('require-auth'), handleBindSteam: () => emit('bind-steam'),
    handleRetryBinding: () => void bindingStore.load(true), handleRetryOffer: () => void refreshOffer(),
    boundSteamId, selectedGame, activeStorePage, activeCoverUrl, storePageStatus, storePageError,
    hydrationError, isInOptionsView, selectedOptionKey, selectedGameOption, gameOrders, gameQuote,
    gameQuoteStatus, gameQuoteError, selectedGameProviderName, isPurchaseDialogOpen, dialogRequiresQuote, ownedAppIds,
    isPurchaseSubmitting, purchaseErrorMessage, lastCreatedGameOrder, shopMode, shopQuery, shopItems, shopStatus, shopError,
    shouldShowShopPending, shouldShowShopClosed, retryShop, handleSelectGame, handleExitOptions,
    handleSelectOption, handleRetryQuote, retryStorePage, retryHydration, handleShowFeaturedGames,
    handleShopSearch, handleRecheckFeatures,
    handleClosePurchaseDialog, handlePurchaseSubmit,
  }
}