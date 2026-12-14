import { computed, onBeforeUnmount, onMounted, ref, toRef, watch } from 'vue'

import { fetchGamePricing } from '@/api/games'
import { ApiError, apiErrorCode, readErrorDetail } from '@/api/http'
import { fetchServiceFriendRequest, requestServiceAccountFriend } from '@/api/steam'
import { useAwardOrders } from '@/composables/useAwardOrders'
import { useCommunityAwards, type AwardNotice, type AwardNoticeType } from '@/composables/useCommunityAwards'
import { useGameOptionPicker } from '@/composables/useGameOptionPicker'
import { useGameOrders } from '@/composables/useGameOrders'
import { useGameShop } from '@/composables/useGameShop'
import { useGiftEligibility } from '@/composables/useGiftEligibility'
import { useIdentityGate } from '@/composables/useIdentityGate'
import { useAuthStore } from '@/stores/auth'
import { useFeaturesStore } from '@/stores/features'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type {
  AwardOrder,
  AwardProviderView,
  ProviderDotState,
} from '@/types/awards'
import type {
  GameGiftQuote,
  GamePricing,
  GamePurchaseOption,
  GameSummary,
} from '@/types/games'
import type { GiftProvider } from '@/types/gifts'
import type { GameOrder } from '@/types/orders'
import type { ServiceFriendRequest } from '@/types/steam'
import { formatCents, listPriceCents } from '@/utils/awards'
import {
  blockingGameOrderMessage,
  findBlockingGameOrder,
  formatGameDateTime,
  formatGameDiscountRate,
  gamePayablePriceText,
  isStoreLinkInput,
  optionRequiresLiveQuote,
} from '@/utils/games'

import type { ProviderFriendAction } from '../AwardProviderRow/AwardProviderRow'

export type CommunityAwardsTab = 'awards' | 'games'

type FriendRequestBlockReason = 'ignored' | 'blocked'

const STEAM_ID64_BASE = 76561197960265728n
const STEAM_ID64_RE = /^7656\d{13}$/

/** 将 17 位 SteamID64 换算为 Steam 好友代码（AccountID = SteamID64 - 76561197960265728）。 */
function steamId64ToFriendCode(steamId: string | null | undefined): string | null {
  const raw = steamId?.trim() ?? ''
  if (!STEAM_ID64_RE.test(raw)) return null
  const accountId = BigInt(raw) - STEAM_ID64_BASE
  return accountId > 0n ? accountId.toString() : null
}

/** 兼容 HTTPS（Clipboard API）与 HTTP（execCommand）环境的文本复制。 */
async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // HTTP 或权限受限时降级到临时 textarea 复制。
    }
  }
  if (typeof document === 'undefined') return false
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.top = '-9999px'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.focus()
  textarea.select()
  let copied = false
  try {
    copied = document.execCommand('copy')
  } catch {
    copied = false
  } finally {
    document.body.removeChild(textarea)
  }
  return copied
}

function resolveFriendBlockReasonFromDetail(
  detail: string | null | undefined,
): FriendRequestBlockReason | null {
  if (!detail) return null
  const lowered = detail.toLowerCase()
  if (lowered.includes('ignoring') || lowered.includes('eresult 41')) {
    return 'ignored'
  }
  if (
    lowered.includes('is blocked') ||
    lowered.includes('blocking communication') ||
    lowered.includes('eresult 40') ||
    lowered.includes('eresult 11')
  ) {
    return 'blocked'
  }
  return null
}

function resolveFriendBlockReasonFromError(caught: unknown): FriendRequestBlockReason | null {
  if (!(caught instanceof ApiError)) return null
  const code = apiErrorCode(caught.payload)
  if (code === 'friend_ignored') return 'ignored'
  if (code === 'friend_blocked') return 'blocked'
  return resolveFriendBlockReasonFromDetail(readErrorDetail(caught.payload))
}

