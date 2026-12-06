import { computed, nextTick, onBeforeUnmount, ref, watch, type Ref } from 'vue'

import {
  createAwardOrder,
  fetchAwardOffer,
  fetchAwardOrder,
  fetchAwardShowcase,
} from '@/api/awards'
import { ApiError } from '@/api/http'
import { useBackoffPolling } from '@/framework/useBackoffPolling'
import { useAlipayPaymentStore } from '@/stores/alipayPayment'
import { useAwardAssetsStore } from '@/stores/awardAssets'
import { useAuthStore } from '@/stores/auth'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type {
  Award,
  AwardAccessState,
  AwardAvailability,
  AwardCatalogItem,
  AwardDialogStep,
  AwardOffer,
  AwardOrder,
  AwardPricingView,
  AwardProviderView,
  AwardShowcase,
  ProviderDotState,
} from '@/types/awards'
import type { SteamAccount } from '@/types/steam'
import {
  awardAvailability,
  checkoutCta,
  formatPoints,
  orderErrorText,
  pickAffordableAwards,
  providerHardBlocked,
  type CheckoutCta,
} from '@/utils/awards'

export type AwardNoticeType = 'success' | 'error' | 'info'

export interface AwardNotice {
  type: AwardNoticeType
  text: string
}

interface UseCommunityAwardsOptions {
  enabled: Ref<boolean>
  bound: Ref<boolean | null>
  steamAccount: Ref<SteamAccount | null>
  onRequireAuth: () => void
  onBindSteam?: () => void
  onOrderCreated?: (order: AwardOrder) => void
}

const PENDING_STORAGE_KEY = 'steamnest.awards.pendingCheckout'
const PENDING_SELECTION_KEY = 'steamnest.awards.pendingSelection'
const EMPTY_IDS: ReadonlySet<string> = new Set()

function catalogOf(offer: AwardOffer): AwardCatalogItem[] {
  if (Array.isArray(offer.award_catalog) && offer.award_catalog.length > 0) {
    return offer.award_catalog.map((award) => ({ ...award, obtained: Boolean(award.obtained) }))
  }
  return (offer.awards ?? []).map((award) => ({ ...award, obtained: false }))
}

