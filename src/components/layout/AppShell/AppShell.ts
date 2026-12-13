import { computed, nextTick, onMounted, ref, watch } from 'vue'

import { fetchPaymentConfig } from '@/api/payments'
import {
  provideIdentityGate,
  type IdentityGate,
  type PromptBindOptions,
} from '@/composables/useIdentityGate'
import { useToast } from '@/framework'
import { useAlipayPaymentStore } from '@/stores/alipayPayment'
import { useAuthStore } from '@/stores/auth'
import { useAwardAssetsStore } from '@/stores/awardAssets'
import { useFeaturesStore } from '@/stores/features'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { SteamAccount } from '@/types/steam'

type SteamBindingProbeResult = 'bound' | 'unbound' | 'error' | 'unknown'

/**
 * 应用外壳执行逻辑：
 * 响应全局 401 信号与登录/Steam 绑定门控，预热功能开关、支付模式与媒资清单。
 */
export function useAppShellLogic() {
  const authStore = useAuthStore()
  const alipayPaymentStore = useAlipayPaymentStore()
  const steamBindingStore = useSteamBindingStore()
  const awardAssetsStore = useAwardAssetsStore()
  const featuresStore = useFeaturesStore()
  const toast = useToast()

  const isLoginDialogOpen = ref(false)
  const isSteamBindDialogOpen = ref(false)
  const steamBindContext = ref<'account' | 'checkout'>('checkout')

  let pendingLoginPromise: Promise<boolean> | null = null
  let resolvePendingLogin: ((isAuthenticated: boolean) => void) | null = null
  let pendingSteamBindPromise: Promise<SteamAccount | null> | null = null
  let resolvePendingSteamBind: ((account: SteamAccount | null) => void) | null = null
  let activePromptBindTask: Promise<SteamAccount | null> | null = null

  const boundSteamId = computed(() => steamBindingStore.account?.steam_id ?? '')
  const accessToken = computed(() => authStore.session?.accessToken ?? '')

  // 绑定状态晚于应用启动时，清单可能还没有该用户的头像/名称：补拉一次。
  watch(
    () => boundSteamId.value,
    (steamId) => {
      if (steamId && !awardAssetsStore.users[steamId]) {
        void awardAssetsStore.refreshAvatars()
      }
    },
    { immediate: true },
  )

  onMounted(() => {
    void featuresStore.load()
    void awardAssetsStore.ensureLoaded()
    // 预热支付模式配置，使 PC 端点击确认下单时可直接判断是否同步预开支付宝新标签页。
    void fetchPaymentConfig().catch(() => undefined)
    void authStore.restore().then(() => {
      if (authStore.isAuthenticated && steamBindingStore.status === 'idle') {
        void steamBindingStore.load()
      }
    })
  })

  watch(
    () => authStore.isAuthenticated,
    (authenticated) => {
      if (authenticated) return
      alipayPaymentStore.close()
      steamBindingStore.clear()
      settleSteamBindDialog(null)
    },
  )

  watch(
    () => authStore.unauthorizedSignal,
    () => {
      alipayPaymentStore.close()
      steamBindingStore.clear()
      settleSteamBindDialog(null)
      void nextTick(() => {
        void openLogin()
      })
    },
  )

  function settleLoginDialog(loginSucceeded: boolean): void {
    const resolve = resolvePendingLogin
    resolvePendingLogin = null
    pendingLoginPromise = null
    isLoginDialogOpen.value = false
    resolve?.(loginSucceeded)
  }

  function settleSteamBindDialog(boundAccount: SteamAccount | null): void {
    const resolve = resolvePendingSteamBind
    resolvePendingSteamBind = null
    pendingSteamBindPromise = null
    isSteamBindDialogOpen.value = false
    resolve?.(boundAccount)
  }

  function openLogin(): Promise<boolean> {
    if (authStore.isAuthenticated) return Promise.resolve(true)
    if (pendingLoginPromise) return pendingLoginPromise
    if (pendingSteamBindPromise) settleSteamBindDialog(null)

    pendingLoginPromise = new Promise<boolean>((resolve) => {
      resolvePendingLogin = resolve
    })
    isLoginDialogOpen.value = true
    return pendingLoginPromise
  }

  function openSteamBindDialog(): Promise<SteamAccount | null> {
    if (pendingSteamBindPromise) return pendingSteamBindPromise
    if (pendingLoginPromise) settleLoginDialog(false)

    pendingSteamBindPromise = new Promise<SteamAccount | null>((resolve) => {
      resolvePendingSteamBind = resolve
    })
    isSteamBindDialogOpen.value = true
    return pendingSteamBindPromise
  }

  async function probeSteamBinding(): Promise<SteamBindingProbeResult> {
    if (steamBindingStore.status === 'bound' && steamBindingStore.account) return 'bound'
    // 历史加载失败（error）时主动强刷重试，绝不把网络抖动降级成未绑定或静默无响应。
    if (
      steamBindingStore.status === 'idle' ||
      steamBindingStore.status === 'loading' ||
      steamBindingStore.status === 'error'
    ) {
      await steamBindingStore.load(steamBindingStore.status === 'error')
    }
    if (steamBindingStore.status === 'bound' && steamBindingStore.account) return 'bound'
    if (steamBindingStore.status === 'unbound') return 'unbound'
    if (steamBindingStore.status === 'error') {
      toast.show(steamBindingStore.error || '读取 Steam 绑定状态失败，请稍后重试。', 'error')
      return 'error'
    }
    return 'unknown'
  }

  async function executePromptBindFlow(): Promise<SteamAccount | null> {
    if (!authStore.isAuthenticated) {
      const loginSucceeded = await openLogin()
      if (!loginSucceeded) return null
    }

    let probeResult = await probeSteamBinding()

    if (!authStore.isAuthenticated) {
      const loginSucceeded = await openLogin()
      if (!loginSucceeded) return null
      probeResult = await probeSteamBinding()
    }

    if (probeResult === 'bound') return steamBindingStore.account
    if (probeResult !== 'unbound') return null
    return openSteamBindDialog()
  }

  function promptBind(options?: PromptBindOptions): Promise<SteamAccount | null> {
    if (activePromptBindTask) return activePromptBindTask

    steamBindContext.value = options?.context ?? 'checkout'
    const bindTask = executePromptBindFlow()
    activePromptBindTask = bindTask
    bindTask.then(
      () => {
        if (activePromptBindTask === bindTask) activePromptBindTask = null
      },
      () => {
        if (activePromptBindTask === bindTask) activePromptBindTask = null
      },
    )
    return bindTask
  }

  function handleLoginSuccess(): void {
    settleLoginDialog(true)
    void steamBindingStore.load()
  }

  function handleLoginClose(): void {
    settleLoginDialog(false)
  }

  function handleSteamBindCompleted(account: SteamAccount): void {
    steamBindingStore.setBound(account)
    settleSteamBindDialog(account)
  }

  function handleSteamBindCancel(): void {
    settleSteamBindDialog(null)
  }

  function handleUnauthorized(): void {
    authStore.handleUnauthorizedSession()
  }

  function handleSteamBindUnauthorized(): void {
    settleSteamBindDialog(null)
    authStore.handleUnauthorizedSession()
  }

  function handleSteamBindConflict(): void {
    settleSteamBindDialog(null)
    void steamBindingStore.load(true)
  }

  const identityGate: IdentityGate = {
    promptBind,
    openLogin,
    handleUnauthorized,
  }
  provideIdentityGate(identityGate)

  return {
    accessToken,
    isLoginDialogOpen,
    isSteamBindDialogOpen,
    steamBindContext,
    handleLoginSuccess,
    handleLoginClose,
    handleSteamBindCompleted,
    handleSteamBindCancel,
    handleSteamBindUnauthorized,
    handleSteamBindConflict,
  }
}
