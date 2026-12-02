import { computed, onBeforeUnmount, onMounted, ref, toRef, useTemplateRef, watch } from 'vue'

import { ApiError } from '@/api/http'
import { fetchServiceFriendRequest, requestServiceAccountFriend } from '@/api/steam'
import { useCommunityAwards, type AwardNotice, type AwardNoticeType } from '@/composables/useCommunityAwards'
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
  SteamAccount,
} from '@/types/awards'
import type { GameSummary } from '@/types/games'
import type { GiftProvider } from '@/types/gifts'
import type { ServiceFriendRequest } from '@/types/steam'
import { formatCents, listPriceCents } from '@/utils/awards'
import {
  formatGameDateTime,
  gameDiscountText,
  gameOriginalPriceText,
  gamePriceText,
} from '@/utils/games'

import type { ProviderFriendAction } from '../AwardProviderRow/AwardProviderRow'

export type CommunityAwardsTab = 'awards' | 'games'

export interface GamePurchaseDialogHandle {
  reloadDetail: () => Promise<void>
}

export interface CommunityAwardsPageProps {
  /** 宿主传入的功能开关；false 时显示「社区荣誉暂未开放」 */
  enabled?: boolean
  /** 宿主已知的绑定状态；null 表示页面自己去 GET /steam/binding */
  bound?: boolean | null
  /** 宿主已有的绑定账号信息，避免重复请求 */
  steamAccount?: SteamAccount | null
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
    },
  )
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
    boundState,
    bindingAccount,
    bindingError,
    selectedPoints,
    pointDiff,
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
    resolveBinding,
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
    bound: toRef(props, 'bound'),
    steamAccount: toRef(props, 'steamAccount'),
    onRequireAuth: () => emit('require-auth'),
    onBindSteam: () => emit('bind-steam'),
    onOrderCreated: (order) => emit('order-created', order),
  })

  // 游戏赠送状态：按需加载，与社区荣誉共享工作台、服务账号列表与收礼账号条。
  const gameNotice = ref<AwardNotice | null>(null)
  let gameNoticeTimer: ReturnType<typeof setTimeout> | null = null
  const selectedGame = ref<GameSummary | null>(null)
  const isPurchaseDialogOpen = ref(false)
  const isPurchaseSubmitting = ref(false)
  const purchaseErrorMessage = ref('')
  const purchaseDialogRef = useTemplateRef<GamePurchaseDialogHandle>('purchaseDialogRef')
  const isFriendDialogOpen = ref(false)
  const serviceFriendRequest = ref<ServiceFriendRequest | null>(null)
  const friendRequestSendingId = ref<string | null>(null)
  const friendRequestNowMs = ref(Date.now())
  let friendRequestSequence = 0
  let friendRequestExpiryTimer: ReturnType<typeof setTimeout> | null = null
  let lastFocusRefreshAt = 0
  let hasRetriedRequiresBinding = false
  let gamesLoadTask: Promise<void> | null = null

  function showGameNotice(type: AwardNoticeType, text: string): void {
    if (gameNoticeTimer) clearTimeout(gameNoticeTimer)
    gameNotice.value = { type, text }
    gameNoticeTimer = setTimeout(() => {
      gameNotice.value = null
      gameNoticeTimer = null
    }, 4200)
  }

  function clearGameNotice(): void {
    if (gameNoticeTimer) clearTimeout(gameNoticeTimer)
    gameNoticeTimer = null
    gameNotice.value = null
  }

  function handleGameUnauthorized(): void {
    isFriendDialogOpen.value = false
    isPurchaseDialogOpen.value = false
    isPurchaseSubmitting.value = false
    identityGate.handleUnauthorized()
  }

  const { create: createGameOrder } = useGameOrders({
    onUnauthorized: handleGameUnauthorized,
  })

  const {
    mode: shopMode,
    query: shopQuery,
    items: shopItems,
    status: shopStatus,
    error: shopError,
    statusLine: shopStatusLine,
    loadFeatured,
    search: searchShop,
    retry: retryShop,
    reloadCurrent: reloadShop,
    reset: resetShop,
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
    error: eligibilityError,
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
  } = useGiftEligibility({ onUnauthorized: handleGameUnauthorized })

  const accessToken = computed(() => authStore.session?.accessToken ?? '')
  const isAuthenticated = computed(() => authStore.isAuthenticated)
  const isSteamBound = computed(() => bindingStore.status === 'bound')
  const bindingStatus = computed(() => bindingStore.status)
  const boundSteamId = computed(() => bindingStore.account?.steam_id ?? '')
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

  function clearServiceFriendRequest(): void {
    friendRequestSequence += 1
    clearFriendRequestExpiryTimer()
    serviceFriendRequest.value = null
    friendRequestSendingId.value = null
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

  function ensureGamesLoaded(): Promise<void> {
    if (!isGamesTab.value || !isAuthenticated.value) return Promise.resolve()
    if (gamesLoadTask) return gamesLoadTask

    gamesLoadTask = (async () => {
      if (featuresStore.status === 'idle' || featuresStore.status === 'error') {
        void featuresStore.load()
      }
      if (bindingStore.status === 'idle') {
        void bindingStore.load()
      }
      if (bindingStore.status === 'bound') {
        void loadEligibility(false)
        void loadServiceFriendRequest()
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

  function resetGamesState(): void {
    resetShop()
    clearEligibility()
    clearServiceFriendRequest()
    selectedGame.value = null
    isPurchaseDialogOpen.value = false
    isPurchaseSubmitting.value = false
    purchaseErrorMessage.value = ''
    isFriendDialogOpen.value = false
    clearGameNotice()
  }

  function setActiveTab(tab: CommunityAwardsTab): void {
    if (activeTab.value === tab) return
    activeTab.value = tab
    emit('tab-change', tab)
    if (tab === 'games') {
      void ensureGamesLoaded()
    }
  }

  onMounted(() => {
    void initialize()
    if (isGamesTab.value && isAuthenticated.value) {
      void ensureGamesLoaded()
    }
    window.addEventListener('focus', handleWindowFocusOrVisible)
    document.addEventListener('visibilitychange', handleWindowFocusOrVisible)
  })

  onBeforeUnmount(() => {
    window.removeEventListener('focus', handleWindowFocusOrVisible)
    document.removeEventListener('visibilitychange', handleWindowFocusOrVisible)
    clearFriendRequestExpiryTimer()
    if (gameNoticeTimer) {
      clearTimeout(gameNoticeTimer)
      gameNoticeTimer = null
    }
  })

  watch(
    () => props.enabled,
    (isEnabled) => {
      if (isEnabled) void initialize()
    },
  )

  watch(isAuthenticated, (authenticated) => {
    if (!authenticated) {
      resetGamesState()
      return
    }
    if (isGamesTab.value) {
      void ensureGamesLoaded()
    }
  })

  watch(
    () => bindingStore.status,
    (status, previousStatus) => {
      if (!isAuthenticated.value) return
      if (status === 'bound' && isGamesTab.value) {
        void loadEligibility(false)
        void loadServiceFriendRequest()
        return
      }
      if (status === 'unbound' && previousStatus !== 'unbound') {
        clearEligibility()
        clearServiceFriendRequest()
        if (isGamesTab.value) {
          void loadGiftProviders(false)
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
    if (!isGamesTab.value || state !== 'open' || !isAuthenticated.value) return
    if (shopStatus.value === 'idle') void loadFeatured()
    else if (shopStatus.value === 'ready') void reloadShop()
  })

  watch(eligibilityProviderId, () => {
    if (!isGamesTab.value || !isAuthenticated.value || shopStatus.value !== 'ready') return
    void reloadShop()
  })

  watch(shopItems, (items) => {
    if (!selectedGame.value) return
    const matched = items.find((item) => item.app_id === selectedGame.value?.app_id)
    if (matched) selectedGame.value = matched
  })

  // 身份/绑定未确定时，收礼账号只显示局部占位，不阻塞公开目录。
  const isIdentityPending = computed(
    () =>
      accessState.value !== 'anonymous' &&
      boundState.value === null &&
      !bindingError.value &&
      !offer.value,
  )
  // 面板各自的首次加载与错误：工作台外框始终保留，不整块替换。
  const isInitialLoading = computed(
    () =>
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
        isAuthenticated.value &&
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
    const isLoadingProviders = isAuthenticated.value && eligibilityProvidersStatus.value === 'loading'
    for (const item of gameProviderViews.value) {
      const giftProvider = giftProviderMap.value.get(item.steam_id)
      if (giftProvider) {
        if (giftProvider.balance_status === 'ready' && giftProvider.balance_formatted) {
          result[item.steam_id] = `可用余额 ${giftProvider.balance_formatted}`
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
        const status = giftProviderStatusLabel(giftProvider)
        const base = `${name}：${subtitle} · ${status}`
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
      result[item.steam_id] = giftProvider ? giftProvider.reason === 'unavailable' : false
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

      const displayName = item.nickname || item.steam_id
      const isPendingForProvider =
        req !== null &&
        req.status === 'pending' &&
        req.service_steam_id === item.steam_id &&
        (!req.expires_at || Date.parse(req.expires_at) > nowMs)

      if (giftProvider.reason === 'not_friend') {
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

  // 游戏模式下的应付价格与购买按钮状态。
  const isGameBalanceBlocked = computed(() => selectedGame.value?.purchasable === false)
  const gameBalanceBlockedMessage = computed(() => {
    if (!isGameBalanceBlocked.value) return ''
    return selectedGame.value?.purchase_block_reason === 'insufficient_balance'
      ? '服务账号余额不足'
      : '当前服务账号暂不可购买'
  })
  const isGameEligibilityBlocked = computed(
    () => isSteamBound.value && !eligibilityView.value.canPurchase,
  )
  const gameStatusHint = computed(() => {
    if (!selectedGame.value) return '选择一款游戏后继续'
    if (isGameBalanceBlocked.value) return gameBalanceBlockedMessage.value
    if (isTargetLoading.value) return '正在读取绑定状态'
    if (bindingError.value) return bindingError.value
    if (!isSteamBound.value) return '绑定 Steam 后才能赠送'
    if (eligibilityView.value.loading) return eligibilityView.value.text
    if (isGameEligibilityBlocked.value) return eligibilityView.value.text
    return ''
  })
  const isGameBuyDisabled = computed(
    () =>
      !selectedGame.value ||
      !isSteamBound.value ||
      isTargetLoading.value ||
      eligibilityView.value.loading ||
      isGameEligibilityBlocked.value ||
      isGameBalanceBlocked.value ||
      isPurchaseSubmitting.value,
  )
  const showGameAddFriendAction = computed(
    () =>
      isGamesTab.value &&
      isAuthenticated.value &&
      isSteamBound.value &&
      eligibilityView.value.showAddFriend,
  )
  const showGameRefreshEligibilityAction = computed(
    () => isGamesTab.value && isAuthenticated.value && isSteamBound.value,
  )
  const isGameEligibilityRefreshing = computed(
    () => eligibilityStatus.value === 'loading' || eligibilityProvidersStatus.value === 'loading',
  )
  const settleStatusHint = computed<string | undefined>(() => {
    if (!isGamesTab.value) return undefined
    if (isGameBalanceBlocked.value) return gameBalanceBlockedMessage.value
    return ''
  })

  // 应付价格移到收礼账号卡片里，与购买按钮放在一起。
  const listPriceAmountCents = computed(() =>
    pricing.value ? listPriceCents(selectedPoints.value, pricing.value) : 0,
  )
  const isFreeDiscounted = computed(
    () => !isGamesTab.value && Boolean(pricing.value?.free_mode) && selectedPoints.value > 0,
  )
  const originalPriceText = computed(() => {
    if (isGamesTab.value) {
      return gameOriginalPriceText(selectedGame.value?.price ?? null)
    }
    return pricing.value ? formatCents(listPriceAmountCents.value, pricing.value.currency) : ''
  })
  const payablePriceText = computed(() => {
    if (isGamesTab.value) {
      return selectedGame.value ? gamePriceText(selectedGame.value.price) : '—'
    }
    if (selectedPoints.value <= 0 || !pricing.value) return '—'
    return formatCents(listPriceAmountCents.value, pricing.value.currency)
  })
  const gameDiscountBadgeText = computed(() =>
    isGamesTab.value ? gameDiscountText(selectedGame.value?.price ?? null) : '',
  )
  const priceAriaLabel = computed(() => {
    if (isGamesTab.value) {
      return `应付 ${payablePriceText.value}`
    }
    if (selectedPoints.value <= 0 || !pricing.value) return '应付 —'
    if (isFreeDiscounted.value) {
      return `应付：原价 ${formatCents(listPriceAmountCents.value, pricing.value.currency)}，测试期免费`
    }
    return `应付 ${payablePriceText.value}`
  })
  const buyButtonLabel = computed(() => {
    if (isGamesTab.value) {
      return isPurchaseSubmitting.value ? '处理中…' : '购买'
    }
    return '购买'
  })
  const buyButtonTooltip = computed(() => {
    if (isGamesTab.value) {
      return isGameBuyDisabled.value && gameStatusHint.value
        ? `暂不可购买：${gameStatusHint.value}`
        : '购买并赠送'
    }
    return cta.value.disabled ? `暂不可购买：${cta.value.label}` : '购买荣誉'
  })
  const isBuyButtonDisabled = computed(() => {
    if (isGamesTab.value) return isGameBuyDisabled.value
    return cta.value.disabled || !pricing.value
  })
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
    if (isGamesTab.value) {
      void handleStartGamePurchase()
      return
    }
    void guardCheckout()
  }

  function handleSelectGame(game: GameSummary): void {
    selectedGame.value = game
  }

  function handleShowFeaturedGames(): void {
    void loadFeatured()
  }

  function handleShopSearch(query: string): void {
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

  function handleOpenFriendDialog(): void {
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
    bindingStore.setBound(account)
    if (eligibilityStatus.value !== 'ready') void loadEligibility(false)
    void loadServiceFriendRequest()
  }

  function handleFriendDialogConflict(): void {
    void bindingStore.load(true)
  }

  function handleFriendDialogRecheck(): void {
    if (isSteamBound.value) {
      void handleRefreshGameEligibility()
      return
    }
    void bindingStore.load(true)
  }

  function handleClosePurchaseDialog(): void {
    if (isPurchaseSubmitting.value) return
    isPurchaseDialogOpen.value = false
    purchaseErrorMessage.value = ''
  }

  async function handleStartGamePurchase(): Promise<void> {
    const game = selectedGame.value
    if (!game || game.purchasable === false) return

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
      showGameNotice(
        'success',
        `已下单「${result.order.game_name || game.name}」，请在 15 分钟内完成支付。`,
      )
      void reloadShop()
      return
    }

    if (result.kind === 'unauthorized') {
      isPurchaseDialogOpen.value = false
      handleGameUnauthorized()
      return
    }

    if (result.kind === 'forbidden') {
      isPurchaseDialogOpen.value = false
      showGameNotice('info', '游戏出售服务暂未开放。')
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
    showGameNotice('info', '游戏出售服务暂未开放。')
    void featuresStore.load(true)
  }

  function handleRequireAuth(): void {
    emit('require-auth')
  }

  function handleBindSteam(): void {
    emit('bind-steam')
  }

  function handleRetryBinding(): void {
    void resolveBinding()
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
    pointDiff,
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
    isFreeDiscounted,
    originalPriceText,
    payablePriceText,
    gameDiscountBadgeText,
    priceAriaLabel,
    buyButtonLabel,
    buyButtonTooltip,
    isBuyButtonDisabled,
    isDialogOpen,
    activeDialogStep,
    settleProviders,
    settleProviderId,
    settleProviderStates,
    settleProviderSubtitles,
    settleProviderTooltips,
    settleProviderDisabled,
    settleProviderFriendActions,
    settleStatusHint,
    showGameAddFriendAction,
    showGameRefreshEligibilityAction,
    isGameEligibilityRefreshing,
    handleSelectSettleProvider,
    handleAddProviderFriend,
    handleRefreshGameEligibility,
    handleBuyClick,
    handleRequireAuth,
    handleBindSteam,
    handleRetryBinding,
    handleRetryOffer,
    // 游戏目录与弹层
    isAuthenticated,
    accessToken,
    bindingStatus,
    boundSteamId,
    selectedGame,
    selectedGameProviderName,
    eligibilityData,
    eligibilityStatus,
    eligibilityError,
    eligibilityProviderId,
    isPurchaseDialogOpen,
    isPurchaseSubmitting,
    purchaseErrorMessage,
    isFriendDialogOpen,
    shopMode,
    shopQuery,
    shopItems,
    shopStatus,
    shopError,
    shopStatusLine,
    shouldShowShopPending,
    shouldShowShopClosed,
    retryShop,
    handleSelectGame,
    handleShowFeaturedGames,
    handleShopSearch,
    handleRecheckFeatures,
    handleOpenFriendDialog,
    handleCloseFriendDialog,
    handleFriendDialogBound,
    handleFriendDialogConflict,
    handleFriendDialogRecheck,
    handleClosePurchaseDialog,
    handlePurchaseSubmit,
    handlePurchaseForbidden,
    handleGameUnauthorized,
  }
}
