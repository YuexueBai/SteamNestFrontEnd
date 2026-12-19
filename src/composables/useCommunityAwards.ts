import { computed, nextTick, onBeforeUnmount, ref, watch, type Ref } from 'vue'

import { createAwardOrder, fetchAwardOffer, fetchAwardOrder, fetchAwardShowcase } from '@/api/awards'
import { ApiError } from '@/api/http'
import { useBackoffPolling } from '@/framework/useBackoffPolling'
import { useAwardAssetsStore } from '@/stores/awardAssets'
import { useAuthStore } from '@/stores/auth'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { Award, AwardAccessState, AwardAvailability, AwardCatalogItem, AwardDialogStep, AwardOffer, AwardOrder, AwardPricingView, AwardProviderView, AwardShowcase, ProviderDotState } from '@/types/awards'
import { awardAvailability, checkoutCta, formatPoints, orderErrorText, pickAffordableAwards, providerHardBlocked, type CheckoutCta } from '@/utils/awards'

export type AwardNoticeType = 'success' | 'error' | 'info'
export interface AwardNotice { type: AwardNoticeType; text: string }
interface UseCommunityAwardsOptions {
  enabled: Ref<boolean>
  isActive?: () => boolean
  onRequireAuth: () => void
  onBindSteam?: () => void
  onOrderCreated?: (order: AwardOrder) => void
}
const PENDING_STORAGE_KEY = 'steamnest.awards.pendingCheckout'
const PENDING_SELECTION_KEY = 'steamnest.awards.pendingSelection'
const EMPTY_IDS: ReadonlySet<string> = new Set()
function catalogOf(offer: AwardOffer): AwardCatalogItem[] {
  if (offer.award_catalog?.length > 0) return offer.award_catalog
  return offer.awards ?? []
}
export function useCommunityAwards(options: UseCommunityAwardsOptions) {
  const auth = useAuthStore()
  const assets = useAwardAssetsStore()
  const steamBinding = useSteamBindingStore()
  const token = computed(() => auth.validatedSession?.accessToken ?? null)
  const showcase = ref<AwardShowcase | null>(null)
  const showcaseLoading = ref(false)
  const showcaseError = ref('')
  const offer = ref<AwardOffer | null>(null)
  const offerLoading = ref(false)
  const offerError = ref('')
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
  let showcaseSeq = 0
  let offerSeq = 0
  let orderPollSeq = 0
  let pollingOrderId: number | null = null
  let orderPollErrorCount = 0
  watch(() => offer.value?.target?.steam_id ?? '', (steamId) => { if (steamId) void assets.refreshAvatars() })
  const bindingAccount = computed(() => (steamBinding.status === 'bound' ? steamBinding.account : null))
  const bindingLoading = computed(() => steamBinding.status === 'loading')
  const bindingError = computed(() => (steamBinding.status === 'error' ? steamBinding.error : ''))
  const accessState = computed<AwardAccessState>(() =>
    auth.sessionStatus === 'validating' ? 'loading'
      : !token.value ? 'anonymous' : steamBinding.status === 'bound' ? 'ready' : steamBinding.status === 'unbound' ? 'unbound' : steamBinding.status === 'error' ? 'error' : 'loading',
  )
  const orderPoller = useBackoffPolling({
    delays: [1200, 2000, 3000, 4500],
    shouldContinue: () => !disposed && pollingOrderId !== null && Boolean(token.value),
    onTick: async () => {
      const orderId = pollingOrderId
      const mySeq = orderPollSeq
      const currentToken = token.value
      if (disposed || orderId === null || !currentToken) return void (stopOrderPolling())
      try {
        const latest = await fetchAwardOrder(currentToken, orderId)
        if (disposed || mySeq !== orderPollSeq) return
        orderPollErrorCount = 0
        lastOrder.value = latest
        if ((latest.status === 'paid' && !latest.error) || latest.status === 'delivering') return
        stopOrderPolling()
        if (latest.status === 'paid' && latest.error) setNotice('info', orderErrorText(latest.error))
        else applyOrderStatusNotice(latest)
        await refreshOffer({ silent: true })
      } catch (error) {
        if (disposed || mySeq !== orderPollSeq) return
        if (handleUnauthorized(error)) return void (stopOrderPolling())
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
  watch(() => steamBinding.status, (status, previous) => {
    if (status === 'unbound' && previous === 'bound') resetPersonalState(false)
  })
  const providers = computed<AwardProviderView[]>(() =>
    offer.value
      ? offer.value.providers.map((provider) => ({ ...provider, reserved_points: provider.reserved_points ?? null, personalized: true }))
      : (showcase.value?.providers ?? []).map((provider) => ({ ...provider, reserved_points: null, personalized: false, ordered_reactionids: null, giftable_reactionids: null, gifted_reactionids: null })),
  )
  const pricing = computed<AwardPricingView | null>(() => {
    const source = offer.value ?? showcase.value?.pricing
    return source ? { currency: source.currency, price_cents_per_1000_points: source.price_cents_per_1000_points } : null
  })
  const catalog = computed<AwardCatalogItem[]>(() =>
    offer.value ? catalogOf(offer.value) : showcase.value ? showcase.value.award_catalog : [],
  )
  const availableById = computed(() => new Map(catalog.value.map((award) => [award.reactionid, award])))
  const selectedSummary = computed(() => {
    const items = [...selected.value].map((id) => availableById.value.get(id)).filter((award): award is AwardCatalogItem => Boolean(award))
    return { items, points: items.reduce((total, award) => total + award.points_cost, 0) }
  })
  const selectedAwards = computed(() => selectedSummary.value.items)
  const selectedPoints = computed(() => selectedSummary.value.points)
  const currentProvider = computed<AwardProviderView | null>(
    () => providers.value.find((provider) => provider.steam_id === providerId.value) ?? null,
  )
  const providerBlocked = computed(() => !currentProvider.value || providerHardBlocked(currentProvider.value))
  const providerPoints = computed(() => currentProvider.value?.available_points != null ? Number(currentProvider.value.available_points) || 0 : 0)
  const giftedIds = computed<ReadonlySet<string>>(() =>
    currentProvider.value?.gifted_reactionids ? new Set(currentProvider.value.gifted_reactionids) : EMPTY_IDS,
  )
  const orderedIds = computed<ReadonlySet<string>>(() => {
    const ids = currentProvider.value?.ordered_reactionids
    return ids?.length ? new Set(ids) : EMPTY_IDS
  })
  /** 后端权威可赠送集合；无 offer 时按公开点数与目录做预算预览，不推断“已赠送”。 */
  const giftableIds = computed<ReadonlySet<string>>(() => {
    const provider = currentProvider.value
    if (!provider) return EMPTY_IDS
    if (provider.giftable_reactionids !== null) {
      const ordered = orderedIds.value
      return new Set(provider.giftable_reactionids.filter((id) => !ordered.has(id)))
    }
    if (providerHardBlocked(provider) || provider.available_points === null) return EMPTY_IDS
    const budget = provider.available_points
    return new Set(catalog.value.filter((award) => award.points_cost <= budget).map((award) => award.reactionid))
  })
  const dotPending = computed(() => accessState.value === 'ready' && offerLoading.value && !offer.value)
  const remainingBudget = computed(() => currentProvider.value ? providerPoints.value - selectedPoints.value : null)
  const providerStates = computed<Record<string, ProviderDotState>>(() => {
    const states: Record<string, ProviderDotState> = {}
    const hasOffer = offer.value !== null
    for (const provider of providers.value) {
      if (dotPending.value) states[provider.steam_id] = 'pending'
      else if (!hasOffer) states[provider.steam_id] = 'unknown'
      else if (provider.reason === 'all_ordered') states[provider.steam_id] = 'all_ordered'
      else states[provider.steam_id] = (provider.giftable_reactionids?.length ?? 0) > 0 && !providerHardBlocked(provider) ? 'available' : 'unavailable'
    }
    return states
  })
  /** 单次遍历融合计算卡片状态与可加计数，避免每次勾选重复遍历全量字典。 */
  const awardDerivation = computed(() => {
    const states: Record<string, AwardAvailability> = {}
    let addable = 0
    const provider = currentProvider.value
    const sel = selected.value
    const gifted = giftedIds.value
    const ordered = orderedIds.value
    const giftable = giftableIds.value
    const remaining = remainingBudget.value
    for (const award of catalog.value) {
      const state = awardAvailability({ award, provider, selected: sel, giftedIds: gifted, orderedIds: ordered, giftableIds: giftable, remaining })
      states[award.reactionid] = state
      if (state === 'enabled' && !sel.has(award.reactionid)) addable += 1
    }
    return { states, addable }
  })
  const awardStates = computed(() => awardDerivation.value.states)
  const addableCount = computed(() => awardDerivation.value.addable)
  const selectionValid = computed(() => {
    if (providers.value.length === 0 || !currentProvider.value || providerBlocked.value) return false
    if (selectedPoints.value <= 0 || providerPoints.value < selectedPoints.value) return false
    const giftable = giftableIds.value
    for (const reactionid of selected.value) if (!giftable.has(reactionid)) return false
    return true
  })
  const cta = computed<CheckoutCta>(() => {
    if (!offer.value) {
      if (accessState.value === 'loading') return { label: '正在读取…', disabled: true, tone: 'data' }
      if (accessState.value === 'ready' && offerLoading.value) return { label: '正在读取…', disabled: true, tone: 'data' }
      if (accessState.value === 'ready' && offerError.value) return { label: '读取失败', disabled: true, tone: 'data' }
    }
    return checkoutCta({
      access: accessState.value, providersCount: providers.value.length, hasProvider: currentProvider.value !== null,
      providerBlocked: providerBlocked.value, selectedPoints: selectedPoints.value, providerPoints: providerPoints.value, hasOffer: offer.value !== null,
    })
  })
  function setNotice(type: AwardNoticeType, text: string): void { notice.value = { type, text } }
  function errorMessage(error: unknown): string { return error instanceof ApiError ? error.message : '请求失败，请稍后重试。' }
  function currentFocusTarget(): HTMLElement | null {
    return typeof document !== 'undefined' && typeof HTMLElement !== 'undefined' && document.activeElement instanceof HTMLElement ? document.activeElement : null
  }
  const storageGet = (key: string): string | null => { try { return sessionStorage.getItem(key) } catch { return null } }
  const storageSet = (key: string, value: string): void => { try { sessionStorage.setItem(key, value) } catch { /* 隐私模式或存储配额失败时只保留内存状态 */ } }
  const storageRemove = (key: string): void => { try { sessionStorage.removeItem(key) } catch { /* 忽略不可用的 sessionStorage */ } }
  function persistPendingCheckout(): void {
    storageSet(PENDING_STORAGE_KEY, '1')
    storageSet(PENDING_SELECTION_KEY, JSON.stringify([...selected.value]))
  }
  function clearPendingStorage(): void {
    storageRemove(PENDING_STORAGE_KEY)
    storageRemove(PENDING_SELECTION_KEY)
  }
  function restorePendingCheckout(): void {
    if (storageGet(PENDING_STORAGE_KEY) === '1') pendingCheckout.value = true
    const raw = storageGet(PENDING_SELECTION_KEY)
    if (raw) {
      try {
        const ids: unknown = JSON.parse(raw)
        if (Array.isArray(ids)) {
          restoredSelection = new Set(ids.filter((id): id is string => typeof id === 'string'))
          selectionTouched = true
        }
      } catch { /* 忽略不可用的 sessionStorage */ }
    }
    clearPendingStorage()
  }
  function cancelPendingCheckout(): void {
    pendingCheckout.value = false
    clearPendingStorage()
  }
  function pruneSelection(notify: boolean): void {
    if (selected.value.size === 0 || catalog.value.length === 0) return
    const preferred = new Set(selected.value)
    const kept = pickAffordableAwards(catalog.value, giftableIds.value, currentProvider.value?.available_points ?? null, preferred)
    const removed = preferred.size - kept.size
    if (removed <= 0) return
    selected.value = kept
    if (notify) setNotice('info', `已移除 ${removed} 项当前账号不可赠送的荣誉`)
  }
  function seedSelection(): void {
    if (restoredSelection) {
      const availableIds = new Set(catalog.value.filter((award) => !orderedIds.value.has(award.reactionid)).map((award) => award.reactionid))
      selected.value = new Set([...restoredSelection].filter((id) => availableIds.has(id)))
      restoredSelection = null
      selectionInitialized = true
      return void pruneSelection(false)
    }
    if (!selectionInitialized || !selectionTouched) {
      selected.value = pickAffordableAwards(catalog.value, giftableIds.value, currentProvider.value?.available_points ?? null)
      selectionInitialized = true
      return
    }
    selectionInitialized = true
    pruneSelection(false)
  }
  function syncProviderSelection(): void {
    const list = providers.value
    const previous = list.find((provider) => provider.steam_id === providerId.value)
    const fallback = (previous && !providerHardBlocked(previous) ? previous : null) ??
      list.find((provider) => provider.selectable && !providerHardBlocked(provider)) ??
      list.find((provider) => !providerHardBlocked(provider)) ?? null
    providerId.value = fallback?.steam_id ?? null
  }
  function resetPersonalState(notify: boolean): void {
    const hadPersonal = offer.value !== null
    offerSeq += 1
    offer.value = null
    offerError.value = ''
    offerLoading.value = false
    providerId.value = null
    if (dialogStep.value !== 'closed') {
      dialogStep.value = 'closed'
      dialogError.value = ''
    }
    const publicIds = new Set((showcase.value?.award_catalog ?? []).map((award) => award.reactionid))
    if (publicIds.size > 0) selected.value = new Set([...selected.value].filter((id) => publicIds.has(id)))
    else {
      selected.value = new Set()
      selectionInitialized = false
    }
    syncProviderSelection()
    pruneSelection(false)
    if (notify && hadPersonal) setNotice('info', '登录状态已失效')
  }
  function handleUnauthorized(error: unknown): boolean {
    if (!(error instanceof ApiError) || error.status !== 401) return false
    resetPersonalState(true)
    return true
  }
  async function loadShowcase(params: { silent?: boolean } = {}): Promise<void> {
    if (!options.enabled.value) return
    const mySeq = ++showcaseSeq
    showcaseLoading.value = true
    if (!params.silent) showcaseError.value = ''
    try {
      const data = await fetchAwardShowcase()
      if (disposed || mySeq !== showcaseSeq) return
      showcase.value = data
      showcaseError.value = ''
      if (!offer.value) {
        syncProviderSelection()
        seedSelection()
      }
    } catch (error) {
      if (disposed || mySeq !== showcaseSeq) return
      if (handleUnauthorized(error)) return
      showcaseError.value = errorMessage(error)
    } finally {
      if (!disposed && mySeq === showcaseSeq) showcaseLoading.value = false
    }
  }
  async function resolveBinding(force = false): Promise<void> {
    if (!token.value) return
    if (!auth.restored) {
      await auth.restore()
      if (disposed || !token.value) return
    }
    if (force || steamBinding.status === 'idle' || steamBinding.status === 'error') await steamBinding.load(force || steamBinding.status === 'error')
    else if (steamBinding.status === 'loading') await steamBinding.load()
  }
  function resumePendingCheckout(): void {
    if (!pendingCheckout.value || !selectionValid.value || !offer.value || !currentProvider.value) return
    pendingCheckout.value = false
    clearPendingStorage()
    openConfirm()
  }
  function promptBindIfPending(): void {
    if (steamBinding.status === 'unbound' && pendingCheckout.value) {
      persistPendingCheckout()
      options.onBindSteam?.()
    }
  }
  async function initialize(): Promise<void> {
    if (disposed || !options.enabled.value) return
    if (options.isActive && !options.isActive()) return
    const firstRun = !started
    started = true
    if (firstRun) restorePendingCheckout()
    const showcaseTask = loadShowcase()
    if (!token.value) return void (await showcaseTask)
    const myToken = token.value
    await resolveBinding()
    if (disposed || token.value !== myToken) return
    if (steamBinding.status === 'bound') {
      if (!offer.value) await refreshOffer({ silent: true })
      if (!disposed) resumePendingCheckout()
    } else promptBindIfPending()
    void showcaseTask
  }
  function resumeAfterAuth(): Promise<void> {
    if (!options.enabled.value || !token.value) return Promise.resolve()
    if (resumePromise) return resumePromise
    const myToken = token.value
    const task = (async () => {
      await resolveBinding()
      if (disposed || token.value !== myToken) return
      if (steamBinding.status !== 'bound') return void promptBindIfPending()
      if (!offer.value) {
        await refreshOffer({ silent: true })
        if (disposed || token.value !== myToken) return
      }
      resumePendingCheckout()
    })()
    resumePromise = task
    void task.finally(() => {
      if (resumePromise === task) resumePromise = null
    })
    return task
  }
  async function refreshOffer(params: { silent?: boolean } = {}): Promise<void> {
    if (!options.enabled.value || !token.value || steamBinding.status !== 'bound') return
    const silent = params.silent ?? false
    const wasSuccess = dialogStep.value === 'success'
    const mySeq = ++offerSeq
    if (!silent) notice.value = null
    offerLoading.value = true
    offerError.value = ''
    try {
      const data = await fetchAwardOffer(token.value)
      if (disposed || mySeq !== offerSeq) return
      offer.value = data
      offerError.value = ''
      syncProviderSelection()
      seedSelection()
    } catch (error) {
      if (disposed || mySeq !== offerSeq) return
      if (handleUnauthorized(error)) return
      const message = errorMessage(error)
      if (silent && wasSuccess) return void (setNotice('error', message))
      offerError.value = message
    } finally {
      if (!disposed && mySeq === offerSeq) offerLoading.value = false
    }
  }
  async function refresh(): Promise<void> {
    if (!options.enabled.value || showcaseLoading.value || offerLoading.value) return
    if (accessState.value !== 'ready') return void (await loadShowcase())
    await Promise.all([refreshOffer({ silent: true }), loadShowcase({ silent: true })])
  }
  function selectProvider(steamId: string): void {
    const provider = providers.value.find((item) => item.steam_id === steamId)
    if (!provider || providerHardBlocked(provider) || provider.steam_id === providerId.value) return
    providerId.value = provider.steam_id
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
    selected.value = pickAffordableAwards(catalog.value, giftableIds.value, currentProvider.value?.available_points ?? null)
  }
  function clearSelection(): void {
    selectionTouched = true
    selected.value = new Set()
  }
  function restoreFocus(): void {
    const target = lastFocused
    lastFocused = null
    void nextTick().then(() => { if (target?.isConnected) target.focus() })
  }
  function openConfirm(): void {
    if (!selectionValid.value || !offer.value || !currentProvider.value) return
    confirmAwards.value = selectedAwards.value.slice()
    dialogError.value = ''
    lastFocused = currentFocusTarget()
    dialogStep.value = 'confirm'
  }
  async function guardCheckout(): Promise<void> {
    if (!options.enabled.value || submitting.value || offerLoading.value || bindingLoading.value || !selectionValid.value) return
    if (accessState.value === 'loading' || accessState.value === 'error') return
    if (accessState.value === 'anonymous') {
      pendingCheckout.value = true
      return void options.onRequireAuth()
    }
    if (accessState.value === 'unbound') {
      pendingCheckout.value = true
      persistPendingCheckout()
      return void options.onBindSteam?.()
    }
    if (!offer.value) {
      await refreshOffer({ silent: true })
      if (disposed) return
    }
    if (offer.value && selectionValid.value && currentProvider.value) openConfirm()
  }
  function closeDialog(): void {
    if (submitting.value) return
    dialogStep.value = 'closed'
    dialogError.value = ''
    restoreFocus()
  }
  function applyOrderStatusNotice(order: AwardOrder): void {
    if (order.status === 'delivered') setNotice('success', '社区奖励已全部赠送，可重新查询剩余奖励。')
    else if (order.status === 'pending_payment') setNotice('success', `荣誉订购 #${order.id} 已提交，请线下付款并等待管理员按顺序审批发货（可在账号中心随时撤单）。`)
    else if (order.status === 'paid' || order.status === 'delivering') setNotice('info', '订单已提交，正在后台赠送社区荣誉，状态将自动更新…')
    else setNotice('info', '订单已创建，但交付未完全成功，可在账号中心重试。')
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
    const providerSteamId = currentProvider.value.steam_id
    lastFocused = currentFocusTarget()
    confirmAwards.value = awardsToOrder
    submitting.value = true
    dialogError.value = ''
    notice.value = null
    try {
      const order = await createAwardOrder(tokenValue, providerSteamId, reactionids)
      if (disposed) return
      if (order.status !== 'cancelled' && order.status !== 'refunded' && offer.value) {
        const addedSet = new Set(reactionids)
        for (const item of order.items) addedSet.add(item.reactionid)
        offer.value = {
          ...offer.value,
          providers: offer.value.providers.map((provider) => provider.steam_id !== providerSteamId ? provider : {
            ...provider,
            ordered_reactionids: [...new Set([...(provider.ordered_reactionids ?? []), ...addedSet])].sort(),
            giftable_reactionids: provider.giftable_reactionids.filter((id) => !addedSet.has(id)),
          }),
        }
        selected.value = new Set([...selected.value].filter((id) => !addedSet.has(id)))
      }
      pruneSelection(false)
      lastOrder.value = order
      successAwards.value = awardsToOrder
      options.onOrderCreated?.(order)
      dialogStep.value = 'success'
      applyOrderStatusNotice(order)
      if (order.status === 'paid' || order.status === 'delivering') pollOrderUntilSettled(order.id)
      else await refreshOffer({ silent: true })
    } catch (error) {
      if (disposed) return
      if (handleUnauthorized(error)) return
      const message = errorMessage(error)
      dialogError.value = message
      setNotice('error', message)
      if (error instanceof ApiError && error.status === 409) void refreshOffer({ silent: true })
    } finally {
      if (!disposed) submitting.value = false
    }
  }
  watch(() => auth.sessionKey, (key, previousKey) => {
    if (key === previousKey) return
    stopOrderPolling()
    resumePromise = null
    if (previousKey) resetPersonalState(false)
    if (!key) return
    if (started && options.enabled.value && (options.isActive?.() ?? true)) void resumeAfterAuth()
  })
  const successText = computed(() => {
    const status = lastOrder.value?.status
    return status === 'delivered' ? '已成功给予荣誉。'
      : status === 'pending_payment' ? '荣誉订购已提交，请通过线下交易付款；管理员确认后将按顺序审批发货，你也可在账号中心随时撤单。'
      : status === 'paid' || status === 'delivering' ? '正在后台为您送出荣誉，状态将自动更新；您也可以关闭弹窗继续浏览。'
      : '订单已创建，但交付未完全完成。'
  })
  const successDetail = computed(() => {
    const order = lastOrder.value
    return order ? `${order.target_personaname || order.target_steam_id} · ${formatPoints(order.required_points)} 点 · 服务账号 ${order.provider_nickname || order.provider_steam_id}` : ''
  })
  return {
    showcase, showcaseLoading, showcaseError, offer, offerLoading, offerError, providers, pricing, catalog, providerStates,
    awardStates, addableCount, bindingAccount, bindingError, accessState, selected, providerId, selectedPoints, currentProvider,
    cta, submitting, dialogStep, dialogError, confirmAwards, successAwards, lastOrder, notice, successText, successDetail,
    initialize, refresh, resumeAfterAuth, cancelPendingCheckout, guardCheckout, refreshOffer, selectProvider, toggleAward,
    selectAll, clearSelection, closeDialog, confirmOrder,
  }
}