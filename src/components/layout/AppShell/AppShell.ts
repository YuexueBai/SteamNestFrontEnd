import { computed, nextTick, onMounted, ref, watch } from 'vue'

import { configureHttp } from '@/api/http'
import {
  provideIdentityGate,
  type IdentityGate,
  type PromptBindOptions,
} from '@/composables/useIdentityGate'
import { useAlipayPaymentStore } from '@/stores/alipayPayment'
import { useAuthStore } from '@/stores/auth'
import { useAwardAssetsStore } from '@/stores/awardAssets'
import { useFeaturesStore } from '@/stores/features'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { SteamAccount } from '@/types/steam'

type SteamBindingProbeResult = 'bound' | 'unbound' | 'error' | 'unknown'

/**
 * 应用外壳执行逻辑：
 * 统一挂载 HTTP 令牌读取与全局登录/Steam 绑定门控。
 */
export function useAppShellLogic() {
  const authStore = useAuthStore()
  const alipayPaymentStore = useAlipayPaymentStore()
  const steamBindingStore = useSteamBindingStore()
  const awardAssetsStore = useAwardAssetsStore()
  const featuresStore = useFeaturesStore()

  configureHttp({
    getToken: () => authStore.session?.accessToken ?? null,
  })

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
    // 公开开关与头像清单不参与首屏判定。
    void featuresStore.load()
    void awardAssetsStore.ensureLoaded()
    // 会话已在 store 创建时同步水合；GET /auth/me 顺带水合 steamBinding，仅未就绪时兜底补拉。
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
    () => steamBindingStore.authRequired,
    () => {
      handleUnauthorized()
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
    // 登录与绑定弹层互斥。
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
    if (steamBindingStore.status === 'idle' || steamBindingStore.status === 'loading') {
      await steamBindingStore.load()
    }
    if (steamBindingStore.status === 'bound' && steamBindingStore.account) return 'bound'
    if (steamBindingStore.status === 'unbound') return 'unbound'
    if (steamBindingStore.status === 'error') return 'error'
    return 'unknown'
  }

  async function executePromptBindFlow(): Promise<SteamAccount | null> {
    if (!authStore.isAuthenticated) {
      const loginSucceeded = await openLogin()
      if (!loginSucceeded) return null
    }

    let probeResult = await probeSteamBinding()

    // 读取绑定状态时 Token 过期：重新登录后再判断一次。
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
    const wasAuthenticated = authStore.isAuthenticated
    authStore.clearSession()
    steamBindingStore.clear()
    settleSteamBindDialog(null)
    // 启动校验尚未完成时由 auth.restore 统一收尾，不在冷启动阶段主动弹登录。
    if (!wasAuthenticated || !authStore.restored) return
    // 先让绑定遮罩完成关闭与滚动解锁，再打开登录，避免两个锁滚动互相覆盖。
    void nextTick(() => {
      void openLogin()
    })
  }

  function handleSteamBindUnauthorized(): void {
    settleSteamBindDialog(null)
    handleUnauthorized()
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