export interface CommunityAwardsPageProps {
  /** 宿主传入的功能开关；false 时显示「社区荣誉暂未开放」 */
  enabled?: boolean
  /** 初始展示页签：荣誉或游戏 */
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

function giftProviderStatusLabel(provider: GiftProvider): string {
  switch (provider.reason) {
    case 'eligible':
      return provider.friendship_days !== null
        ? `好友 ${provider.friendship_days} 天 · 可赠送`
        : '可赠送'
    case 'check_disabled':
      return provider.eligible ? '已关闭好友时长检查 · 可赠送' : '已关闭好友时长检查'
    case 'not_friend':
      return '尚未添加你为好友'
    case 'friendship_too_recent':
      return `好友 ${provider.friendship_days ?? 0} 天 · 需满 ${provider.required_friend_days} 天`
    case 'friend_since_unknown':
      return provider.eligible ? '好友时长未知 · 可赠送' : '好友时长未知'
    case 'target_is_provider':
      return '收礼账号与服务账号相同'
    case 'unchecked':
      return '登录后查看好友状态'
    case 'unavailable':
      return '暂时不可用'
    default:
      return provider.eligible ? '可赠送' : '暂不可赠送'
  }
}

export function useCommunityAwardsPageLogic(
  props: Readonly<Required<CommunityAwardsPageProps>>,
  emit: CommunityAwardsPageEmitFn,
) {
  const authStore = useAuthStore()
  const bindingStore = useSteamBindingStore()
  const featuresStore = useFeaturesStore()
  const identityGate = useIdentityGate()

  const activeTab = ref<CommunityAwardsTab>(props.initialTab)
  const isGamesTab = computed(() => activeTab.value === 'games')

  watch(
    () => props.initialTab,
    (nextTab) => {
      if (nextTab !== activeTab.value) {
        activeTab.value = nextTab
      }
      if (nextTab === 'games') {
        void ensureGamesLoaded()
      } else {
        void initialize()
      }
    },
  )
  const {
    orders: awardOrders,
    load: loadAwardOrders,
    reset: resetAwardOrders,
  } = useAwardOrders({
    onUnauthorized: () => identityGate.handleUnauthorized(),
  })

  const {
    showcase,
    showcaseLoading,
    showcaseError,
    offer,
    offerLoading,
    offerError,
    providers,
    pricing,
    catalog,
    selected,
    providerStates,
    awardStates,
    addableCount,
    providerId,
    accessState,
    bindingAccount,
    bindingError,
    selectedPoints,
    cta,
    submitting,
    dialogStep,
    dialogError,
    confirmAwards,
    successAwards,
    lastOrder,
    notice,
    currentProvider,
    successText,
    successDetail,
    initialize,
    refresh,
    resumeAfterAuth,
    cancelPendingCheckout,
    guardCheckout,
    refreshOffer,
    selectProvider,
    toggleAward,
    selectAll,
    clearSelection,
    closeDialog,
    confirmOrder,
  } = useCommunityAwards({
    enabled: toRef(props, 'enabled'),
    onRequireAuth: () => emit('require-auth'),
    onBindSteam: () => emit('bind-steam'),
    onOrderCreated: (order) => {
      void loadAwardOrders(true)
      emit('order-created', order)
    },
  })

  // 游戏赠送状态：按需加载，与社区荣誉共享工作台、服务账号列表与收礼账号条。
  const gameNotice = ref<AwardNotice | null>(null)
  let gameNoticeTimer: ReturnType<typeof setTimeout> | null = null
  const gamePricing = ref<GamePricing | null>(null)
  let gamePricingTask: Promise<void> | null = null
  const selectedGame = ref<GameSummary | null>(null)
  const isPurchaseDialogOpen = ref(false)
  const isPurchaseSubmitting = ref(false)
  const purchaseErrorMessage = ref('')
  const lastCreatedGameOrder = ref<GameOrder | null>(null)
  const serviceFriendRequest = ref<ServiceFriendRequest | null>(null)
  const friendRequestSendingId = ref<string | null>(null)
  const friendRequestBlockedReasons = ref<Record<string, FriendRequestBlockReason>>({})
  const copiedFriendCodeId = ref<string | null>(null)
  const friendRequestNowMs = ref(Date.now())
  let friendRequestSequence = 0
  let friendRequestExpiryTimer: ReturnType<typeof setTimeout> | null = null
  let copiedFriendCodeTimer: ReturnType<typeof setTimeout> | null = null
  let lastFocusRefreshAt = 0
  let hasRetriedRequiresBinding = false
  let gamesLoadTask: Promise<void> | null = null

  function showGameNotice(type: AwardNoticeType, text: string, durationMs = 4200): void {
    if (gameNoticeTimer) clearTimeout(gameNoticeTimer)
    gameNotice.value = { type, text }
    gameNoticeTimer = setTimeout(() => {
      gameNotice.value = null
      gameNoticeTimer = null
    }, durationMs)
  }

  function clearGameNotice(): void {
    if (gameNoticeTimer) clearTimeout(gameNoticeTimer)
    gameNoticeTimer = null
    gameNotice.value = null
  }

  function handleGameUnauthorized(): void {
    isPurchaseDialogOpen.value = false
    isPurchaseSubmitting.value = false
    lastCreatedGameOrder.value = null
    identityGate.handleUnauthorized()
  }

  const {
    items: gameOrders,
    create: createGameOrder,
    load: loadGameOrders,
    clear: clearGameOrders,
  } = useGameOrders({
    onUnauthorized: handleGameUnauthorized,
  })

  const {
    mode: shopMode,
    query: shopQuery,
    items: shopItems,
    status: shopStatus,
    error: shopError,
    loadFeatured,
    search: searchShop,
    retry: retryShop,
    reloadCurrent: reloadShop,
  } = useGameShop({
    onUnauthorized: handleGameUnauthorized,
    onForbidden: () => {
      void featuresStore.load(true)
    },
    providerId: () => eligibilityProviderId.value,
  })

  const {
    data: eligibilityData,
    status: eligibilityStatus,
    requiresBinding,
    providers: eligibilityProviders,
    providersStatus: eligibilityProvidersStatus,
    providerId: eligibilityProviderId,
    selectedProvider: eligibilitySelectedProvider,
    selectProvider: selectEligibilityProvider,
    view: eligibilityView,
    load: loadEligibility,
    loadProviders: loadGiftProviders,
    refreshProvider: refreshGiftProvider,
    clear: clearEligibility,
    clearFriendState: clearEligibilityFriendState,
  } = useGiftEligibility({
    onUnauthorized: handleGameUnauthorized,
    canCheckEligibility: () => isAuthenticated.value && isSteamBound.value,
  })

  const accessToken = computed(() => authStore.session?.accessToken ?? '')
  const isAuthenticated = computed(() => authStore.isAuthenticated)
  const isSteamBound = computed(() => bindingStore.status === 'bound')
  const boundSteamId = computed(() => bindingStore.account?.steam_id ?? '')

  const {
    activeStorePage,
    activeCoverUrl,
    storePageStatus,
    storePageError,
    inspectingAppId,
    isInOptionsView,
    selectedOptionKey,
    selectedOption: selectedGameOption,
    quote: gameQuote,
    quoteStatus: gameQuoteStatus,
    quoteError: gameQuoteError,
    effectivePrice: effectiveGamePrice,
    optionBlockMessage: gameOptionBlockMessage,
    isOptionBlocked: isGameOptionBlocked,
    inspectGame,
    resolveUrl: resolveGameUrl,
    selectOption: selectGameOption,
    runQuote: runGameQuote,
    ensureFreshQuote: ensureFreshGameQuote,
    clearQuote: clearGameQuote,
    refreshForProvider: refreshOptionsForProvider,
    exitOptionsView,
  } = useGameOptionPicker({
    providerId: () => eligibilityProviderId.value,
    canQuote: () =>
      isAuthenticated.value && isSteamBound.value && eligibilityView.value.canPurchase,
    onUnauthorized: handleGameUnauthorized,
    onForbidden: () => {
      isPurchaseDialogOpen.value = false
      purchaseErrorMessage.value = ''
      lastCreatedGameOrder.value = null
      showGameNotice('info', '游戏出售服务暂未开放。')
      void featuresStore.load(true)
    },
  })
  const selectedGameProviderName = computed(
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
  const shouldShowShopPending = computed(() => shopAvailabilityState.value === 'pending')
  const shouldShowShopClosed = computed(() => shopAvailabilityState.value === 'closed')

  function clearFriendRequestExpiryTimer(): void {
    if (friendRequestExpiryTimer) {
      clearTimeout(friendRequestExpiryTimer)
      friendRequestExpiryTimer = null
    }
  }

  function scheduleFriendRequestExpiry(req: ServiceFriendRequest | null): void {
    clearFriendRequestExpiryTimer()
    if (!req || req.status !== 'pending' || !req.expires_at) return
    const expiresAtMs = Date.parse(req.expires_at)
    if (Number.isNaN(expiresAtMs)) return
    const delay = expiresAtMs - Date.now() + 1500
    if (delay <= 0) {
      friendRequestNowMs.value = Date.now()
      return
    }
    friendRequestExpiryTimer = setTimeout(() => {
      friendRequestExpiryTimer = null
      friendRequestNowMs.value = Date.now()
      if (isGamesTab.value && isAuthenticated.value && isSteamBound.value) {
        void loadServiceFriendRequest()
      }
    }, Math.min(delay, 10 * 60 * 1000))
  }

  function setFriendRequestBlockedReason(
    steamId: string,
    reason: FriendRequestBlockReason | null,
  ): void {
    if (!steamId) return
    const current = friendRequestBlockedReasons.value
    if (reason === null) {
      if (!(steamId in current)) return
      const next = { ...current }
      delete next[steamId]
      friendRequestBlockedReasons.value = next
      return
    }
    if (current[steamId] === reason) return
    friendRequestBlockedReasons.value = { ...current, [steamId]: reason }
  }

  function syncFriendRequestBlockedReasonFromRow(row: ServiceFriendRequest | null): void {
    if (!row) return
    if (boundSteamId.value && row.target_steam_id !== boundSteamId.value) return
    if (row.status === 'failed') {
      const reason: FriendRequestBlockReason | null =
        row.error_code === 'friend_ignored'
          ? 'ignored'
          : row.error_code === 'friend_blocked'
            ? 'blocked'
            : resolveFriendBlockReasonFromDetail(row.error)
      if (reason) {
        setFriendRequestBlockedReason(row.service_steam_id, reason)
      }
      return
    }
    if (row.status === 'pending' || row.status === 'accepted') {
      setFriendRequestBlockedReason(row.service_steam_id, null)
    }
  }

  function clearCopiedFriendCodeState(): void {
    if (copiedFriendCodeTimer) {
      clearTimeout(copiedFriendCodeTimer)
      copiedFriendCodeTimer = null
    }
    copiedFriendCodeId.value = null
  }

  function clearServiceFriendRequest(): void {
    friendRequestSequence += 1
    clearFriendRequestExpiryTimer()
    clearCopiedFriendCodeState()
    serviceFriendRequest.value = null
    friendRequestSendingId.value = null
    friendRequestBlockedReasons.value = {}
  }

  async function loadServiceFriendRequest(): Promise<void> {
    if (!isAuthenticated.value || !isSteamBound.value || !accessToken.value) {
      clearServiceFriendRequest()
      return
    }
    const seq = ++friendRequestSequence
    try {
      const row = await fetchServiceFriendRequest(accessToken.value)
      if (seq !== friendRequestSequence) return
      friendRequestNowMs.value = Date.now()
      serviceFriendRequest.value = row
      syncFriendRequestBlockedReasonFromRow(row)
      scheduleFriendRequestExpiry(row)
      if (row?.status === 'accepted') {
        const provider = giftProviderMap.value.get(row.service_steam_id)
        if (provider && provider.reason === 'not_friend') {
          void refreshGiftProvider(row.service_steam_id)
        }
      }
    } catch (caught) {
      if (seq !== friendRequestSequence) return
      if (caught instanceof ApiError && caught.status === 401) {
        handleGameUnauthorized()
      }
    }
  }

  function handleWindowFocusOrVisible(): void {
    if (document.visibilityState === 'hidden') return
    if (!isGamesTab.value || !isAuthenticated.value || !isSteamBound.value) return
    if (serviceFriendRequest.value?.status !== 'pending') return
    const now = Date.now()
    if (now - lastFocusRefreshAt < 10_000) return
    lastFocusRefreshAt = now
    void handleRefreshGameEligibility()
  }

  function ensureGamePricingLoaded(): Promise<void> {
    if (gamePricing.value) return Promise.resolve()
    if (gamePricingTask) return gamePricingTask
    gamePricingTask = fetchGamePricing()
      .then((data) => {
        gamePricing.value = data
      })
      .catch(() => {
        // 公开折扣读取失败时不阻塞页面；后续选中游戏仍可从价格快照回填系数。
      })
      .finally(() => {
        gamePricingTask = null
      })
    return gamePricingTask
  }

  function ensureGamesLoaded(): Promise<void> {
    if (!isGamesTab.value) return Promise.resolve()
    void ensureGamePricingLoaded()
    if (gamesLoadTask) return gamesLoadTask

    gamesLoadTask = (async () => {
      if (featuresStore.status === 'idle' || featuresStore.status === 'error') {
        void featuresStore.load()
      }
      if (isAuthenticated.value) {
        if (bindingStore.status === 'idle') {
          void bindingStore.load()
        }
        if (bindingStore.status === 'bound') {
          void loadEligibility(false)
          void loadServiceFriendRequest()
          void loadGameOrders()
        } else if (eligibilityProvidersStatus.value === 'idle') {
          void loadGiftProviders(false)
        }
      } else if (eligibilityProvidersStatus.value === 'idle') {
        void loadGiftProviders(false)
      }
      if (shopAvailabilityState.value === 'open' && shopStatus.value === 'idle') {
        void loadFeatured()
      }
    })().finally(() => {
      gamesLoadTask = null
    })

    return gamesLoadTask
  }

  function clearAuthenticatedGameState(): void {
    clearGameQuote()
    clearServiceFriendRequest()
    clearGameOrders()
    isPurchaseDialogOpen.value = false
    isPurchaseSubmitting.value = false
    purchaseErrorMessage.value = ''
    lastCreatedGameOrder.value = null
    clearGameNotice()
    if (isGamesTab.value) {
      clearEligibilityFriendState()
      void loadGiftProviders(true)
    } else {
      clearEligibility()
    }
  }

  function setActiveTab(tab: CommunityAwardsTab): void {
    if (activeTab.value === tab) return
    activeTab.value = tab
    emit('tab-change', tab)
    if (tab === 'games') {
      void ensureGamesLoaded()
    } else {
      void initialize()
    }
  }

  onMounted(() => {
    // 荣誉与游戏页签解耦：直达 /games 时不预拉社区荣誉目录或个人 offer。
    if (isGamesTab.value) {
      void ensureGamesLoaded()
    } else {
      void initialize()
    }
    window.addEventListener('focus', handleWindowFocusOrVisible)
    document.addEventListener('visibilitychange', handleWindowFocusOrVisible)
  })

  onBeforeUnmount(() => {
    window.removeEventListener('focus', handleWindowFocusOrVisible)
    document.removeEventListener('visibilitychange', handleWindowFocusOrVisible)
    clearFriendRequestExpiryTimer()
    clearCopiedFriendCodeState()
    if (gameNoticeTimer) {
      clearTimeout(gameNoticeTimer)
      gameNoticeTimer = null
    }
  })

  watch(
    () => props.enabled,
    (isEnabled) => {
      if (isEnabled && !isGamesTab.value) void initialize()
    },
  )

  watch(eligibilityProviders, (list) => {
    for (const item of list) {
      if (item.friend_request) {
        syncFriendRequestBlockedReasonFromRow(item.friend_request)
      }
    }
  })

  watch(isAuthenticated, (authenticated) => {
    if (!authenticated) {
      resetAwardOrders()
      clearAuthenticatedGameState()
      return
    }
    void loadAwardOrders(true)
    if (isGamesTab.value) {
      void ensureGamesLoaded()
    }
  }, { immediate: true })

  watch(
    () => bindingStore.status,
    (status, previousStatus) => {
      if (!isAuthenticated.value) return
      if (status === 'bound' && isGamesTab.value) {
        void loadEligibility(false)
        void loadServiceFriendRequest()
        void loadGameOrders()
        return
      }
      if (status === 'unbound' && previousStatus !== 'unbound') {
        clearEligibilityFriendState()
        clearServiceFriendRequest()
        clearGameOrders()
        if (
          isGamesTab.value &&
          (previousStatus === 'bound' || eligibilityProvidersStatus.value === 'idle')
        ) {
          void loadGiftProviders(true)
        }
      }
    },
  )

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
    if (!isGamesTab.value || state !== 'open') return
    if (shopStatus.value === 'idle') void loadFeatured()
    else if (shopStatus.value === 'ready') void reloadShop()
  })

