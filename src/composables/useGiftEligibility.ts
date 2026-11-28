import { computed, onBeforeUnmount, ref } from 'vue'

import { fetchGiftEligibility } from '@/api/games'
import { ApiError } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import type { ListStatus } from '@/types/games'
import type { GiftEligibility, GiftEligibilityReason } from '@/types/gifts'
import { formatGameDateTime } from '@/utils/games'

export interface UseGiftEligibilityOptions {
  onUnauthorized: () => void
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

  let sequence = 0
  let disposed = false
  let loadPromise: Promise<void> | null = null

  onBeforeUnmount(() => {
    disposed = true
    sequence += 1
  })

  const serviceSteamId = computed(() => data.value?.service_steam_id ?? null)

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

  function detailOf(payload: unknown): string {
    if (payload && typeof payload === 'object' && 'detail' in payload) {
      const detail = (payload as { detail?: unknown }).detail
      if (typeof detail === 'string') return detail
    }
    return ''
  }

  async function run(mySequence: number, refresh: boolean): Promise<void> {
    const token = auth.session?.accessToken
    if (!token) {
      clear()
      return
    }

    status.value = 'loading'
    error.value = ''
    requiresBinding.value = false

    try {
      const result = await fetchGiftEligibility(token, refresh)
      if (disposed || mySequence !== sequence) return
      data.value = result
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
        detailOf(caught.payload) === 'Bind a Steam account first'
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

  function clear(): void {
    sequence += 1
    loadPromise = null
    data.value = null
    status.value = 'idle'
    error.value = ''
    requiresBinding.value = false
  }

  return {
    data,
    status,
    error,
    requiresBinding,
    serviceSteamId,
    view,
    load,
    clear,
  }
}
