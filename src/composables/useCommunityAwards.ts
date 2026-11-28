import { computed, nextTick, onBeforeUnmount, ref, watch, type Ref } from 'vue'

import {
  cancelAwardOrder,
  createAwardOrder,
  fetchAwardOffer,
  fetchAwardOrders,
  fetchAwardShowcase,
  fetchSteamBinding,
  payAwardOrder,
  retryAwardOrder,
} from '@/api/awards'
import { ApiError } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import type {
  Award,
  AwardAccessState,
  AwardActionKind,
  AwardCatalogItem,
  AwardDialogStep,
  AwardOffer,
  AwardOrder,
  AwardPricingView,
  AwardProviderView,
  AwardShowcase,
  SteamAccount,
} from '@/types/awards'
import { checkoutCta, formatPoints, type CheckoutCta } from '@/utils/awards'

export type AwardNoticeType = 'success' | 'error' | 'info'

export interface AwardNotice {
  type: AwardNoticeType
  text: string
}

interface UseCommunityAwardsOptions {
  enabled: Ref<boolean>
  bound: Ref<boolean | null>
  steamAccount: Ref<SteamAccount | null>
  autoLoadOrders: Ref<boolean>
  onRequireAuth: () => void
  onBindSteam?: () => void
  onOrderCreated?: (order: AwardOrder) => void
}

const PENDING_STORAGE_KEY = 'steamnest.awards.pendingCheckout'
const PENDING_SELECTION_KEY = 'steamnest.awards.pendingSelection'

function catalogOf(offer: AwardOffer): AwardCatalogItem[] {
  if (Array.isArray(offer.award_catalog) && offer.award_catalog.length > 0) {
    return offer.award_catalog.map((award) => ({ ...award, obtained: Boolean(award.obtained) }))
  }
  return (offer.awards ?? []).map((award) => ({ ...award, obtained: false }))
}

function availableIdsOf(offer: AwardOffer): Set<string> {
  return new Set(
    catalogOf(offer)
      .filter((award) => !award.obtained)
      .map((award) => award.reactionid),
  )
}

function providerHardBlocked(provider: AwardProviderView): boolean {
  return (
    provider.points === null ||
    provider.available_points === null ||
    provider.reason === 'target_is_provider' ||
    provider.reason === 'cookie_expired' ||
    provider.reason === 'points_unavailable'
  )
}