  watch(eligibilityProviderId, () => {
    if (!isGamesTab.value) return
    if (shopStatus.value === 'ready') void reloadShop()
    if (activeStorePage.value) void refreshOptionsForProvider()
  })

  watch(
    () => [isSteamBound.value, eligibilityView.value.canPurchase] as const,
    ([boundNow, canPurchaseNow]) => {
      if (!isGamesTab.value || !boundNow || !canPurchaseNow) return
      const opt = selectedGameOption.value
      if (opt && optionRequiresLiveQuote(opt) && gameQuoteStatus.value === 'idle') {
        void runGameQuote(opt, false)
      }
    },
  )

  watch(shopItems, (items) => {
    if (!selectedGame.value) return
    const matched = items.find((item) => item.app_id === selectedGame.value?.app_id)
    if (matched) selectedGame.value = matched
  })

  // 身份/绑定未确定时，收礼账号只显示局部占位，不阻塞公开目录。
  const isIdentityPending = computed(() => accessState.value === 'loading')
  // 面板各自的首次加载与错误：工作台外框始终保留，不整块替换。
  const isInitialLoading = computed(
    () =>
      !isGamesTab.value &&
      catalog.value.length === 0 &&
      (showcaseLoading.value || offerLoading.value || isIdentityPending.value),
  )
  const initialErrorMessage = computed(() => {
    if (catalog.value.length > 0 || isInitialLoading.value) return ''
    return showcaseError.value || offerError.value || ''
  })
  const hasWorkspaceError = computed(() => !isGamesTab.value && Boolean(initialErrorMessage.value))
  const isSelectionLoading = computed(() => isInitialLoading.value)
  const isSettleLoading = computed(() => {
    if (isGamesTab.value) {
      return (
        eligibilityProvidersStatus.value === 'loading' &&
        eligibilityProviders.value.length === 0 &&
        providers.value.length === 0
      )
    }
    return isInitialLoading.value
  })
  const isCatalogEmpty = computed(
    () =>
      !isGamesTab.value &&
      !isInitialLoading.value &&
      !initialErrorMessage.value &&
      catalog.value.length === 0,
  )
  const isTargetLoading = computed(() => isIdentityPending.value)

