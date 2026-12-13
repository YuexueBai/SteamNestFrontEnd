import { computed, onBeforeUnmount, ref } from 'vue'

import { fetchGiftEligibility, fetchGiftProviders } from '@/api/games'
import { ApiError, apiErrorCode, readErrorDetail } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import type { ListStatus } from '@/types/games'
import type { GiftEligibility, GiftEligibilityReason, GiftProvider } from '@/types/gifts'
import { formatGameDateTime } from '@/utils/games'

export interface UseGiftEligibilityOptions {
  onUnauthorized: () => void
  /** 是否允许主动查询好友赠送资格（仅已登录且已绑定 Steam 时为 true）。 */
  canCheckEligibility?: () => boolean
}

export type EligibilityTone = 'ok' | 'warn' | 'error'

export interface EligibilityView {
  loading: boolean
  tone: EligibilityTone
  text: string
  canPurchase: boolean
  showAddFriend: boolean
  reason: GiftEligibilityReason | null
}

const GENERIC_ERROR = '赠送资格检查失败，请稍后重试。'
const PROVIDERS_ERROR = '读取服务账号列表失败，请稍后重试。'

/**
 * 赠送资格：只在已绑定时由页面调用。
 * 展示映射集中在这里，资格条只负责渲染。
 */
export function useGiftEligibility(options: UseGiftEligibilityOptions) {
  const auth = useAuthStore()

  const data = ref<GiftEligibility | null>(null)
  const status = ref<ListStatus>('idle')
  const error = ref('')
  /** 资格接口返回 409「请先绑定」时，页面应回到绑定引导而不是报错。 */
  const requiresBinding = ref(false)

  /** 可选的赠送服务账号；页面在这里选择由哪个账号赠送。 */
  const providers = ref<GiftProvider[]>([])
  const providersStatus = ref<ListStatus>('idle')
  const providersError = ref('')
  const providerId = ref<string | null>(null)

  let sequence = 0
  let disposed = false
  let loadPromise: Promise<void> | null = null
  let providersSequence = 0
  let providersPromise: Promise<void> | null = null

  onBeforeUnmount(() => {
    disposed = true
    sequence += 1
  })

  const selectedProvider = computed(
    () => providers.value.find((item) => item.steam_id === providerId.value) ?? null,
  )

  const view = computed<EligibilityView>(() => {
    if (status.value === 'loading' || status.value === 'idle') {
      return {
        loading: true,
        tone: 'ok',
        text: '正在检查赠送资格…',
        canPurchase: false,
        showAddFriend: false,
        reason: null,
      }
    }

    if (status.value === 'error') {
      return {
        loading: false,
        tone: 'error',
        text: error.value || GENERIC_ERROR,
        // 资格读取失败时允许尝试，后端最终校验。
        canPurchase: true,
        showAddFriend: false,
        reason: null,
      }
    }

    const value = data.value
    if (!value) {
      return {
        loading: false,
        tone: 'warn',
        text: '暂未读取到赠送资格。',
        canPurchase: true,
        showAddFriend: false,
        reason: null,
      }
    }

    switch (value.reason) {
      case 'eligible':
        return {
          loading: false,
          tone: 'ok',
          text:
            value.friendship_days !== null
              ? `已成为好友 ${value.friendship_days} 天，满足赠送条件。`
              : '好友关系满足赠送条件。',
          canPurchase: value.eligible,
          showAddFriend: false,
          reason: value.reason,
        }
      case 'check_disabled':
        return {
          loading: false,
          tone: 'ok',
          text: '好友时长检查已关闭，可直接下单。',
          canPurchase: value.eligible,
          showAddFriend: false,
          reason: value.reason,
        }
      case 'friend_since_unknown':
        return value.eligible
          ? {
              loading: false,
              tone: 'warn',
              text: '无法确认成为好友时间，按当前配置允许下单。',
              canPurchase: true,
              showAddFriend: false,
              reason: value.reason,
            }
          : {
              loading: false,
              tone: 'warn',
              text: '无法确认成为好友时间，暂时无法下单。',
              canPurchase: false,
              showAddFriend: true,
              reason: value.reason,
            }
      case 'not_friend':
        return {
          loading: false,
          tone: 'warn',
          text: '服务账号尚未添加你为好友，暂时无法下单。',
          canPurchase: false,
          showAddFriend: true,
          reason: value.reason,
        }
      case 'friendship_too_recent': {
        const at = formatGameDateTime(value.eligible_at)
        const days =
          value.friendship_days !== null
            ? `已成为好友 ${value.friendship_days} 天，需满 ${value.required_friend_days} 天`
            : `需满 ${value.required_friend_days} 天`
        return {
          loading: false,
          tone: 'warn',
          text: `${days}${at ? `；${at} 后可赠送` : ''}。`,
          canPurchase: value.eligible,
          showAddFriend: false,
          reason: value.reason,
        }
      }
      case 'target_is_provider':
        return {
          loading: false,
          tone: 'warn',
          text: '收礼账号不能同时作为服务账号，请选择其他服务账号。',
          canPurchase: false,
          showAddFriend: false,
          reason: value.reason,
        }
      default:
        return {
          loading: false,
          tone: value.eligible ? 'ok' : 'warn',
          text: value.eligible ? '资格检查通过，可以下单。' : '当前暂不可赠送。',
          canPurchase: value.eligible,
          showAddFriend: !value.eligible,
          reason: value.reason,
        }
    }
  })

  /** 从增强后的 `/steam/gift-providers` 条目直接构造赠送资格视图，省去切账号时的重复查询。 */
  function providerToEligibility(provider: GiftProvider | null): GiftEligibility | null {
    if (!provider) return null
    if (provider.reason === 'unchecked' || provider.reason === 'unavailable') return null
    return {
      eligible: provider.eligible,
      reason: provider.reason,
      service_steam_id: provider.steam_id,
      service_personaname: provider.nickname,
      service_avatar_url: provider.avatar_url,
      friend_since: provider.friend_since ?? null,
      friendship_days: provider.friendship_days,
      required_friend_days: provider.required_friend_days,
      source: provider.source ?? 'unknown',
      eligible_at: provider.eligible_at ?? null,
      checked_at: provider.checked_at ?? new Date().toISOString(),
      balance_status: provider.balance_status,
      balance_cents: provider.balance_cents,
      balance_currency: provider.balance_currency,
      balance_formatted: provider.balance_formatted,
      balance_error: provider.balance_error,
    }
  }

  function applyProviders(list: GiftProvider[]): void {
    providers.value = list
    // 保留当前选择；否则优先选一个当前可赠送的账号，再退回第一个。
    const keep = list.find((item) => item.steam_id === providerId.value)
    const next = keep ?? list.find((item) => item.eligible) ?? list[0] ?? null
    providerId.value = next?.steam_id ?? null
  }

  /** 把单账号实时资格结果同步回 providers 列表，确保列表行里的好友天数与资格状态最新。 */
  function syncProviderFromEligibility(result: GiftEligibility): void {
    const serviceId = result.service_steam_id
    if (!serviceId) return
    const index = providers.value.findIndex((item) => item.steam_id === serviceId)
    if (index < 0) return
    const current = providers.value[index]
    const updated: GiftProvider = {
      ...current,
      eligible: result.eligible,
      reason: result.reason,
      friendship_days: result.friendship_days,
      required_friend_days: result.required_friend_days,
      friend_since: result.friend_since,
      eligible_at: result.eligible_at,
      source: result.source,
      checked_at: result.checked_at,
      error: null,
      balance_status: result.balance_status ?? current.balance_status,
      balance_cents: result.balance_cents ?? current.balance_cents,
      balance_currency: result.balance_currency ?? current.balance_currency,
      balance_formatted: result.balance_formatted ?? current.balance_formatted,
      balance_error: result.balance_error ?? current.balance_error,
    }
    const next = providers.value.slice()
    next[index] = updated
    providers.value = next
  }

  function loadProviders(refresh = false): Promise<void> {
    const token = auth.session?.accessToken ?? null
    if (providersPromise && !refresh) return providersPromise

    const mySequence = ++providersSequence
    providersStatus.value = 'loading'
    providersError.value = ''

    const task = (async () => {
      try {
        const list = await fetchGiftProviders(token)
        if (disposed || mySequence !== providersSequence) return
        applyProviders(Array.isArray(list) ? list : [])
        providersStatus.value = 'ready'
      } catch (caught) {
        if (disposed || mySequence !== providersSequence) return
        if (caught instanceof ApiError && caught.status === 401) {
          providersStatus.value = 'idle'
          options.onUnauthorized()
          return
        }
        providersError.value =
          caught instanceof ApiError ? caught.message : PROVIDERS_ERROR
        providersStatus.value = 'error'
      }
    })()

    providersPromise = task
    void task.finally(() => {
      if (providersPromise === task) providersPromise = null
    })
    return task
  }

  function clearProviders(): void {
    providersSequence += 1
    providersPromise = null
    providers.value = []
    providersStatus.value = 'idle'
    providersError.value = ''
    providerId.value = null
  }

  /** 切换服务账号；优先消费增强后的 providers 列表字段，仅当状态未核验时才请求单账号接口。 */
  function selectProvider(steamId: string): void {
    if (providerId.value === steamId) return
    providerId.value = steamId
    const token = auth.session?.accessToken
    const canCheck = options.canCheckEligibility ? options.canCheckEligibility() : true
    if (!token || !canCheck) {
      return
    }
    const matched = providers.value.find((item) => item.steam_id === steamId) ?? null
    const derived = providerToEligibility(matched)
    if (derived) {
      sequence += 1
      data.value = derived
      status.value = 'ready'
      error.value = ''
      requiresBinding.value = false
      return
    }
    const mySequence = ++sequence
    const task = run(mySequence, false)
    loadPromise = task
    void task.finally(() => {
      if (loadPromise === task) loadPromise = null
    })
  }

  async function run(mySequence: number, refresh: boolean): Promise<void> {
    const token = auth.session?.accessToken
    if (!token) {
      clear()
      return
    }

    // 首次进入/刷新时先拿到可选服务账号，资格检查才能带上用户的选择。
    // 全部账号都「未检查」或「暂时不可用」时也重读一次（例如刚登录/刚绑定完成）。
    if (
      providers.value.length === 0 ||
      refresh ||
      providers.value.every(
        (item) => item.reason === 'unavailable' || item.reason === 'unchecked',
      )
    ) {
      await loadProviders(refresh)
      if (disposed || mySequence !== sequence) return
      if (!auth.session?.accessToken) {
        clear()
        return
      }
    }

    // 非强制刷新场景：若 /steam/gift-providers 已携带完整资格字段，直接消费，省去一次串行请求。
    if (!refresh) {
      const derived = providerToEligibility(selectedProvider.value)
      if (derived) {
        data.value = derived
        status.value = 'ready'
        error.value = ''
        requiresBinding.value = false
        return
      }
    }

    status.value = 'loading'
    error.value = ''
    requiresBinding.value = false

    try {
      const result = await fetchGiftEligibility(token, refresh, providerId.value)
      if (disposed || mySequence !== sequence) return
      data.value = result
      syncProviderFromEligibility(result)
      status.value = 'ready'
      error.value = ''
    } catch (caught) {
      if (disposed || mySequence !== sequence) return
      if (caught instanceof ApiError && caught.status === 401) {
        data.value = null
        status.value = 'idle'
        options.onUnauthorized()
        return
      }
      if (
        caught instanceof ApiError &&
        caught.status === 409 &&
        (apiErrorCode(caught.payload) === 'steam_not_bound' ||
          readErrorDetail(caught.payload) === 'Bind a Steam account first')
      ) {
        // 不当作错误弹窗；页面据此回到绑定引导。
        data.value = null
        status.value = 'idle'
        error.value = ''
        requiresBinding.value = true
        return
      }
      data.value = null
      error.value =
        caught instanceof ApiError ? caught.message : GENERIC_ERROR
      status.value = 'error'
    }
  }

  function load(refresh = false): Promise<void> {
    const token = auth.session?.accessToken
    if (!token) {
      clear()
      return Promise.resolve()
    }
    if (loadPromise && !refresh) return loadPromise

    const mySequence = ++sequence
    const task = run(mySequence, refresh)
    loadPromise = task
    void task.finally(() => {
      if (loadPromise === task) loadPromise = null
    })
    return task
  }

  function clearFriendState(): void {
    sequence += 1
    loadPromise = null
    data.value = null
    status.value = 'idle'
    error.value = ''
    requiresBinding.value = false
  }

  function clear(): void {
    clearFriendState()
    clearProviders()
  }

  /** 针对指定服务账号执行一次实时回源刷新并更新对应行（例如刷新非当前选中的待通过好友账号）。 */
  async function refreshProvider(targetSteamId: string): Promise<void> {
    const token = auth.session?.accessToken
    if (!token || !targetSteamId) return
    try {
      const result = await fetchGiftEligibility(token, true, targetSteamId)
      if (disposed) return
      syncProviderFromEligibility(result)
      if (providerId.value === targetSteamId) {
        data.value = result
        status.value = 'ready'
        error.value = ''
      }
    } catch (caught) {
      if (disposed) return
      if (caught instanceof ApiError && caught.status === 401) {
        options.onUnauthorized()
      }
    }
  }

  return {
    data,
    status,
    error,
    requiresBinding,
    providers,
    providersStatus,
    providersError,
    providerId,
    selectedProvider,
    selectProvider,
    loadProviders,
    refreshProvider,
    view,
    load,
    clear,
    clearFriendState,
  }
}