export function useCommunityAwards(options: UseCommunityAwardsOptions) {
  const auth = useAuthStore()
  const assets = useAwardAssetsStore()
  const steamBinding = useSteamBindingStore()
  const token = computed(() => auth.session?.accessToken ?? null)

  const showcase = ref<AwardShowcase | null>(null)
  const showcaseLoading = ref(false)
  const showcaseError = ref('')

  const offer = ref<AwardOffer | null>(null)
  const offerLoading = ref(false)
  const offerError = ref('')

  // offer 到达时后端已写入用户头像与名称：刷新清单，顶部账号入口复用同一份内容。
  watch(
    () => offer.value?.target?.steam_id ?? '',
    (steamId) => {
      if (steamId) void assets.refreshAvatars()
    },
  )

  const boundState = ref<boolean | null>(options.bound.value)
  const bindingAccount = ref<SteamAccount | null>(options.steamAccount.value)
  const bindingLoading = ref(false)
  const bindingError = ref('')

  const selected = ref<Set<string>>(new Set())
  const providerId = ref<string | null>(null)
  const submitting = ref(false)

  const dialogStep = ref<AwardDialogStep>('closed')
  const dialogError = ref('')
  const confirmAwards = ref<Award[]>([])
  const successAwards = ref<Award[]>([])
  const lastOrder = ref<AwardOrder | null>(null)

  const notice = ref<AwardNotice | null>(null)
  const pendingCheckout = ref(false)

  let disposed = false
  let started = false
  let lastFocused: HTMLElement | null = null
  let restoredSelection: Set<string> | null = null
  let selectionInitialized = false
  let selectionTouched = false
  let resumePromise: Promise<void> | null = null
  let orderPollSeq = 0
  let pollingOrderId: number | null = null
  let orderPollErrorCount = 0

  const ORDER_POLL_BACKOFF_MS = [1200, 2000, 3000, 4500] as const

  const orderPoller = useBackoffPolling({
    delays: ORDER_POLL_BACKOFF_MS,
    shouldContinue: () => !disposed && pollingOrderId !== null && Boolean(token.value),
    onTick: async () => {
      const orderId = pollingOrderId
      const mySeq = orderPollSeq
      const currentToken = token.value
      if (disposed || orderId === null || !currentToken) {
        stopOrderPolling()
        return
      }
      try {
        const latest = await fetchAwardOrder(currentToken, orderId)
        if (disposed || mySeq !== orderPollSeq) return
        orderPollErrorCount = 0
        lastOrder.value = latest
        if ((latest.status === 'paid' && !latest.error) || latest.status === 'delivering') {
          return
        }
        stopOrderPolling()
        if (latest.status === 'paid' && latest.error) {
          setNotice('info', orderErrorText(latest.error))
          await refreshOffer({ silent: true })
          return
        }
        applyOrderStatusNotice(latest)
        await refreshOffer({ silent: true })
      } catch (error) {
        if (disposed || mySeq !== orderPollSeq) return
        if (handleUnauthorized(error)) {
          stopOrderPolling()
          return
        }
        orderPollErrorCount += 1
        if (orderPollErrorCount >= 8) stopOrderPolling()
      }
    },
  })

  function stopOrderPolling(): void {
    orderPollSeq += 1
    pollingOrderId = null
    orderPollErrorCount = 0
    orderPoller.stop()
  }

  onBeforeUnmount(() => {
    disposed = true
    stopOrderPolling()
  })

  watch(
    () => options.steamAccount.value,
    (value) => {
      if (value) bindingAccount.value = value
    },
  )

  watch(
    () => options.bound.value,
    (value, previous) => {
      if (value === null) return
      if (value === false && previous !== false) {
        // 从已绑定变为未绑定：清个人化数据，回到无“已获得”的公开视图。
        resetPersonalState(false)
        boundState.value = false
        return
      }
      boundState.value = value
    },
  )

  const accessState = computed<AwardAccessState>(() => {
    if (!token.value) return 'anonymous'
    return boundState.value === true ? 'ready' : 'unbound'
  })

  const identityReady = computed(() => accessState.value === 'ready')

  const providers = computed<AwardProviderView[]>(() => {
    if (offer.value) {
      return offer.value.providers.map((provider) => ({
        ...provider,
        reserved_points: provider.reserved_points ?? null,
        personalized: true,
      }))
    }
    return (showcase.value?.providers ?? []).map((provider) => ({
      ...provider,
      reserved_points: null,
      personalized: false,
      giftable_reactionids: null,
      gifted_reactionids: null,
    }))
  })

  const pricing = computed<AwardPricingView | null>(() => {
    if (offer.value) {
      return {
        currency: offer.value.currency,
        price_cents_per_1000_points: offer.value.price_cents_per_1000_points,
      }
    }
    if (showcase.value) {
      const source = showcase.value.pricing
      return {
        currency: source.currency,
        price_cents_per_1000_points: source.price_cents_per_1000_points,
      }
    }
    return null
  })

  const catalog = computed<AwardCatalogItem[]>(() => {
    if (offer.value) return catalogOf(offer.value)
    if (showcase.value) {
      return showcase.value.award_catalog.map((award) => ({ ...award, obtained: false }))
    }
    return []
  })
  const available = computed(() => catalog.value.filter((award) => !award.obtained))
  const availableById = computed(() => {
    const map = new Map<string, AwardCatalogItem>()
    for (const award of available.value) {
      map.set(award.reactionid, award)
    }
    return map
  })
  const selectedSummary = computed(() => {
    const items: AwardCatalogItem[] = []
    let points = 0
    const byId = availableById.value
    for (const id of selected.value) {
      const award = byId.get(id)
      if (!award) continue
      items.push(award)
      points += award.points_cost
    }
    return { items, points }
  })
  const selectedAwards = computed(() => selectedSummary.value.items)
  const selectedPoints = computed(() => selectedSummary.value.points)

  const currentProvider = computed<AwardProviderView | null>(
    () => providers.value.find((provider) => provider.steam_id === providerId.value) ?? null,
  )

  const providerBlocked = computed(() => {
    const provider = currentProvider.value
    if (!provider) return true
    return providerHardBlocked(provider)
  })

  const providerPoints = computed(() =>
    currentProvider.value?.available_points != null
      ? Number(currentProvider.value.available_points) || 0
      : 0,
  )

  /** 当前服务账号 + 收礼人下，后端记录的已赠送集合。 */
  const giftedIds = computed<ReadonlySet<string>>(() => {
    const provider = currentProvider.value
    if (!provider?.gifted_reactionids) return EMPTY_IDS
    return new Set(provider.gifted_reactionids)
  })

  /**
   * 当前服务账号的可赠送集合。
   * - 有 offer：完全使用后端 giftable_reactionids。
   * - 无 offer（公开目录/未登录）：没有收礼人，只按公开点数和目录做预算预览，
   *   不推断任何“已获得/已赠送”。
   */
  const giftableIds = computed<ReadonlySet<string>>(() => {
    const provider = currentProvider.value
    if (!provider) return EMPTY_IDS
    if (provider.giftable_reactionids !== null) {
      return new Set(provider.giftable_reactionids)
    }
    if (providerHardBlocked(provider) || provider.available_points === null) {
      return EMPTY_IDS
    }
    const budget = provider.available_points
    return new Set(
      available.value
        .filter((award) => award.points_cost <= budget)
        .map((award) => award.reactionid),
    )
  })

  const dotPending = computed(
    () => accessState.value === 'ready' && offerLoading.value && !offer.value,
  )

  /** 剩余点数用于卡片动态禁用；没有服务账号时不设预算。 */
  const remainingBudget = computed<number | null>(() =>
    currentProvider.value ? providerPoints.value - selectedPoints.value : null,
  )

  const providerStates = computed<Record<string, ProviderDotState>>(() => {
    const states: Record<string, ProviderDotState> = {}
    const hasOffer = offer.value !== null

    for (const provider of providers.value) {
      if (dotPending.value) {
        states[provider.steam_id] = 'pending'
        continue
      }
      if (!hasOffer) {
        states[provider.steam_id] = 'unknown'
        continue
      }
      const giftable = provider.giftable_reactionids ?? []
      states[provider.steam_id] =
        giftable.length > 0 && !providerHardBlocked(provider)
          ? 'available'
          : 'unavailable'
    }
    return states
  })

  /** 单次遍历融合计算卡片状态与可选/可加计数，避免每次勾选重复遍历全量字典。 */
  const awardDerivation = computed(() => {
    const states: Record<string, AwardAvailability> = {}
    let selectable = 0
    let addable = 0
    const provider = currentProvider.value
    const sel = selected.value
    const gifted = giftedIds.value
    const giftable = giftableIds.value
    const remaining = remainingBudget.value

    for (const award of catalog.value) {
      const state = awardAvailability({
        award,
        provider,
        selected: sel,
        giftedIds: gifted,
        giftableIds: giftable,
        remaining,
      })
      states[award.reactionid] = state
      if (state === 'enabled') {
        selectable += 1
        if (!sel.has(award.reactionid)) addable += 1
      }
    }
    return { states, selectable, addable }
  })
  const awardStates = computed(() => awardDerivation.value.states)
  const addableCount = computed(() => awardDerivation.value.addable)

  const selectionValid = computed(() => {
    if (providers.value.length === 0) return false
    if (!currentProvider.value || providerBlocked.value) return false
    if (selectedPoints.value <= 0) return false
    if (providerPoints.value < selectedPoints.value) return false
    const giftable = giftableIds.value
    for (const reactionid of selected.value) {
      if (!giftable.has(reactionid)) return false
    }
    return true
  })

  const identityPending = computed(
    () => Boolean(token.value) && boundState.value === null && !bindingError.value,
  )

  const cta = computed<CheckoutCta>(() => {
    if (identityPending.value && !offer.value) {
      return { label: '正在读取…', disabled: true, tone: 'data' }
    }
    // 已绑定但个人化 offer 还没就绪：不要显示一个点了没反应的“送出荣誉”。
    if (accessState.value === 'ready' && !offer.value) {
      if (offerLoading.value) {
        return { label: '正在读取…', disabled: true, tone: 'data' }
      }
      if (offerError.value) {
        return { label: '读取失败', disabled: true, tone: 'data' }
      }
    }
    return checkoutCta({
      access: accessState.value,
      providersCount: providers.value.length,
      hasProvider: currentProvider.value !== null,
      providerBlocked: providerBlocked.value,
      selectedPoints: selectedPoints.value,
      providerPoints: providerPoints.value,
      hasOffer: offer.value !== null,
    })
  })

  function setNotice(type: AwardNoticeType, text: string): void {
    notice.value = { type, text }
  }

  function clearNotice(): void {
    notice.value = null
  }

  function errorMessage(error: unknown): string {
    return error instanceof ApiError ? error.message : '请求失败，请稍后重试。'
  }

  function persistPendingCheckout(): void {
    try {
      sessionStorage.setItem(PENDING_STORAGE_KEY, '1')
      sessionStorage.setItem(PENDING_SELECTION_KEY, JSON.stringify([...selected.value]))
    } catch {
      // 隐私模式或存储配额失败时只保留内存状态。
    }
  }

  function restorePendingCheckout(): void {
    try {
      if (sessionStorage.getItem(PENDING_STORAGE_KEY) === '1') {
        pendingCheckout.value = true
      }
      const raw = sessionStorage.getItem(PENDING_SELECTION_KEY)
      if (raw) {
        const ids: unknown = JSON.parse(raw)
        if (Array.isArray(ids)) {
          restoredSelection = new Set(ids.filter((id): id is string => typeof id === 'string'))
          selectionTouched = true
        }
      }
      sessionStorage.removeItem(PENDING_STORAGE_KEY)
      sessionStorage.removeItem(PENDING_SELECTION_KEY)
    } catch {
      // 忽略不可用的 sessionStorage。
    }
  }

  function clearPendingStorage(): void {
    try {
      sessionStorage.removeItem(PENDING_STORAGE_KEY)
      sessionStorage.removeItem(PENDING_SELECTION_KEY)
    } catch {
      // 忽略不可用的 sessionStorage。
    }
  }

  /** 用户主动关闭登录遮罩：放弃本次下单意图，避免下次登录自动弹确认。 */
  function cancelPendingCheckout(): void {
    pendingCheckout.value = false
    clearPendingStorage()
  }

  /** 剪掉当前账号不可赠送的已选项；用户主动切换账号时提示一次。 */
  function pruneSelection(notify: boolean): void {
    if (selected.value.size === 0 || catalog.value.length === 0) return
    const preferred = new Set(selected.value)
    const kept = pickAffordableAwards(
      catalog.value,
      giftableIds.value,
      currentProvider.value?.available_points ?? null,
      preferred,
    )
    const removed = preferred.size - kept.size
    if (removed <= 0) return
    selected.value = kept
    if (notify) setNotice('info', `已移除 ${removed} 项当前账号不可赠送的荣誉`)
  }

  function seedSelection(): void {
    if (restoredSelection) {
      const availableIds = new Set(available.value.map((award) => award.reactionid))
      selected.value = new Set([...restoredSelection].filter((id) => availableIds.has(id)))
      restoredSelection = null
      selectionInitialized = true
      pruneSelection(false)
      return
    }
    if (!selectionInitialized || !selectionTouched) {
      // 默认预选：按目录顺序贪心装填当前服务账号真正可赠送的集合。
      selected.value = pickAffordableAwards(
        catalog.value,
        giftableIds.value,
        currentProvider.value?.available_points ?? null,
      )
      selectionInitialized = true
      return
    }
    selectionInitialized = true
    pruneSelection(false)
  }

  function syncProviderSelection(): void {
    const list = providers.value
    const previous = list.find((provider) => provider.steam_id === providerId.value)
    const fallback =
      (previous && !providerHardBlocked(previous) ? previous : null) ??
      list.find((provider) => provider.selectable && !providerHardBlocked(provider)) ??
      list.find((provider) => !providerHardBlocked(provider)) ??
      null
    providerId.value = fallback?.steam_id ?? null
  }

  /**
   * 401 / 登出：清个人状态，保留公开目录与选择，不弹登录。
   */
  function resetPersonalState(notify: boolean): void {
    const hadPersonal =
      offer.value !== null ||
      bindingAccount.value !== null ||
      boundState.value !== null

    offer.value = null
    offerError.value = ''
    bindingAccount.value = null
    bindingError.value = ''
    boundState.value = null
    providerId.value = null
    if (dialogStep.value !== 'closed') {
      dialogStep.value = 'closed'
      dialogError.value = ''
    }

    const publicIds = new Set(
      (showcase.value?.award_catalog ?? []).map((award) => award.reactionid),
    )
    if (publicIds.size > 0) {
      selected.value = new Set([...selected.value].filter((id) => publicIds.has(id)))
    } else {
      selected.value = new Set()
      selectionInitialized = false
    }
    syncProviderSelection()
    // 回到公开视图后按公开点数重新剪枝，避免保留当前账号买不起的已选项。
    pruneSelection(false)

    if (notify && hadPersonal) setNotice('info', '登录状态已失效')
  }

  function handleUnauthorized(error: unknown): boolean {
    if (error instanceof ApiError && error.status === 401) {
      auth.clearSession()
      resetPersonalState(true)
      return true
    }
    return false
  }

  async function loadShowcase(params: { silent?: boolean } = {}): Promise<void> {
    if (!options.enabled.value || showcaseLoading.value) return
    const silent = params.silent ?? false
    showcaseLoading.value = true
    if (!silent) showcaseError.value = ''

    try {
      const data = await fetchAwardShowcase()
      if (disposed) return
      showcase.value = data
      showcaseError.value = ''
      if (!offer.value) {
        syncProviderSelection()
        seedSelection()
      }
    } catch (error) {
      if (disposed) return
      if (handleUnauthorized(error)) return
      showcaseError.value = errorMessage(error)
    } finally {
      if (!disposed) showcaseLoading.value = false
    }
  }

  /**
   * 复用唯一的 `useSteamBindingStore`（自带并发合并），彻底消除冷启动重复 GET /steam/binding。
   */
  async function resolveBinding(): Promise<void> {
    if (!token.value) {
      boundState.value = null
      bindingAccount.value = null
      bindingError.value = ''
      return
    }
    if (options.steamAccount.value) bindingAccount.value = options.steamAccount.value

    if (options.bound.value === false) {
      boundState.value = false
      bindingError.value = ''
      return
    }
    if (options.bound.value === true && bindingAccount.value) {
      boundState.value = true
      bindingError.value = ''
      return
    }
    if (options.bound.value === true) {
      boundState.value = true
    }

    bindingLoading.value = true
    bindingError.value = ''
    try {
      // 等待启动期 /auth/me（已顺带返回 steam_account）或共享 steamBinding.load() 完成。
      if (!auth.restored) {
        await auth.restore()
        if (disposed || !token.value) return
      }
      if (steamBinding.status === 'idle' || steamBinding.status === 'error') {
        await steamBinding.load()
      } else if (steamBinding.status === 'loading') {
        await steamBinding.load()
      }
      if (disposed) return

      if (steamBinding.status === 'bound') {
        boundState.value = true
        bindingAccount.value = steamBinding.account
        bindingError.value = ''
      } else if (steamBinding.status === 'unbound') {
        boundState.value = false
        bindingAccount.value = null
        bindingError.value = ''
      } else if (options.bound.value === true) {
        boundState.value = true
        bindingError.value = ''
      } else {
        boundState.value = null
        bindingError.value = steamBinding.error || '读取绑定状态失败，请稍后重试。'
      }
    } finally {
      if (!disposed) bindingLoading.value = false
    }
  }

  async function initialize(): Promise<void> {
    if (started || disposed) return
    if (!options.enabled.value) return
    started = true

    restorePendingCheckout()

    // 公开目录与绑定状态互不依赖：并行发起；个人 offer 只等绑定结果。
    const showcaseTask = loadShowcase()

    if (!token.value) {
      boundState.value = null
      await showcaseTask
      return
    }

    await resolveBinding()
    if (disposed) return

    if (boundState.value === true) {
      await refreshOffer({ silent: true })
      if (disposed) return
      if (pendingCheckout.value && selectionValid.value && offer.value && currentProvider.value) {
        pendingCheckout.value = false
        void confirmOrder()
      }
    } else if (boundState.value === false && pendingCheckout.value) {
      persistPendingCheckout()
      options.onBindSteam?.()
    }

    // 目录可能在 offer 之后返回；由面板各自处理，不把它重新排到关键路径。
    void showcaseTask
  }

  /** 宿主登录/绑定成功后调用：重新确认绑定，必要时拉 offer，并恢复下单意图。 */
  function resumeAfterAuth(): Promise<void> {
    if (!options.enabled.value || !token.value) return Promise.resolve()
    // 登录态 watch、LoginDialog 的 success、宿主显式调用可能同时触发，
    // 这里合并成一次，避免重复请求绑定/offer。
    if (resumePromise) return resumePromise

    resumePromise = (async () => {
      await resolveBinding()
      if (disposed) return

      if (boundState.value !== true) {
        if (boundState.value === false && pendingCheckout.value) {
          persistPendingCheckout()
          options.onBindSteam?.()
        }
        return
      }

      if (!offer.value) {
        await refreshOffer({ silent: true })
        if (disposed) return
      }

      if (
        pendingCheckout.value &&
        selectionValid.value &&
        offer.value &&
        currentProvider.value
      ) {
        pendingCheckout.value = false
        void confirmOrder()
      }
    })().finally(() => {
      resumePromise = null
    })

    return resumePromise
  }

  async function refreshOffer(params: { silent?: boolean } = {}): Promise<void> {
    if (!options.enabled.value) return
    if (!token.value) return
    if (boundState.value !== true) return
    if (offerLoading.value) return

    const silent = params.silent ?? false
    const wasSuccess = dialogStep.value === 'success'

    if (!silent) clearNotice()
    offerLoading.value = true
    offerError.value = ''

    try {
      const data = await fetchAwardOffer(token.value)
      if (disposed) return

      offer.value = data
      offerError.value = ''
      syncProviderSelection()
      seedSelection()
    } catch (error) {
      if (disposed) return
      if (handleUnauthorized(error)) return

      const message = errorMessage(error)
      if (silent && wasSuccess) {
        setNotice('error', message)
        return
      }
      // 保留公开目录与选择；个人化区域就地显示错误并给一次重试。
      offerError.value = message
    } finally {
      if (!disposed) offerLoading.value = false
    }
  }

  async function refresh(): Promise<void> {
    if (!options.enabled.value || showcaseLoading.value || offerLoading.value) return
    if (accessState.value === 'ready') {
      await Promise.all([refreshOffer({ silent: true }), loadShowcase({ silent: true })])
    } else {
      await loadShowcase()
    }
  }

  function selectProvider(steamId: string): void {
    const provider = providers.value.find((item) => item.steam_id === steamId)
    if (!provider || providerHardBlocked(provider)) return
    if (provider.steam_id === providerId.value) return
    providerId.value = provider.steam_id
    // 用户主动换账号后，选择不再视为“默认预选”，后续刷新只剪枝、不自动补选。
    selectionTouched = true
    pruneSelection(true)
  }

  function toggleAward(reactionid: string): void {
    if (awardStates.value[reactionid] !== 'enabled') return
    selectionTouched = true
    const next = new Set(selected.value)
    if (next.has(reactionid)) next.delete(reactionid)
    else next.add(reactionid)
    selected.value = next
  }

  function selectAll(): void {
    selectionTouched = true
    // 从空预算开始按目录顺序贪心装填：跳过已获得、已赠送与装不下的，继续尝试更便宜的。
    selected.value = pickAffordableAwards(
      catalog.value,
      giftableIds.value,
      currentProvider.value?.available_points ?? null,
    )
  }

  function clearSelection(): void {
    selectionTouched = true
    selected.value = new Set()
  }

  function restoreFocus(): void {
    const target = lastFocused
    lastFocused = null
    void nextTick(() => {
      if (target?.isConnected) target.focus()
    })
  }

  function openConfirm(): void {
    if (!selectionValid.value || !offer.value || !currentProvider.value) return
    confirmAwards.value = selectedAwards.value.slice()
    dialogError.value = ''
    lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
    dialogStep.value = 'confirm'
  }

  /**
   * 结算守卫：数据无效时什么都不做（按钮已 disabled）；
   * 身份缺失时记录意图并请求登录/绑定，不调用任何订单接口。
   */
  async function guardCheckout(): Promise<void> {
    if (!options.enabled.value || submitting.value) return
    if (offerLoading.value || bindingLoading.value) return
    if (!selectionValid.value) return

    if (accessState.value === 'anonymous') {
      pendingCheckout.value = true
      options.onRequireAuth()
      return
    }
    if (accessState.value === 'unbound') {
      pendingCheckout.value = true
      persistPendingCheckout()
      options.onBindSteam?.()
      return
    }

    if (!offer.value) {
      await refreshOffer({ silent: true })
      if (disposed) return
    }
    if (!offer.value || !selectionValid.value || !currentProvider.value) return
    await confirmOrder()
  }

  function closeDialog(): void {
    if (submitting.value) return
    dialogStep.value = 'closed'
    dialogError.value = ''
    restoreFocus()
  }

  function applyOrderStatusNotice(order: AwardOrder): void {
    if (order.status === 'delivered') {
      setNotice('success', '社区奖励已全部赠送，可重新查询剩余奖励。')
    } else if (order.status === 'pending_payment') {
      setNotice('success', '奖励订单已创建，请到账号中心完成支付。')
    } else if (order.status === 'paid' || order.status === 'delivering') {
      setNotice('info', '订单已提交，正在后台赠送社区荣誉，状态将自动更新…')
    } else {
      setNotice('info', '订单已创建，但交付未完全成功，可在账号中心重试。')
    }
  }

  function pollOrderUntilSettled(orderId: number): void {
    stopOrderPolling()
    pollingOrderId = orderId
    orderPoller.start()
  }

  async function confirmOrder(): Promise<void> {
    if (submitting.value || !offer.value || !currentProvider.value) return

    const awardsToOrder = selectedAwards.value.slice()
    const reactionids = awardsToOrder.map((award) => award.reactionid)
    if (reactionids.length === 0) {
      const message = '请至少选择一个社区奖励。'
      dialogError.value = message
      setNotice('error', message)
      return
    }

    const tokenValue = token.value
    if (!tokenValue) {
      dialogStep.value = 'closed'
      pendingCheckout.value = true
      options.onRequireAuth()
      return
    }

    lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
    confirmAwards.value = awardsToOrder
    submitting.value = true
    dialogError.value = ''
    clearNotice()

    try {
      const order = await createAwardOrder(
        tokenValue,
        currentProvider.value.steam_id,
        reactionids,
      )
      if (disposed) return

      pruneSelection(false)

      lastOrder.value = order
      successAwards.value = awardsToOrder
      options.onOrderCreated?.(order)

      if (order.status === 'pending_payment') {
        const alipayPaymentStore = useAlipayPaymentStore()
        const opened = await alipayPaymentStore.openQrCheckout({
          orderType: 'award',
          orderId: order.id,
          onPaid: (syncResult) => {
            setNotice(
              'info',
              syncResult.message || '支付宝支付成功，正在后台赠送社区荣誉，状态将自动更新…',
            )
            pollOrderUntilSettled(order.id)
          },
          onUnauthorized: () => options.onRequireAuth(),
        })
        if (disposed) return
        if (opened.opened) {
          dialogStep.value = 'closed'
          void refreshOffer({ silent: true })
          return
        }
      }

      dialogStep.value = 'success'
      applyOrderStatusNotice(order)
      if (order.status === 'paid' || order.status === 'delivering') {
        pollOrderUntilSettled(order.id)
      } else {
        await refreshOffer({ silent: true })
      }
    } catch (error) {
      if (disposed) return
      if (handleUnauthorized(error)) return
      const message = errorMessage(error)
      dialogError.value = message
      setNotice('error', message)
    } finally {
      if (!disposed) submitting.value = false
    }
  }

  // Token 被清除（登出/401）时保留公开目录；登录完成后补拉绑定与个人 offer。
  watch(token, (value, previous) => {
    if (!value) {
      stopOrderPolling()
      if (previous) resetPersonalState(false)
      return
    }
    if (!previous && started) void resumeAfterAuth()
  })

  const successText = computed(() => {
    const status = lastOrder.value?.status
    if (status === 'delivered') return '已成功给予荣誉。'
    if (status === 'pending_payment') return '奖励订单已创建，请到账号中心完成支付。'
    if (status === 'paid' || status === 'delivering') {
      return '正在后台为您送出荣誉，状态将自动更新；您也可以关闭弹窗继续浏览。'
    }
    return '订单已创建，但交付未完全完成。'
  })

  const successDetail = computed(() => {
    const order = lastOrder.value
    if (!order) return ''
    const target = order.target_personaname || order.target_steam_id
    const provider = order.provider_nickname || order.provider_steam_id
    return `${target} · ${formatPoints(order.required_points)} 点 · 服务账号 ${provider}`
  })

  return {
    // 公开 / 个人数据
    showcase,
    showcaseLoading,
    showcaseError,
    offer,
    offerLoading,
    offerError,
    providers,
    pricing,
    catalog,
    available,
    // 派生状态：圆点 / 卡片 / 可选数量
    providerStates,
    awardStates,
    addableCount,
    // 绑定
    boundState,
    bindingAccount,
    bindingLoading,
    bindingError,
    // 访问态
    accessState,
    identityReady,
    pendingCheckout,
    // 选择
    selected,
    providerId,
    selectedAwards,
    selectedPoints,
    currentProvider,
    providerPoints,
    selectionValid,
    cta,
    // 弹层 / 动作
    submitting,
    dialogStep,
    dialogError,
    confirmAwards,
    successAwards,
    lastOrder,
    notice,
    successText,
    successDetail,
    // 方法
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
    openConfirm,
    closeDialog,
    confirmOrder,
  }
}