  // 游戏模式下的服务账号视图：复用 AwardsSettlePanel / AwardProviderRow，副标题改为「可用余额 {}」。
  const gameProviderViews = computed<AwardProviderView[]>(() => {
    if (eligibilityProviders.value.length > 0) {
      return eligibilityProviders.value.map((item) => ({
        steam_id: item.steam_id,
        nickname: item.nickname,
        avatar_url: item.avatar_url,
        points: null,
        available_points: null,
        selectable: item.reason !== 'unavailable',
        reason: item.reason === 'unavailable' ? 'points_unavailable' : 'ok',
        reserved_points: null,
        personalized: true,
        giftable_reactionids: null,
        gifted_reactionids: null,
      }))
    }
    return providers.value
  })

  const giftProviderMap = computed(() => {
    const map = new Map<string, GiftProvider>()
    for (const item of eligibilityProviders.value) {
      map.set(item.steam_id, item)
    }
    return map
  })

  const gameProviderSubtitles = computed<Record<string, string>>(() => {
    const result: Record<string, string> = {}
    const isLoadingProviders = eligibilityProvidersStatus.value === 'loading'
    for (const item of gameProviderViews.value) {
      const giftProvider = giftProviderMap.value.get(item.steam_id)
      if (giftProvider) {
        const displayBalance = giftProvider.available_formatted ?? giftProvider.balance_formatted
        if (giftProvider.balance_status === 'ready' && displayBalance) {
          result[item.steam_id] = `可用余额 ${displayBalance}`
        } else if (giftProvider.reason === 'unavailable') {
          result[item.steam_id] = '可用余额 不可用'
        } else {
          result[item.steam_id] = '可用余额 —'
        }
      } else if (isLoadingProviders) {
        result[item.steam_id] = '可用余额 读取中…'
      } else {
        result[item.steam_id] = '可用余额 —'
      }
    }
    return result
  })

  const gameProviderTooltips = computed<Record<string, string>>(() => {
    const result: Record<string, string> = {}
    for (const item of gameProviderViews.value) {
      const giftProvider = giftProviderMap.value.get(item.steam_id)
      const name = item.nickname || item.steam_id
      const subtitle = gameProviderSubtitles.value[item.steam_id] ?? '可用余额 —'
      if (giftProvider) {
        const status =
          giftProvider.reason === 'unchecked'
            ? isAuthenticated.value
              ? '绑定 Steam 后查看好友状态'
              : '登录后查看好友状态'
            : giftProviderStatusLabel(giftProvider)
        const reservedSuffix =
          giftProvider.reserved_cents && giftProvider.reserved_cents > 0
            ? `（已预扣 ${formatCents(giftProvider.reserved_cents, giftProvider.balance_currency ?? 'CNY')}）`
            : ''
        const base = `${name}：${subtitle}${reservedSuffix} · ${status}`
        result[item.steam_id] = giftProvider.error ? `${base}（${giftProvider.error}）` : base
      } else {
        result[item.steam_id] = `${name}：${subtitle}`
      }
    }
    return result
  })

