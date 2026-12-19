import { computed, onBeforeUnmount, ref } from 'vue'

import { fetchGiftEligibility, fetchGiftProviders } from '@/api/games'
import { ApiError, apiErrorCode, readErrorDetail } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import type { ListStatus } from '@/types/games'
import type { GiftEligibility, GiftEligibilityReason, GiftProvider } from '@/types/gifts'
import { formatGameDateTime } from '@/utils/games'

export interface UseGiftEligibilityOptions {
  onUnauthorized: () => void
  canCheckEligibility?: () => boolean
  boundSteamId?: () => string
}
export type EligibilityTone = 'ok' | 'warn' | 'error'
export interface EligibilityView {
  loading: boolean; tone: EligibilityTone; text: string
  canPurchase: boolean; showAddFriend: boolean; reason: GiftEligibilityReason | null
}
const GENERIC_ERROR = '赠送资格检查失败，请稍后重试。'
const PROVIDERS_ERROR = '读取服务账号列表失败，请稍后重试。'
const viewOf = (partial: Partial<EligibilityView> & Pick<EligibilityView, 'text'>): EligibilityView =>
  ({ loading: false, tone: 'warn', canPurchase: true, showAddFriend: false, reason: null, ...partial })
function eligibilityText(value: GiftEligibility): EligibilityView {
  const { reason, eligible } = value
  switch (reason) {
    case 'eligible':
      return viewOf({ tone: 'ok', canPurchase: eligible, reason, text: value.friendship_days !== null ? `已成为好友 ${value.friendship_days} 天，满足赠送条件。` : '好友关系满足赠送条件。' })
    case 'check_disabled':
      return viewOf({ tone: 'ok', text: '好友时长检查已关闭，可直接下单。', canPurchase: eligible, reason })
    case 'friend_since_unknown':
      return viewOf({ text: eligible ? '无法确认成为好友时间，按当前配置允许下单。' : '无法确认成为好友时间，暂时无法下单。', canPurchase: eligible, showAddFriend: !eligible, reason })
    case 'not_friend':
      return viewOf({ text: '服务账号尚未添加你为好友，暂时无法下单。', canPurchase: false, showAddFriend: true, reason })
    case 'friendship_too_recent': {
      const at = formatGameDateTime(value.eligible_at)
      const days = value.friendship_days !== null ? `已成为好友 ${value.friendship_days} 天，需满 ${value.required_friend_days} 天` : `需满 ${value.required_friend_days} 天`
      return viewOf({ text: `${days}${at ? `；${at} 后可赠送` : ''}。`, canPurchase: eligible, reason })
    }
    case 'target_is_provider':
      return viewOf({ text: '收礼账号不能同时作为服务账号，请选择其他服务账号。', canPurchase: false, reason })
    case 'unchecked':
    case 'unavailable':
      return viewOf({ tone: 'warn', text: '暂无法确认赠送资格，请稍后重试。', canPurchase: false, reason })
    default:
      return viewOf({ tone: 'warn', text: '当前暂不可赠送。', canPurchase: false, reason: null })
  }
}
export function useGiftEligibility(options: UseGiftEligibilityOptions) {
  const auth = useAuthStore()
  const data = ref<GiftEligibility | null>(null)
  const status = ref<ListStatus>('idle')
  const error = ref('')
  const requiresBinding = ref(false)
  const providers = ref<GiftProvider[]>([])
  const providersStatus = ref<ListStatus>('idle')
  const providersError = ref('')
  const providerId = ref<string | null>(null)
  const providersContextKey = ref<string | null>(null)
  let sequence = 0
  let disposed = false
  let loadPromise: { key: string; promise: Promise<void> } | null = null
  let providersSequence = 0
  let activeProvidersLoad: { key: string; promise: Promise<void> } | null = null
  onBeforeUnmount(() => {
    disposed = true
    sequence += 1
  })
  /** 公开列表与个人化列表语义不同，必须用会话与绑定身份区分，禁止跨上下文复用结果或在途请求。 */
  function currentContextKey(): string {
    const token = auth.validatedSession?.accessToken
    const boundSteamId = options.boundSteamId?.() ?? ''
    if (!token || !(options.canCheckEligibility?.() ?? true) || !boundSteamId) return 'public'
    return `auth:${auth.sessionEpoch}:${token}:${boundSteamId}`
  }
  const isProvidersContextCurrent = computed(() => providersContextKey.value === currentContextKey())
  const selectedProvider = computed(() => providers.value.find((item) => item.steam_id === providerId.value) ?? null)
  const view = computed<EligibilityView>(() => {
    if (status.value === 'loading' || status.value === 'idle') return viewOf({ loading: true, tone: 'ok', text: '正在检查赠送资格…', canPurchase: false })
    if (status.value === 'error') return viewOf({ tone: 'error', text: error.value || GENERIC_ERROR, canPurchase: true })
    return data.value ? eligibilityText(data.value) : viewOf({ text: '暂未读取到赠送资格。', canPurchase: true })
  })
  function providerToEligibility(provider: GiftProvider | null): GiftEligibility | null {
    if (!provider || provider.reason === 'unchecked' || provider.reason === 'unavailable') return null
    return {
      eligible: provider.eligible, reason: provider.reason, service_steam_id: provider.steam_id,
      service_personaname: provider.nickname, service_avatar_url: provider.avatar_url, friend_since: provider.friend_since ?? null,
      friendship_days: provider.friendship_days, required_friend_days: provider.required_friend_days, source: provider.source ?? 'unknown',
      eligible_at: provider.eligible_at ?? null, checked_at: provider.checked_at ?? new Date().toISOString(),
      balance_status: provider.balance_status, balance_cents: provider.balance_cents, balance_currency: provider.balance_currency,
      balance_formatted: provider.balance_formatted, balance_error: provider.balance_error,
    }
  }
  function applyProviders(list: GiftProvider[]): void {
    providers.value = list
    const keep = list.find((item) => item.steam_id === providerId.value)
    providerId.value = (keep ?? list.find((item) => item.eligible) ?? list[0])?.steam_id ?? null
  }
  /** 把单账号实时资格结果同步回 providers 列表，确保列表行里的好友天数与资格状态最新。 */
  function syncProviderFromEligibility(result: GiftEligibility): void {
    const serviceId = result.service_steam_id
    if (!serviceId) return
    const index = providers.value.findIndex((item) => item.steam_id === serviceId)
    const current = providers.value[index]
    if (index < 0 || !current) return
    const next = providers.value.slice()
    next[index] = {
      ...current, eligible: result.eligible, reason: result.reason, friendship_days: result.friendship_days,
      required_friend_days: result.required_friend_days, friend_since: result.friend_since, eligible_at: result.eligible_at,
      source: result.source, checked_at: result.checked_at, error: null, balance_status: result.balance_status ?? current.balance_status,
      balance_cents: result.balance_cents ?? current.balance_cents, balance_currency: result.balance_currency ?? current.balance_currency,
      balance_formatted: result.balance_formatted ?? current.balance_formatted, balance_error: result.balance_error ?? current.balance_error,
    }
    providers.value = next
  }
  function resetFriendData(): void {
    data.value = null
    status.value = 'idle'
    error.value = ''
    requiresBinding.value = false
  }
  function applyDerived(result: GiftEligibility): void {
    data.value = result
    status.value = 'ready'
    error.value = ''
    requiresBinding.value = false
  }
  function loadProviders(refresh = false): Promise<void> {
    const targetKey = currentContextKey()
    if (!refresh && activeProvidersLoad && activeProvidersLoad.key === targetKey) return activeProvidersLoad.promise
    if (providersContextKey.value !== targetKey) {
      const hadContext = providersContextKey.value !== null
      providers.value = []
      providerId.value = null
      providersContextKey.value = null
      if (hadContext) resetFriendData()
    }
    const token = auth.validatedSession?.accessToken ?? null
    const mySequence = ++providersSequence
    providersStatus.value = 'loading'
    providersError.value = ''
    const task = (async () => {
      try {
        const list = await fetchGiftProviders(token)
        if (disposed || mySequence !== providersSequence) return
        if (currentContextKey() !== targetKey) return
        applyProviders(Array.isArray(list) ? list : [])
        providersContextKey.value = targetKey
        providersStatus.value = 'ready'
      } catch (caught) {
        if (disposed || mySequence !== providersSequence) return
        if (currentContextKey() !== targetKey) return
        if (caught instanceof ApiError && caught.status === 401) {
          providersStatus.value = 'idle'
          return void options.onUnauthorized()
        }
        // 失败时禁止把旧上下文或未核验列表当作当前上下文数据展示。
        if (providersContextKey.value !== targetKey) {
          providers.value = []
          providerId.value = null
          providersContextKey.value = null
        }
        providersError.value = caught instanceof ApiError ? caught.message : PROVIDERS_ERROR
        providersStatus.value = 'error'
      }
    })()
    activeProvidersLoad = { key: targetKey, promise: task }
    void task.finally(() => { if (activeProvidersLoad?.promise === task) activeProvidersLoad = null })
    return task
  }
  function clearProviders(): void {
    providersSequence += 1
    activeProvidersLoad = null
    providers.value = []
    providersContextKey.value = null
    providersStatus.value = 'idle'
    providersError.value = ''
    providerId.value = null
  }
  function startRun(refresh: boolean): Promise<void> {
    const mySequence = ++sequence
    const key = currentContextKey()
    const task = run(mySequence, refresh)
    loadPromise = { key, promise: task }
    void task.finally(() => { if (loadPromise?.promise === task) loadPromise = null })
    return task
  }
  /** 切换服务账号；优先消费增强后的 providers 列表字段，仅当状态未核验时才请求单账号接口。 */
  function selectProvider(steamId: string): void {
    if (providerId.value === steamId) return
    providerId.value = steamId
    if (!auth.validatedSession?.accessToken || !(options.canCheckEligibility?.() ?? true)) return
    if (providersContextKey.value === currentContextKey()) {
      const derived = providerToEligibility(providers.value.find((item) => item.steam_id === steamId) ?? null)
      if (derived) {
        sequence += 1
        applyDerived(derived)
        return
      }
    }
    void startRun(false)
  }
  async function run(mySequence: number, refresh: boolean): Promise<void> {
    const token = auth.validatedSession?.accessToken
    if (!token) return clear()
    const targetKey = currentContextKey()
    // 首次进入/刷新/上下文切换/仅剩未核验占位时，必须先拿到属于当前上下文的服务账号列表。
    if (
      providersContextKey.value !== targetKey ||
      providers.value.length === 0 ||
      refresh ||
      providers.value.every((item) => item.reason === 'unavailable' || item.reason === 'unchecked')
    ) {
      await loadProviders(refresh)
      if (disposed || mySequence !== sequence) return
      if (currentContextKey() !== targetKey) return
      if (!auth.validatedSession?.accessToken) return clear()
    }
    // 非强制刷新：若 /steam/gift-providers 已带完整资格字段，直接消费，省去串行请求。
    if (!refresh && providersContextKey.value === targetKey) {
      const derived = providerToEligibility(selectedProvider.value)
      if (derived) return applyDerived(derived)
    }
    status.value = 'loading'
    error.value = ''
    requiresBinding.value = false
    try {
      const result = await fetchGiftEligibility(token, refresh, providerId.value)
      if (disposed || mySequence !== sequence) return
      if (currentContextKey() !== targetKey) return
      data.value = result
      syncProviderFromEligibility(result)
      status.value = 'ready'
      error.value = ''
    } catch (caught) {
      if (disposed || mySequence !== sequence) return
      if (currentContextKey() !== targetKey) return
      if (caught instanceof ApiError && caught.status === 401) {
        data.value = null
        status.value = 'idle'
        return void options.onUnauthorized()
      }
      if (caught instanceof ApiError && caught.status === 409 && (apiErrorCode(caught.payload) === 'steam_not_bound' || readErrorDetail(caught.payload) === 'Bind a Steam account first')) {
        data.value = null
        status.value = 'idle'
        error.value = ''
        requiresBinding.value = true
        return
      }
      data.value = null
      error.value = caught instanceof ApiError ? caught.message : GENERIC_ERROR
      status.value = 'error'
    }
  }
  function load(refresh = false): Promise<void> {
    if (!auth.validatedSession?.accessToken) {
      clear()
      return Promise.resolve()
    }
    const key = currentContextKey()
    if (loadPromise && loadPromise.key === key && !refresh) return loadPromise.promise
    return startRun(refresh)
  }
  function clearFriendState(): void {
    sequence += 1
    loadPromise = null
    activeProvidersLoad = null
    providersContextKey.value = null
    resetFriendData()
  }
  function clear(): void {
    clearFriendState()
    clearProviders()
  }
  /** 针对指定服务账号执行一次实时回源刷新并更新对应行。 */
  async function refreshProvider(targetSteamId: string): Promise<void> {
    const token = auth.validatedSession?.accessToken
    if (!token || !targetSteamId) return
    const key = currentContextKey()
    try {
      const result = await fetchGiftEligibility(token, true, targetSteamId)
      if (disposed || currentContextKey() !== key) return
      syncProviderFromEligibility(result)
      if (providerId.value === targetSteamId) {
        data.value = result
        status.value = 'ready'
        error.value = ''
      }
    } catch (caught) {
      if (!disposed && currentContextKey() === key && caught instanceof ApiError && caught.status === 401) options.onUnauthorized()
    }
  }
  return {
    data, status, error, requiresBinding, providers, providersStatus, providersError, providerId, selectedProvider,
    providersContextKey, isProvidersContextCurrent,
    selectProvider, loadProviders, refreshProvider, view, load, clear, clearFriendState,
  }
}