export function useCommunityAwards(options: UseCommunityAwardsOptions) {
  const auth = useAuthStore()
  const token = computed(() => auth.session?.accessToken ?? null)

  const showcase = ref<AwardShowcase | null>(null)
  const showcaseLoading = ref(false)
  const showcaseError = ref('')

  const offer = ref<AwardOffer | null>(null)
  const offerLoading = ref(false)
  const offerError = ref('')

  const orders = ref<AwardOrder[]>([])
  const ordersLoaded = ref(false)
  const ordersLoading = ref(false)
  const ordersError = ref('')

  const boundState = ref<boolean | null>(options.bound.value)
  const bindingAccount = ref<SteamAccount | null>(options.steamAccount.value)
  const bindingLoading = ref(false)
  const bindingError = ref('')

  const selected = ref<Set<string>>(new Set())
  const providerId = ref<string | null>(null)
  const submitting = ref(false)
  const actionBusy = ref<{ orderId: number; kind: AwardActionKind } | null>(null)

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

  onBeforeUnmount(() => {
    disposed = true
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
    }))
  })

  const pricing = computed<AwardPricingView | null>(() => {
    if (offer.value) {
      return {
        free_mode: offer.value.free_mode,
        currency: offer.value.currency,
        price_cents_per_1000_points: offer.value.price_cents_per_1000_points,
      }
    }
    if (showcase.value) {
      const source = showcase.value.pricing
      return {
        free_mode: source.free_mode,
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
  const selectedAwards = computed(() =>
    available.value.filter((award) => selected.value.has(award.reactionid)),
  )
  const selectedPoints = computed(() =>
    selectedAwards.value.reduce((total, award) => total + award.points_cost, 0),
  )
  const remainingCount = computed(() => available.value.length)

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
  const pointDiff = computed(() =>
    providerBlocked.value ? 0 : Math.max(0, selectedPoints.value - providerPoints.value),
  )

  const selectionValid = computed(
    () =>
      providers.value.length > 0 &&
      currentProvider.value !== null &&
      !providerBlocked.value &&
      selectedPoints.value > 0 &&
      providerPoints.value >= selectedPoints.value,
  )

  const canContinue = computed(
    () =>
      selectionValid.value &&
      identityReady.value &&
      offer.value !== null &&
      !offerLoading.value &&
      !submitting.value,
  )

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

  const ordersLocked = computed(() => accessState.value !== 'ready')

  const ordersStatusLine = computed(() => {
    if (accessState.value === 'anonymous') return '登录后查看订单'
    if (accessState.value === 'unbound') return '绑定 Steam 后查看订单'
    if (ordersError.value) return ordersError.value
    if (!ordersLoaded.value) return ordersLoading.value ? '正在读取…' : ''
    if (orders.value.length === 0) return '暂无订单'
    return `共 ${orders.value.length} 笔`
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

  function seedSelection(ids: Set<string>): void {
    if (restoredSelection) {
      selected.value = new Set([...restoredSelection].filter((id) => ids.has(id)))
      restoredSelection = null
      selectionInitialized = true
      return
    }
    if (!selectionInitialized || (!selectionTouched && selected.value.size === 0)) {
      selected.value = new Set(ids)
      selectionInitialized = true
      return
    }
    selected.value = new Set([...selected.value].filter((id) => ids.has(id)))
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
      orders.value.length > 0 ||
      bindingAccount.value !== null ||
      boundState.value !== null

    offer.value = null
    offerError.value = ''
    orders.value = []
    ordersLoaded.value = false
    ordersLoading.value = false
    ordersError.value = ''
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
        seedSelection(new Set(data.award_catalog.map((award) => award.reactionid)))
        syncProviderSelection()
      }
    } catch (error) {
      if (disposed) return
      if (handleUnauthorized(error)) return
      showcaseError.value = errorMessage(error)
    } finally {
      if (!disposed) showcaseLoading.value = false
    }
  }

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
      const data = await fetchSteamBinding(token.value)
      if (disposed) return
      boundState.value = data.bound
      bindingAccount.value = data.steam_account
      if (data.bound && options.autoLoadOrders.value) {
        void refreshOrders()
      }
    } catch (error) {
      if (disposed) return
      if (handleUnauthorized(error)) return
      if (options.bound.value === true) {
        // 宿主已断言绑定成功时，绑定接口失败不应阻断荣誉页。
        boundState.value = true
        bindingError.value = ''
      } else {
        boundState.value = null
        bindingError.value = errorMessage(error)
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
    await loadShowcase()
    if (disposed) return

    if (!token.value) {
      boundState.value = null
      return
    }

    await resolveBinding()
    if (disposed) return

    if (boundState.value === true) {
      await refreshOffer({ silent: true })
      if (disposed) return
      if (options.autoLoadOrders.value && !ordersLoaded.value) void refreshOrders()
      if (pendingCheckout.value && selectionValid.value && offer.value && currentProvider.value) {
        pendingCheckout.value = false
        openConfirm()
      }
    } else if (boundState.value === false && pendingCheckout.value) {
      persistPendingCheckout()
      options.onBindSteam?.()
    }
  }

  /** 宿主登录/绑定成功后调用：重新确认绑定，必要时拉 offer，并恢复下单意图。 */
  function resumeAfterAuth(): Promise<void> {
    if (!options.enabled.value || !token.value) return Promise.resolve()
    // 登录态 watch、LoginDialog 的 success、宿主显式调用可能同时触发，
    // 这里合并成一次，避免重复请求绑定/offer/订单。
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
      if (options.autoLoadOrders.value && !ordersLoaded.value) void refreshOrders()

      if (
        pendingCheckout.value &&
        selectionValid.value &&
        offer.value &&
        currentProvider.value
      ) {
        pendingCheckout.value = false
        openConfirm()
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
      seedSelection(availableIdsOf(data))
      syncProviderSelection()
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

  async function refreshOrders(_params: { silent?: boolean } = {}): Promise<void> {
    if (!token.value || boundState.value !== true) return
    if (ordersLoading.value) return

    ordersLoading.value = true
    ordersError.value = ''

    try {
      const data = await fetchAwardOrders(token.value)
      if (disposed) return
      orders.value = Array.isArray(data) ? data : []
      ordersLoaded.value = true
    } catch (error) {
      if (disposed) return
      if (handleUnauthorized(error)) return
      ordersError.value = errorMessage(error)
    } finally {
      if (!disposed) ordersLoading.value = false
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
    providerId.value = provider.steam_id
  }

  function toggleAward(reactionid: string): void {
    const award = available.value.find((item) => item.reactionid === reactionid)
    if (!award) return
    selectionTouched = true
    const next = new Set(selected.value)
    if (next.has(reactionid)) next.delete(reactionid)
    else next.add(reactionid)
    selected.value = next
  }

  function selectAll(): void {
    selectionTouched = true
    selected.value = new Set(available.value.map((award) => award.reactionid))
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
    if (!offer.value) return
    openConfirm()
  }

  function closeDialog(): void {
    if (submitting.value) return
    dialogStep.value = 'closed'
    dialogError.value = ''
    restoreFocus()
  }

  function replaceOrder(updated: AwardOrder): void {
    const index = orders.value.findIndex((order) => order.id === updated.id)
    if (index >= 0) {
      orders.value[index] = updated
    } else {
      orders.value = [updated, ...orders.value]
    }
    ordersLoaded.value = true
  }

  async function confirmOrder(): Promise<void> {
    if (submitting.value || !offer.value || !currentProvider.value) return

    const reactionids = confirmAwards.value.map((award) => award.reactionid)
    if (reactionids.length === 0) {
      dialogError.value = '请至少选择一个社区奖励。'
      return
    }

    const tokenValue = token.value
    if (!tokenValue) {
      dialogStep.value = 'closed'
      pendingCheckout.value = true
      options.onRequireAuth()
      return
    }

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

      lastOrder.value = order
      successAwards.value = confirmAwards.value.slice()
      dialogStep.value = 'success'
      replaceOrder(order)
      options.onOrderCreated?.(order)

      if (order.status === 'delivered') {
        setNotice('success', '社区奖励已全部赠送，可重新查询剩余奖励。')
      } else if (order.status === 'pending_payment') {
        setNotice('success', '奖励订单已创建，请完成支付。')
      } else {
        setNotice('info', '订单已创建，但交付未完全成功，可在订单中重试。')
      }

      submitting.value = false
      await Promise.all([refreshOffer({ silent: true }), refreshOrders({ silent: true })])
    } catch (error) {
      if (disposed) return
      if (handleUnauthorized(error)) return
      dialogError.value = errorMessage(error)
      await refreshOrders({ silent: true })
    } finally {
      if (!disposed) submitting.value = false
    }
  }

  async function runOrderAction(
    order: AwardOrder,
    kind: AwardActionKind,
    action: (tokenValue: string, orderId: number) => Promise<AwardOrder>,
  ): Promise<void> {
    const tokenValue = token.value
    if (!tokenValue || actionBusy.value) return

    actionBusy.value = { orderId: order.id, kind }
    clearNotice()

    try {
      const updated = await action(tokenValue, order.id)
      if (disposed) return
      replaceOrder(updated)

      if (kind === 'cancel') {
        setNotice('success', '奖励订单已取消，占用的点数已释放。')
      } else if (updated.status === 'delivered') {
        setNotice('success', kind === 'pay' ? '支付成功，社区奖励已全部赠送。' : '社区奖励已全部赠送。')
      } else if (kind === 'pay') {
        setNotice('info', '支付成功，交付尚未完全成功，可在订单中重试。')
      } else {
        setNotice('info', '已重试交付，仍有未成功的奖励，可稍后再次重试。')
      }

      await Promise.all([refreshOffer({ silent: true }), refreshOrders({ silent: true })])
    } catch (error) {
      if (disposed) return
      if (handleUnauthorized(error)) return
      const message = errorMessage(error)
      await refreshOrders({ silent: true })
      if (!disposed) ordersError.value = message
    } finally {
      if (!disposed) actionBusy.value = null
    }
  }

  function payOrder(order: AwardOrder): Promise<void> {
    return runOrderAction(order, 'pay', payAwardOrder)
  }

  function cancelOrder(order: AwardOrder): Promise<void> {
    return runOrderAction(order, 'cancel', cancelAwardOrder)
  }

  function retryOrder(order: AwardOrder): Promise<void> {
    return runOrderAction(order, 'retry', retryAwardOrder)
  }

  // Token 被清除（登出/401）时保留公开目录；登录完成后补拉绑定与个人 offer。
  watch(token, (value, previous) => {
    if (!value) {
      if (previous) resetPersonalState(false)
      return
    }
    if (!previous && started) void resumeAfterAuth()
  })

  const successText = computed(() => {
    const status = lastOrder.value?.status
    if (status === 'delivered') return '已成功给予荣誉。'
    if (status === 'pending_payment') return '奖励订单已创建，请完成支付。'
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
    // 订单
    orders,
    ordersLoaded,
    ordersLocked,
    ordersStatusLine,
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
    remainingCount,
    currentProvider,
    providerPoints,
    pointDiff,
    selectionValid,
    canContinue,
    cta,
    // 弹层 / 动作
    submitting,
    actionBusy,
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
    refreshOrders,
    selectProvider,
    toggleAward,
    selectAll,
    clearSelection,
    openConfirm,
    closeDialog,
    confirmOrder,
    payOrder,
    cancelOrder,
    retryOrder,
  }
}