  const gameProviderDisabled = computed<Record<string, boolean>>(() => {
    const result: Record<string, boolean> = {}
    for (const item of gameProviderViews.value) {
      const giftProvider = giftProviderMap.value.get(item.steam_id)
      result[item.steam_id] = giftProvider
        ? giftProvider.reason === 'unavailable' || giftProvider.reason === 'target_is_provider'
        : false
    }
    return result
  })

  const gameProviderStates = computed<Record<string, ProviderDotState>>(() => {
    const result: Record<string, ProviderDotState> = {}
    const isPending =
      eligibilityProvidersStatus.value === 'loading' || eligibilityStatus.value === 'loading'
    for (const item of gameProviderViews.value) {
      if (!isAuthenticated.value || !isSteamBound.value) {
        result[item.steam_id] = 'unknown'
        continue
      }
      if (isPending) {
        result[item.steam_id] = 'pending'
        continue
      }
      const giftProvider = giftProviderMap.value.get(item.steam_id)
      if (!giftProvider) {
        result[item.steam_id] = 'unknown'
      } else {
        result[item.steam_id] = giftProvider.eligible ? 'available' : 'unavailable'
      }
    }
    return result
  })

  const gameProviderFriendActions = computed<Record<string, ProviderFriendAction>>(() => {
    const result: Record<string, ProviderFriendAction> = {}
    if (!isAuthenticated.value || !isSteamBound.value) return result

    const req = serviceFriendRequest.value
    const nowMs = friendRequestNowMs.value
    for (const item of gameProviderViews.value) {
      const giftProvider = giftProviderMap.value.get(item.steam_id)
      if (!giftProvider || giftProvider.reason === 'unavailable') continue
      if (giftProvider.reason === 'target_is_provider') {
        result[item.steam_id] = {
          kind: 'days',
          label: '不可自赠',
          tone: 'warn',
          tooltip: '收礼账号不能同时作为服务账号',
        }
        continue
      }

      const displayName = item.nickname || item.steam_id
      const isPendingForProvider =
        req !== null &&
        req.status === 'pending' &&
        req.service_steam_id === item.steam_id &&
        (!req.expires_at || Date.parse(req.expires_at) > nowMs)

      if (giftProvider.reason === 'not_friend') {
        const blockedReason = friendRequestBlockedReasons.value[item.steam_id] ?? null
        if (friendRequestSendingId.value === item.steam_id) {
          result[item.steam_id] = {
            kind: 'sending',
            label: '发送中…',
            tone: 'muted',
            tooltip: '正在发送好友申请…',
          }
        } else if (isPendingForProvider) {
          const expiresText = formatGameDateTime(req.expires_at)
          result[item.steam_id] = {
            kind: 'sent',
            label: '已发送',
            tone: 'muted',
            tooltip: expiresText
              ? `好友申请已发送，请在 Steam 中通过（${expiresText} 前有效）`
              : '好友申请已发送，请在 Steam 中通过',
          }
        } else if (blockedReason === 'ignored' || blockedReason === 'blocked') {
          const friendCode = steamId64ToFriendCode(item.steam_id)
          const isCopied = copiedFriendCodeId.value === item.steam_id
          const codeHint = friendCode ? `好友代码 ${friendCode}` : '好友代码'
          result[item.steam_id] = {
            kind: 'copy-code',
            label: isCopied ? '已复制' : blockedReason === 'ignored' ? '手动添加' : '已被屏蔽',
            tone: isCopied ? 'ok' : 'warn',
            tooltip:
              blockedReason === 'ignored'
                ? `你曾在 Steam 忽略过「${displayName}」的好友邀请，点击复制${codeHint}并在 Steam 客户端手动添加`
                : `与「${displayName}」存在屏蔽关系，点击复制${codeHint}并在 Steam 客户端搜索解除屏蔽`,
          }
        } else {
          result[item.steam_id] = {
            kind: 'add',
            label: '添加好友',
            tone: 'muted',
            tooltip: `由「${displayName}」向你发送 Steam 好友申请`,
          }
        }
        continue
      }

      if (giftProvider.friendship_days !== null) {
        const days = giftProvider.friendship_days
        const required = giftProvider.required_friend_days
        if (giftProvider.reason === 'friendship_too_recent' && required > 0) {
          result[item.steam_id] = {
            kind: 'days',
            label: `好友 ${days}/${required} 天`,
            tone: 'warn',
            tooltip: `已成为好友 ${days} 天，需满 ${required} 天才可赠送`,
          }
        } else {
          result[item.steam_id] = {
            kind: 'days',
            label: `好友 ${days} 天`,
            tone: 'ok',
            tooltip:
              required > 0
                ? `已成为好友 ${days} 天（已满 ${required} 天，可赠送）`
                : `已成为好友 ${days} 天`,
          }
        }
        continue
      }

      if (giftProvider.reason === 'friend_since_unknown') {
        result[item.steam_id] = {
          kind: 'days',
          label: '时长未知',
          tone: giftProvider.eligible ? 'ok' : 'warn',
          tooltip: '已是好友，暂无法确认成为好友时间',
        }
      } else {
        result[item.steam_id] = {
          kind: 'days',
          label: '已是好友',
          tone: 'ok',
          tooltip: '已是好友，满足赠送条件',
        }
      }
    }
    return result
  })

  const settleProviders = computed(() =>
    isGamesTab.value ? gameProviderViews.value : providers.value,
  )
  const settleProviderId = computed(() =>
    isGamesTab.value
      ? (eligibilityProviderId.value ?? gameProviderViews.value[0]?.steam_id ?? null)
      : providerId.value,
  )
  const settleProviderStates = computed(() =>
    isGamesTab.value ? gameProviderStates.value : providerStates.value,
  )
  const settleProviderSubtitles = computed(() =>
    isGamesTab.value ? gameProviderSubtitles.value : undefined,
  )
  const settleProviderTooltips = computed(() =>
    isGamesTab.value ? gameProviderTooltips.value : undefined,
  )
  const settleProviderDisabled = computed(() =>
    isGamesTab.value ? gameProviderDisabled.value : undefined,
  )
  const settleProviderFriendActions = computed(() =>
    isGamesTab.value ? gameProviderFriendActions.value : undefined,
  )

