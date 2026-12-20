import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import { provideIdentityGate, type IdentityGate, type PromptBindOptions } from '@/composables/useIdentityGate'
import { useToast } from '@/framework'
import { useAuthStore } from '@/stores/auth'
import { useAwardAssetsStore } from '@/stores/awardAssets'
import { useFeaturesStore } from '@/stores/features'
import { useSteamBindingStore } from '@/stores/steamBinding'
import { useSteamLibraryStore } from '@/stores/steamLibrary'
import type { SteamAccount } from '@/types/steam'
import { isAvatarEntryComplete } from '@/utils/avatars'

type SteamBindingProbeResult = 'bound' | 'unbound' | 'error' | 'unknown'
type MobileAccountState = 'loading' | 'anonymous' | 'bound' | 'unbound' | 'error'
/** 应用外壳：响应全局 401 与登录/Steam 绑定门控，预热功能开关与媒资清单。 */
export function useAppShellLogic() {
  const route = useRoute()
  const authStore = useAuthStore()
  const steamBindingStore = useSteamBindingStore()
  const steamLibraryStore = useSteamLibraryStore()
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
  const accessToken = computed(() => authStore.validatedSession?.accessToken ?? '')
  // 顶栏右侧只读投影：会话校验中与绑定读取中一律保持 loading，error 绝不当成 unbound。
  const mobileAccountState = computed<MobileAccountState>(() => {
    if (authStore.sessionStatus === 'validating') return 'loading'
    if (authStore.sessionStatus !== 'authenticated' || !authStore.validatedSession) return 'anonymous'
    if (steamBindingStore.status === 'bound' && steamBindingStore.account) return 'bound'
    if (steamBindingStore.status === 'unbound') return 'unbound'
    if (steamBindingStore.status === 'error') return 'error'
    return 'loading'
  })
  const isAccountRoute = computed(() => route.name === 'account')
  const mobileAccount = computed(() => (mobileAccountState.value === 'bound' ? steamBindingStore.account : null))
  const mobileAccountSteamId = computed(() => mobileAccount.value?.steam_id ?? '')
  const mobileAccountAvatarSrc = computed(() => {
    const account = mobileAccount.value
    if (!account) return null
    return account.avatar_url || awardAssetsStore.userAvatar(account.steam_id) || null
  })
  const mobileAccountName = computed(() => {
    const account = mobileAccount.value
    if (!account) return ''
    return account.personaname || awardAssetsStore.userName(account.steam_id) || account.steam_id
  })
  // 绑定状态晚于应用启动时，清单条目可能只有名称或只有路径：缺任一字段都补拉一次。
  watch(() => boundSteamId.value, (steamId) => {
    if (steamId && !isAvatarEntryComplete(awardAssetsStore.users, steamId)) void awardAssetsStore.refreshAvatars()
  }, { immediate: true })
  // 网站加载恢复会话、登录或新绑定 Steam 后，立即在后台同步一次当前访问的公开游戏库存。
  watch(
    () => [
      authStore.sessionStatus, authStore.sessionEpoch, steamBindingStore.status,
      steamBindingStore.account?.steam_id ?? '', featuresStore.status, featuresStore.enabled('game_shop'),
    ] as const,
    ([sessionStatus, , bindingStatus, boundId, featuresStatus, gameShopEnabled]) => {
      if (sessionStatus !== 'authenticated' || bindingStatus !== 'bound' || !boundId) {
        steamLibraryStore.clear()
        return
      }
      if (featuresStatus === 'ready' && gameShopEnabled) void steamLibraryStore.load()
    },
    { immediate: true },
  )
  onMounted(() => {
    void featuresStore.load()
    void awardAssetsStore.ensureLoaded()
    void authStore.restore().then(() => {
      if (authStore.sessionStatus === 'authenticated' && steamBindingStore.status === 'idle') void steamBindingStore.load()
    })
  })
  // 账号切换 / 登出：作废旧账号的绑定状态与弹层，避免迟到的绑定流程延续到新账号。
  watch(() => authStore.sessionEpoch, () => {
    steamBindingStore.clear()
    settleSteamBindDialog(null)
    if (pendingLoginPromise && authStore.sessionStatus === 'authenticated') settleLoginDialog(true)
  })
  watch(() => authStore.sessionKey, (key) => {
    if (!key) return
    if (steamBindingStore.status === 'idle') void steamBindingStore.load()
    if (pendingLoginPromise) settleLoginDialog(true)
  }, { immediate: true })
  watch(() => authStore.unauthorizedSignal, () => {
    steamBindingStore.clear()
    settleSteamBindDialog(null)
    void nextTick().then(() => { void openLogin() })
  })
  function settleLoginDialog(loginSucceeded: boolean): void {
    resolvePendingLogin?.(loginSucceeded)
    resolvePendingLogin = null
    pendingLoginPromise = null
    isLoginDialogOpen.value = false
  }
  function settleSteamBindDialog(boundAccount: SteamAccount | null): void {
    resolvePendingSteamBind?.(boundAccount)
    resolvePendingSteamBind = null
    pendingSteamBindPromise = null
    isSteamBindDialogOpen.value = false
  }
  async function openLogin(): Promise<boolean> {
    if (authStore.sessionStatus === 'validating') await authStore.restore()
    if (authStore.validatedSession) return true
    if (pendingLoginPromise) return pendingLoginPromise
    if (pendingSteamBindPromise) settleSteamBindDialog(null)
    pendingLoginPromise = new Promise<boolean>((resolve) => { resolvePendingLogin = resolve })
    isLoginDialogOpen.value = true
    return pendingLoginPromise
  }
  function openSteamBindDialog(): Promise<SteamAccount | null> {
    if (pendingSteamBindPromise) return pendingSteamBindPromise
    if (pendingLoginPromise) settleLoginDialog(false)
    pendingSteamBindPromise = new Promise<SteamAccount | null>((resolve) => { resolvePendingSteamBind = resolve })
    isSteamBindDialogOpen.value = true
    return pendingSteamBindPromise
  }
  async function probeSteamBinding(): Promise<SteamBindingProbeResult> {
    if (steamBindingStore.status === 'bound' && steamBindingStore.account) return 'bound'
    // 历史加载失败（error）时主动强刷重试，绝不把网络抖动降级成未绑定或静默无响应。
    if (['idle', 'loading', 'error'].includes(steamBindingStore.status)) await steamBindingStore.load(steamBindingStore.status === 'error')
    if (steamBindingStore.status === 'bound' && steamBindingStore.account) return 'bound'
    if (steamBindingStore.status === 'unbound') return 'unbound'
    if (steamBindingStore.status === 'error') {
      toast.show(steamBindingStore.error || '读取 Steam 绑定状态失败，请稍后重试。', 'error')
      return 'error'
    }
    return 'unknown'
  }
  async function executePromptBindFlow(): Promise<SteamAccount | null> {
    if (authStore.sessionStatus === 'validating') await authStore.restore()
    if (!authStore.validatedSession) if (!(await openLogin())) return null
    let probeResult = await probeSteamBinding()
    if (!authStore.validatedSession) {
      if (!(await openLogin())) return null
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
    const clear = () => { if (activePromptBindTask === bindTask) activePromptBindTask = null }
    bindTask.then(clear, clear)
    return bindTask
  }
  function handleLoginSuccess(): void {
    settleLoginDialog(true)
    if (authStore.sessionStatus === 'authenticated' && steamBindingStore.status === 'idle') void steamBindingStore.load()
  }
  const identityGate: IdentityGate = {
    promptBind,
    openLogin,
    handleUnauthorized: () => authStore.handleUnauthorizedSession(),
  }
  provideIdentityGate(identityGate)
  return {
    accessToken, isLoginDialogOpen, isSteamBindDialogOpen, steamBindContext, handleLoginSuccess,
    isAccountRoute, mobileAccountState, mobileAccountSteamId, mobileAccountAvatarSrc, mobileAccountName,
    handleMobileLogin: () => void openLogin(),
    handleLoginClose: () => settleLoginDialog(false),
    handleSteamBindCompleted: (account: SteamAccount) => {
      steamBindingStore.setBound(account)
      settleSteamBindDialog(account)
    },
    handleSteamBindCancel: () => settleSteamBindDialog(null),
    handleSteamBindUnauthorized: () => {
      settleSteamBindDialog(null)
      authStore.handleUnauthorizedSession()
    },
    handleSteamBindConflict: () => {
      settleSteamBindDialog(null)
      void steamBindingStore.load(true)
    },
  }
}