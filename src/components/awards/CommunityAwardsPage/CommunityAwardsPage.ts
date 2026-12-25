import { computed, onBeforeUnmount, onMounted, ref, toRef, watch } from 'vue'

import { useAwardOrders } from '@/composables/useAwardOrders'
import { useCommunityAwards } from '@/composables/useCommunityAwards'
import { useGameWorkspace } from '@/composables/useGameWorkspace'
import { useBoundSteamProfile } from '@/composables/useBoundSteamProfile'
import { useIdentityGate } from '@/composables/useIdentityGate'
import { useMobileViewport } from '@/composables/useMobileViewport'
import { useToast } from '@/framework'
import { useAwardAssetsStore } from '@/stores/awardAssets'
import { useAuthStore } from '@/stores/auth'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { AwardOrder, AwardProviderView } from '@/types/awards'
import { formatCents, formatPoints, listPriceCents, providerAvatarImages } from '@/utils/awards'

import { ProviderRowContent } from '../AwardProviderRow/ProviderRowContent'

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
const MOBILE_DOCK_OFFSET = '64px'
export function useCommunityAwardsPageLogic(
  props: Readonly<Required<CommunityAwardsPageProps>>,
  emit: CommunityAwardsPageEmitFn,
) {
  const authStore = useAuthStore()
  const bindingStore = useSteamBindingStore()
  const awardAssetsStore = useAwardAssetsStore()
  const identityGate = useIdentityGate()
  const toast = useToast()
  const isMobileLayout = useMobileViewport()
  const isProviderSheetOpen = ref(false)
  const activeTab = ref<CommunityAwardsTab>(props.initialTab)
  const isGamesTab = computed(() => activeTab.value === 'games')
  const sessionKey = computed(() => authStore.sessionKey)
  const { orders: awardOrders, load: loadAwardOrders, reset: resetAwardOrders } =
    useAwardOrders({ onUnauthorized: () => identityGate.handleUnauthorized() })
  const {
    showcase, showcaseLoading, showcaseError, offer, offerLoading, offerError, providers, pricing, catalog,
    selected, providerStates, awardStates, addableCount, providerId, accessState, bindingError,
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
    gameSettle, isGameBuyDisabled, isGamePendingLimitReached, gameStatusHint, isGameSettleLoading,
    selectedGamePayableText, gameDiscountRateLabel,
    gameDiscountRateTooltip, ensureLoaded: ensureGamesLoaded, selectEligibilityProvider, handleSelectGame,
    handleExitOptions, selectOption: handleSelectOption, handleRetryQuote, retryStorePage, retryHydration,
    handleShowFeaturedGames, handleShopSearch, handleRecheckFeatures, handleClosePurchaseDialog, submitPurchase: handlePurchaseSubmit,
    startGamePurchase, handleAddProviderFriend, handleCopyProviderFriendCode,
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
    // 页面可能独立挂载，头像清单仍由共享 store 单飞预热；游戏页即使不打开抽屉也能立即显示头像。
    void awardAssetsStore.ensureLoaded()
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
  const targetProfile = useBoundSteamProfile(() => offer.value?.target ?? null)
  const awardSettle = computed(() => {
    const rowContents: Record<string, ProviderRowContent> = {}
    const states = providerStates.value
    for (const provider of providers.value) {
      const displayName = provider.nickname || awardAssetsStore.providerName(provider.steam_id) || provider.steam_id
      rowContents[provider.steam_id] = ProviderRowContent.forAwards(provider, states[provider.steam_id] ?? 'unknown', displayName)
    }
    return { providers: providers.value, providerId: providerId.value, rowContents }
  })
  const settle = computed(() => isGamesTab.value ? gameSettle.value : awardSettle.value)
  const selectedProvider = computed<AwardProviderView | null>(() => {
    const { providers: providerList, providerId: activeProviderId } = settle.value
    return providerList.find((provider) => provider.steam_id === activeProviderId) ?? providerList[0] ?? null
  })
  const selectedProviderContent = computed<ProviderRowContent | null>(() => {
    const provider = selectedProvider.value
    return provider ? (settle.value.rowContents[provider.steam_id] ?? null) : null
  })
  const mobileProviderLoading = computed(() => isSettleLoading.value && !selectedProvider.value)
  const mobileProviderEmpty = computed(() => !mobileProviderLoading.value && (!selectedProvider.value || !selectedProviderContent.value))
  const mobileProviderName = computed(() => selectedProviderContent.value?.displayName || selectedProvider.value?.nickname || selectedProvider.value?.steam_id || '服务账号')
  const mobileProviderAvatar = computed(() => providerAvatarImages(selectedProvider.value, awardAssetsStore.providers, awardAssetsStore.avatarsLoaded))
  const mobileFriendAction = computed(() => {
    const action = isGamesTab.value ? selectedProviderContent.value?.friendAction : null
    return action && (action.kind === 'add' || action.kind === 'copy-code' || action.tone === 'warn') ? action : null
  })
  const mobileProviderAriaLabel = computed(() => selectedProviderContent.value ? `当前服务账号 ${selectedProviderContent.value.ariaLabel}，切换服务账号` : '暂无可用服务账号')
  const isMobileDockVisible = computed(() => isMobileLayout.value && (!isGamesTab.value || isInOptionsView.value))
  const mobileDockSummaryText = computed(() => {
    if (isGamesTab.value) return selectedGameOption.value?.name || '请选择购买项'
    return selected.value.size > 0 ? `已选 ${selected.value.size} 项 · ${formatPoints(selectedPoints.value)} 点` : '请选择要赠送的荣誉'
  })
  const mobileDockStatusHint = computed(() => {
    if (isGamesTab.value) return gameStatusHint.value
    if (isAwardPendingLimitReached.value) return '已经预定到上限'
    return cta.value.disabled ? cta.value.label : ''
  })
  const mobileDockHeadline = computed(() => {
    if (accessState.value === 'anonymous') return isGamesTab.value ? '登录后购买并赠送' : '登录后送出'
    if (accessState.value === 'error') return '读取绑定状态失败'
    return (isGamesTab.value ? selectedGamePayableText.value : payablePriceText.value) || '—'
  })
  const showMobileDockDiscount = computed(() =>
    accessState.value !== 'anonymous' && accessState.value !== 'error' && Boolean(gameDiscountRateLabel.value),
  )
  const mobileDockSecondary = computed(() => mobileDockStatusHint.value || mobileDockSummaryText.value)
  const awardToggleAllLabel = computed(() => (selected.value.size > 0 ? '清空' : '全选'))
  const isAwardToggleAllDisabled = computed(() => selected.value.size === 0 && addableCount.value === 0)
  watch(isMobileLayout, (isMobile) => {
    if (!isMobile) closeProviderSheet()
  })
  function openProviderSheet(): void {
    if (!isMobileLayout.value || mobileProviderLoading.value || mobileProviderEmpty.value) return
    isProviderSheetOpen.value = true
  }
  function closeProviderSheet(): void {
    isProviderSheetOpen.value = false
  }
  watch(isMobileDockVisible, (visible) => {
    if (typeof document === 'undefined') return
    document.documentElement.style.setProperty('--sn-mobile-dock-offset', visible ? MOBILE_DOCK_OFFSET : '0px')
  }, { immediate: true })
  onBeforeUnmount(() => {
    if (typeof document !== 'undefined') document.documentElement.style.removeProperty('--sn-mobile-dock-offset')
  })
  function handleDisabledBuyTap(): void {
    if (buyButtonTooltip.value) toast.show(buyButtonTooltip.value, 'info')
  }
  function handleAwardToggleAll(): void {
    if (isAwardToggleAllDisabled.value) return
    if (selected.value.size > 0) clearSelection()
    else selectAll()
  }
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
  function handleMobileProviderSelect(steamId: string): void {
    handleSelectSettleProvider(steamId)
    closeProviderSheet()
  }
  function handleBuyClick(): void {
    if (isBuyButtonDisabled.value) return
    if (isGamesTab.value) void startGamePurchase()
    else void guardCheckout()
  }
  function handleMobileBuyClick(): void {
    if (isBuyButtonBusy.value) return
    if (isBuyButtonDisabled.value) {
      handleDisabledBuyTap()
      return
    }
    handleBuyClick()
  }
  return {
    activeTab, isGamesTab, setActiveTab, showcase, showcaseError, offer, offerError, catalog, selected,
    awardStates, addableCount, accessState, bindingError, selectedPoints, submitting,
    dialogError, confirmAwards, successAwards, lastOrder, activeNotice, currentProvider, successText,
    successDetail, refresh, resumeAfterAuth, cancelPendingCheckout, refreshOffer, toggleAward, selectAll,
    clearSelection, closeDialog, confirmOrder, initialErrorMessage, hasWorkspaceError, isSelectionLoading,
    isSettleLoading, isCatalogEmpty, isTargetLoading, targetProfile, settle, payablePriceText, selectedGamePayableText,
    gameDiscountRateLabel, gameDiscountRateTooltip, priceAriaLabel, buyButtonLabel, buyButtonTooltip,
    isBuyButtonDisabled, isBuyButtonBusy, isDialogOpen, activeDialogStep, handleSelectSettleProvider,
    handleAddProviderFriend, handleCopyProviderFriendCode, handleBuyClick,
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
    isMobileLayout, isProviderSheetOpen, selectedProviderContent, isMobileDockVisible,
    mobileProviderLoading, mobileProviderEmpty, mobileProviderName, mobileProviderAvatar, mobileFriendAction,
    mobileProviderAriaLabel, mobileDockHeadline, showMobileDockDiscount, mobileDockSecondary,
    handleMobileProviderSelect, handleMobileBuyClick, awardToggleAllLabel, isAwardToggleAllDisabled,
    handleAwardToggleAll, openProviderSheet, closeProviderSheet,
  }
}