  // 游戏模式下的应付价格与购买按钮状态（仅在进入游戏详情并选中具体购买项后生效）。
  const hasGameSelection = computed(
    () => isInOptionsView.value && Boolean(selectedGameOption.value),
  )
  const isGameQuoting = computed(() => gameQuoteStatus.value === 'loading')
  const requiresGameLiveQuote = computed(() => optionRequiresLiveQuote(selectedGameOption.value))
  const isGameBalanceBlocked = computed(
    () => hasGameSelection.value && isGameOptionBlocked.value,
  )
  const gameBalanceBlockedMessage = computed(() =>
    hasGameSelection.value ? gameOptionBlockMessage.value : '',
  )
  const isGameEligibilityBlocked = computed(
    () => isSteamBound.value && !eligibilityView.value.canPurchase,
  )
  const MAX_PENDING_ORDERS_PER_TYPE = 3
  const pendingAwardOrderCount = computed(() =>
    isAuthenticated.value
      ? awardOrders.value.filter((order) => order.status === 'pending_payment').length
      : 0,
  )
  const isAwardPendingLimitReached = computed(
    () => pendingAwardOrderCount.value >= MAX_PENDING_ORDERS_PER_TYPE,
  )
  const pendingGameOrderCount = computed(() =>
    isAuthenticated.value
      ? gameOrders.value.filter((order) => order.status === 'pending_payment').length
      : 0,
  )
  const isGamePendingLimitReached = computed(
    () => pendingGameOrderCount.value >= MAX_PENDING_ORDERS_PER_TYPE,
  )
  const selectedBlockingGameOrder = computed(() =>
    isAuthenticated.value && isSteamBound.value && selectedGameOption.value
      ? findBlockingGameOrder(gameOrders.value, selectedGameOption.value, boundSteamId.value)
      : null,
  )
  const isGameAlreadyOrdered = computed(
    () => hasGameSelection.value && Boolean(selectedBlockingGameOrder.value),
  )
  const isGameQuoteWaiting = computed(
    () =>
      requiresGameLiveQuote.value &&
      isSteamBound.value &&
      eligibilityView.value.canPurchase &&
      (isGameQuoting.value || gameQuoteStatus.value === 'error'),
  )
  const gameStatusHint = computed(() => {
    if (!hasGameSelection.value) return '进入游戏选择购买项后继续'
    if (isGameQuoting.value) return '正在按你的 Steam 库核算价格…'
    if (isGameBalanceBlocked.value) return gameBalanceBlockedMessage.value
    if (selectedBlockingGameOrder.value) {
      return blockingGameOrderMessage(selectedBlockingGameOrder.value)
    }
    if (isGamePendingLimitReached.value) {
      return '已经预定到上限'
    }
    if (gameQuoteStatus.value === 'error' && requiresGameLiveQuote.value) {
      return gameQuoteError.value || '核算捆绑包价格失败，请重试'
    }
    if (!isAuthenticated.value) return '登录后购买并赠送'
    if (isTargetLoading.value) return '正在读取绑定状态'
    if (accessState.value === 'error') return bindingError.value || '读取绑定状态失败，请重试'
    if (!isSteamBound.value) return '绑定 Steam 后购买并赠送'
    if (eligibilityView.value.loading) return eligibilityView.value.text
    if (isGameEligibilityBlocked.value) return eligibilityView.value.text
    return ''
  })
  const isGameBuyDisabled = computed(() => {
    if (
      !hasGameSelection.value ||
      isGameBalanceBlocked.value ||
      isGameAlreadyOrdered.value ||
      isGamePendingLimitReached.value ||
      isPurchaseSubmitting.value
    ) {
      return true
    }
    // 未登录 / 未绑定时按钮保持可点击，点击后走登录/绑定引导门禁。
    if (!isAuthenticated.value) return false
    if (isTargetLoading.value || accessState.value === 'error') return true
    if (!isSteamBound.value) return false
    return (
      eligibilityView.value.loading ||
      isGameEligibilityBlocked.value ||
      isGameQuoteWaiting.value
    )
  })
  const showGameRefreshEligibilityAction = computed(
    () => isGamesTab.value && isAuthenticated.value && isSteamBound.value,
  )
  const isGameEligibilityRefreshing = computed(
    () => eligibilityStatus.value === 'loading' || eligibilityProvidersStatus.value === 'loading',
  )
  // 应付价格（荣誉）与折扣系数/折后价（游戏）展示在收礼账号卡片里，与购买按钮放在一起。
  const listPriceAmountCents = computed(() =>
    pricing.value ? listPriceCents(selectedPoints.value, pricing.value) : 0,
  )
  const activeGameDisplayPrice = computed(() =>
    hasGameSelection.value ? effectiveGamePrice.value : null,
  )
  const selectedGamePayableText = computed(() => {
    if (!isGamesTab.value || !hasGameSelection.value || !activeGameDisplayPrice.value) return ''
    return gamePayablePriceText(activeGameDisplayPrice.value)
  })
  const effectiveGameDiscountRateBps = computed(
    () =>
      gamePricing.value?.rate_bps ??
      activeGameDisplayPrice.value?.discount_rate_bps ??
      null,
  )
  const gameDiscountRateLabel = computed(() =>
    isGamesTab.value ? formatGameDiscountRate(effectiveGameDiscountRateBps.value) : '',
  )
  const gameDiscountRateTooltip = computed(() => {
    if (!isGamesTab.value || !gameDiscountRateLabel.value) return ''
    return `按服务账号 Steam 最终下单价的 ${gameDiscountRateLabel.value} 结算（0.01 向下取整）`
  })
  const payablePriceText = computed(() => {
    if (isGamesTab.value) return ''
    if (selectedPoints.value <= 0 || !pricing.value) return '—'
    return formatCents(listPriceAmountCents.value, pricing.value.currency)
  })
  const priceAriaLabel = computed(() => {
    if (isGamesTab.value) {
      if (selectedGamePayableText.value) {
        return gameDiscountRateLabel.value
          ? `应付 ${selectedGamePayableText.value}，当前折扣 ${gameDiscountRateLabel.value}`
          : `应付 ${selectedGamePayableText.value}`
      }
      return gameDiscountRateLabel.value
        ? `当前折扣 ${gameDiscountRateLabel.value}`
        : '当前折扣'
    }
    if (selectedPoints.value <= 0 || !pricing.value) return '应付 —'
    return `应付 ${payablePriceText.value}`
  })
  const buyButtonLabel = computed(() => {
    if (isGamesTab.value) {
      return isPurchaseSubmitting.value ? '订购中…' : '订购'
    }
    return submitting.value ? '订购中…' : '订购'
  })
  const buyButtonTooltip = computed(() => {
    if (isGamesTab.value) {
      if (isGamePendingLimitReached.value) return '已经预定到上限'
      if (isGameBuyDisabled.value && gameStatusHint.value) {
        return `暂不可订购：${gameStatusHint.value}`
      }
      return gameStatusHint.value || '订购游戏'
    }
    if (submitting.value) return '正在提交订购…'
    if (isAwardPendingLimitReached.value) return '已经预定到上限'
    return cta.value.disabled ? `暂不可订购：${cta.value.label}` : '订购荣誉'
  })
  const isBuyButtonDisabled = computed(() => {
    if (isGamesTab.value) return isGameBuyDisabled.value
    return cta.value.disabled || !pricing.value || submitting.value || isAwardPendingLimitReached.value
  })
  const isBuyButtonBusy = computed(() =>
    isGamesTab.value ? isPurchaseSubmitting.value : submitting.value,
  )
  const activeNotice = computed(() => (isGamesTab.value ? gameNotice.value : notice.value))

  const isDialogOpen = computed(() => dialogStep.value !== 'closed')
  const activeDialogStep = computed<'confirm' | 'success'>(() =>
    dialogStep.value === 'success' ? 'success' : 'confirm',
  )

  function handleSelectSettleProvider(steamId: string): void {
    if (isGamesTab.value) {
      selectEligibilityProvider(steamId)
      return
    }
    selectProvider(steamId)
  }

  function handleBuyClick(): void {
    if (isBuyButtonDisabled.value) return
    if (isGamesTab.value) {
      void handleStartGamePurchase()
      return
    }
    void guardCheckout()
  }

  async function handleSelectGame(game: GameSummary): Promise<void> {
    if (inspectingAppId.value === game.app_id) return
    const page = await inspectGame(game)
    if (page) {
      selectedGame.value = game
    }
  }

  function handleExitOptions(): void {
    selectedGame.value = null
    exitOptionsView()
  }

  function handleSelectOption(option: GamePurchaseOption): void {
    selectGameOption(option)
  }

  function handleRetryQuote(): void {
    void runGameQuote(selectedGameOption.value, true)
  }

  function handleShowFeaturedGames(): void {
    selectedGame.value = null
    exitOptionsView()
    void loadFeatured()
  }

  function handleShopSearch(query: string): void {
    if (isStoreLinkInput(query)) {
      selectedGame.value = null
      void resolveGameUrl(query)
      return
    }
    selectedGame.value = null
    exitOptionsView()
    void searchShop(query)
  }

  function handleRecheckFeatures(): void {
    void featuresStore.load(true)
  }

  async function handleAddProviderFriend(steamId: string): Promise<void> {
    if (!isAuthenticated.value || !isSteamBound.value || !accessToken.value) return
    if (friendRequestSendingId.value) return

    const provider = giftProviderMap.value.get(steamId)
    const displayName = provider?.nickname || steamId
    const seq = ++friendRequestSequence
    friendRequestSendingId.value = steamId

    try {
      const row = await requestServiceAccountFriend(accessToken.value, steamId)
      if (seq !== friendRequestSequence) return
      friendRequestNowMs.value = Date.now()
      serviceFriendRequest.value = row
      setFriendRequestBlockedReason(steamId, null)
      scheduleFriendRequestExpiry(row)

      if (row.status === 'accepted') {
        showGameNotice('success', `已与「${displayName}」成为好友，正在更新好友天数…`)
        await refreshGiftProvider(steamId)
        if (eligibilityProviderId.value === steamId) {
          void loadEligibility(false)
        }
        return
      }

      showGameNotice('info', `已通过「${displayName}」发送好友申请，请在 Steam 中通过。`)
    } catch (caught) {
      if (seq !== friendRequestSequence) return
      if (caught instanceof ApiError && caught.status === 401) {
        handleGameUnauthorized()
        return
      }
      const blockReason = resolveFriendBlockReasonFromError(caught)
      if (blockReason) {
        setFriendRequestBlockedReason(steamId, blockReason)
        const friendCode = steamId64ToFriendCode(steamId)
        const codePart = friendCode ? `（${friendCode}）` : ''
        showGameNotice(
          'error',
          blockReason === 'ignored'
            ? `你曾在 Steam 忽略过「${displayName}」的好友邀请，请点击「手动添加」复制好友代码${codePart}在 Steam 客户端主动添加。`
            : `与「${displayName}」存在屏蔽关系，请点击「已被屏蔽」复制好友代码${codePart}在 Steam 客户端解除屏蔽。`,
          6000,
        )
        return
      }
      showGameNotice(
        'error',
        caught instanceof ApiError ? caught.message : '好友申请发送失败，请稍后重试。',
      )
    } finally {
      if (friendRequestSendingId.value === steamId) {
        friendRequestSendingId.value = null
      }
    }
  }

  async function handleCopyProviderFriendCode(steamId: string): Promise<void> {
    const provider = giftProviderMap.value.get(steamId)
    const displayName = provider?.nickname || steamId
    const friendCode = steamId64ToFriendCode(steamId) ?? steamId
    const blockReason = friendRequestBlockedReasons.value[steamId] ?? 'ignored'
    const copied = await copyTextToClipboard(friendCode)

    if (copied) {
      clearCopiedFriendCodeState()
      copiedFriendCodeId.value = steamId
      copiedFriendCodeTimer = setTimeout(() => {
        copiedFriendCodeTimer = null
        if (copiedFriendCodeId.value === steamId) {
          copiedFriendCodeId.value = null
        }
      }, 1800)
      showGameNotice(
        'success',
        blockReason === 'blocked'
          ? `已复制「${displayName}」的好友代码 ${friendCode}，请在 Steam 客户端「好友 → 添加好友」中搜索并解除屏蔽。`
          : `已复制「${displayName}」的好友代码 ${friendCode}，请在 Steam 客户端「好友 → 添加好友」中粘贴添加。`,
        6000,
      )
      return
    }

    showGameNotice(
      'info',
      blockReason === 'blocked'
        ? `「${displayName}」的好友代码为 ${friendCode}，请在 Steam 客户端「好友 → 添加好友」中搜索并解除屏蔽。`
        : `「${displayName}」的好友代码为 ${friendCode}，请在 Steam 客户端「好友 → 添加好友」中手动输入添加。`,
      6000,
    )
  }

  async function handleRefreshGameEligibility(): Promise<void> {
    if (!isAuthenticated.value || !isSteamBound.value) return
    const pendingServiceId =
      serviceFriendRequest.value?.status === 'pending'
        ? serviceFriendRequest.value.service_steam_id
        : null

    await loadEligibility(true)
    if (pendingServiceId && pendingServiceId !== eligibilityProviderId.value) {
      await refreshGiftProvider(pendingServiceId)
    }
    await loadServiceFriendRequest()
  }

  function handleClosePurchaseDialog(): void {
    if (isPurchaseSubmitting.value) return
    isPurchaseDialogOpen.value = false
    purchaseErrorMessage.value = ''
    lastCreatedGameOrder.value = null
  }

  async function handleStartGamePurchase(): Promise<void> {
    if (
      !hasGameSelection.value ||
      isGameBalanceBlocked.value ||
      isGameAlreadyOrdered.value ||
      isGamePendingLimitReached.value
    ) {
      return
    }

    const wasBound = isSteamBound.value
    const account = await identityGate.promptBind({ context: 'checkout' })
    if (!account || !isAuthenticated.value) return

    if (!wasBound || eligibilityStatus.value !== 'ready' || requiresBinding.value) {
      await loadEligibility(false)
    }
    if (!isAuthenticated.value || requiresBinding.value) return

    if (
      eligibilityStatus.value === 'ready' &&
      eligibilityData.value !== null &&
      !eligibilityData.value.eligible
    ) {
      return
    }

    purchaseErrorMessage.value = ''
    lastCreatedGameOrder.value = null
    isPurchaseDialogOpen.value = true
    void ensureFreshGameQuote(false)
  }

  async function handlePurchaseSubmit(dialogQuote: GameGiftQuote | null): Promise<void> {
    const option = selectedGameOption.value
    const game = selectedGame.value
    if ((!option && !game) || isPurchaseSubmitting.value) return

    isPurchaseSubmitting.value = true
    purchaseErrorMessage.value = ''

    const result = option
      ? await createGameOrder({
          appId:
            activeStorePage.value?.app_id ??
            option.parent_app_id ??
            option.target_app_id ??
            game?.app_id ??
            0,
          itemType: option.item_type,
          packageId: option.package_id,
          bundleId: option.bundle_id,
          targetAppId: option.target_app_id,
          optionName: option.name,
          quoteId: dialogQuote?.quote_id ?? gameQuote.value?.quote_id ?? null,
          providerSteamId: eligibilityProviderId.value,
        })
      : await createGameOrder(game!.app_id, eligibilityProviderId.value)
    isPurchaseSubmitting.value = false

    const fallbackTitle = option?.name || game?.name || '所选内容'

    if (result.ok) {
      lastCreatedGameOrder.value = result.order
      void reloadShop()
      if (activeStorePage.value) void refreshOptionsForProvider()
      const orderDisplayName = result.order.option_name || result.order.game_name || fallbackTitle
      showGameNotice(
        'success',
        `已提交游戏订购 #${result.order.id}「${orderDisplayName}」，请线下付款并等待管理员按序审批发货（可在账号中心随时撤单）。`,
        5600,
      )
      return
    }

    if (result.kind === 'unauthorized') {
      isPurchaseDialogOpen.value = false
      lastCreatedGameOrder.value = null
      handleGameUnauthorized()
      return
    }

    if (result.kind === 'forbidden') {
      isPurchaseDialogOpen.value = false
      lastCreatedGameOrder.value = null
      showGameNotice('info', '游戏出售服务暂未开放。')
      void featuresStore.load(true)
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

  function handleRequireAuth(): void {
    emit('require-auth')
  }

  function handleBindSteam(): void {
    emit('bind-steam')
  }

  function handleRetryBinding(): void {
    void bindingStore.load(true)
  }

  function handleRetryOffer(): void {
    void refreshOffer()
  }

  return {
    activeTab,
    isGamesTab,
    setActiveTab,
    showcase,
    showcaseError,
    offer,
    offerError,
    providers,
    catalog,
    selected,
    providerStates,
    awardStates,
    addableCount,
    providerId,
    accessState,
    bindingAccount,
    bindingError,
    selectedPoints,
    submitting,
    dialogError,
    confirmAwards,
    successAwards,
    lastOrder,
    notice,
    activeNotice,
    currentProvider,
    successText,
    successDetail,
    refresh,
    resumeAfterAuth,
    cancelPendingCheckout,
    guardCheckout,
    refreshOffer,
    selectProvider,
    toggleAward,
    selectAll,
    clearSelection,
    closeDialog,
    confirmOrder,
    initialErrorMessage,
    hasWorkspaceError,
    isSelectionLoading,
    isSettleLoading,
    isCatalogEmpty,
    isTargetLoading,
    payablePriceText,
    selectedGamePayableText,
    gameDiscountRateLabel,
    gameDiscountRateTooltip,
    priceAriaLabel,
    buyButtonLabel,
    buyButtonTooltip,
    isBuyButtonDisabled,
    isBuyButtonBusy,
    isDialogOpen,
    activeDialogStep,
    settleProviders,
    settleProviderId,
    settleProviderStates,
    settleProviderSubtitles,
    settleProviderTooltips,
    settleProviderDisabled,
    settleProviderFriendActions,
    showGameRefreshEligibilityAction,
    isGameEligibilityRefreshing,
    handleSelectSettleProvider,
    handleAddProviderFriend,
    handleCopyProviderFriendCode,
    handleRefreshGameEligibility,
    handleBuyClick,
    handleRequireAuth,
    handleBindSteam,
    handleRetryBinding,
    handleRetryOffer,
    // 游戏目录与弹层
    isAuthenticated,
    boundSteamId,
    selectedGame,
    activeStorePage,
    activeCoverUrl,
    storePageStatus,
    storePageError,
    inspectingAppId,
    isInOptionsView,
    selectedOptionKey,
    selectedGameOption,
    gameOrders,
    gameQuote,
    gameQuoteStatus,
    gameQuoteError,
    selectedGameProviderName,
    isPurchaseDialogOpen,
    isPurchaseSubmitting,
    purchaseErrorMessage,
    lastCreatedGameOrder,
    shopMode,
    shopQuery,
    shopItems,
    shopStatus,
    shopError,
    shouldShowShopPending,
    shouldShowShopClosed,
    retryShop,
    handleSelectGame,
    handleExitOptions,
    handleSelectOption,
    handleRetryQuote,
    handleShowFeaturedGames,
    handleShopSearch,
    handleRecheckFeatures,
    handleClosePurchaseDialog,
    handlePurchaseSubmit,
  }
}
