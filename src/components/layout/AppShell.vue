<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'

import LoginDialog from '@/components/auth/LoginDialog.vue'
import SteamBindDialog from '@/components/steam/SteamBindDialog.vue'
import { provideIdentityGate, type IdentityGate } from '@/composables/useIdentityGate'
import { useAuthStore } from '@/stores/auth'
import { useFeaturesStore } from '@/stores/features'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { SteamAccount } from '@/types/steam'

const auth = useAuthStore()
const steamBinding = useSteamBindingStore()
const features = useFeaturesStore()
const route = useRoute()

const loginOpen = ref(false)
const bindOpen = ref(false)
const bindContext = ref<'checkout'>('checkout')

let loginWait: Promise<boolean> | null = null
let loginResolve: ((ok: boolean) => void) | null = null
let bindWait: Promise<SteamAccount | null> | null = null
let bindResolve: ((account: SteamAccount | null) => void) | null = null
let pendingBind: Promise<SteamAccount | null> | null = null

const username = computed(() => auth.session?.username ?? '')
const userInitial = computed(() => username.value.slice(0, 1).toUpperCase() || '?')
const token = computed(() => auth.session?.accessToken ?? '')
const isAwards = computed(() => route.path === '/')
const isGames = computed(() => route.path === '/games')
const isAccount = computed(() => route.path === '/account')

onMounted(async () => {
  // 公开开关先加载，不依赖登录恢复。
  void features.load()
  await auth.restore()
  if (auth.isAuthenticated) void steamBinding.load()
})

watch(
  () => auth.isAuthenticated,
  (authenticated) => {
    if (authenticated) return
    steamBinding.clear()
    settleBind(null)
  },
)

watch(
  () => steamBinding.authRequired,
  () => {
    handleUnauthorized()
  },
)

function settleLogin(ok: boolean): void {
  const resolve = loginResolve
  loginResolve = null
  loginWait = null
  loginOpen.value = false
  resolve?.(ok)
}

function settleBind(account: SteamAccount | null): void {
  const resolve = bindResolve
  bindResolve = null
  bindWait = null
  bindOpen.value = false
  resolve?.(account)
}

function openLogin(): Promise<boolean> {
  if (auth.isAuthenticated) return Promise.resolve(true)
  if (loginWait) return loginWait
  // 登录与绑定弹层互斥。
  if (bindWait) settleBind(null)

  loginWait = new Promise<boolean>((resolve) => {
    loginResolve = resolve
  })
  loginOpen.value = true
  return loginWait
}

function openBind(): Promise<SteamAccount | null> {
  if (bindWait) return bindWait
  if (loginWait) settleLogin(false)

  bindWait = new Promise<SteamAccount | null>((resolve) => {
    bindResolve = resolve
  })
  bindOpen.value = true
  return bindWait
}

type BindingProbe = 'bound' | 'unbound' | 'error' | 'unknown'

async function probeBinding(): Promise<BindingProbe> {
  if (steamBinding.status === 'bound' && steamBinding.account) return 'bound'
  if (steamBinding.status === 'idle' || steamBinding.status === 'loading') {
    await steamBinding.load()
  }
  if (steamBinding.status === 'bound' && steamBinding.account) return 'bound'
  if (steamBinding.status === 'unbound') return 'unbound'
  if (steamBinding.status === 'error') return 'error'
  return 'unknown'
}

async function runPromptBind(): Promise<SteamAccount | null> {
  if (!auth.isAuthenticated) {
    const loggedIn = await openLogin()
    if (!loggedIn) return null
  }

  let probe = await probeBinding()

  // 读取绑定状态时 Token 过期：重新登录后再判断一次。
  if (!auth.isAuthenticated) {
    const loggedIn = await openLogin()
    if (!loggedIn) return null
    probe = await probeBinding()
  }

  if (probe === 'bound') return steamBinding.account
  if (probe !== 'unbound') return null
  return openBind()
}

function promptBind(options?: { context?: 'checkout' }): Promise<SteamAccount | null> {
  if (pendingBind) return pendingBind

  bindContext.value = options?.context ?? 'checkout'
  const task = runPromptBind()
  pendingBind = task
  task.then(
    () => {
      if (pendingBind === task) pendingBind = null
    },
    () => {
      if (pendingBind === task) pendingBind = null
    },
  )
  return task
}

function onLoginSuccess(): void {
  settleLogin(true)
  void steamBinding.load()
}

function onLoginClose(): void {
  settleLogin(false)
}

function onBindBound(account: SteamAccount): void {
  steamBinding.setBound(account)
  settleBind(account)
}

function onBindCancel(): void {
  settleBind(null)
}

function handleUnauthorized(): void {
  auth.clearSession()
  steamBinding.clear()
  settleBind(null)
  // 先让绑定遮罩完成关闭与滚动解锁，再打开登录，避免两个锁滚动互相覆盖。
  void nextTick(() => {
    void openLogin()
  })
}

function onBindUnauthorized(): void {
  settleBind(null)
  handleUnauthorized()
}

function onBindConflict(): void {
  settleBind(null)
  void steamBinding.load(true)
}

async function onLogout(): Promise<void> {
  await auth.logout()
  steamBinding.clear()
}

const gate: IdentityGate = { promptBind, openLogin, handleUnauthorized }
provideIdentityGate(gate)
</script>

<template>
  <div class="sn-shell">
    <header class="sn-appbar">
      <RouterLink to="/" class="sn-brand">SteamNest</RouterLink>

      <nav class="sn-nav" aria-label="主导航">
        <RouterLink to="/" class="sn-nav-item" :class="{ 'is-active': isAwards }">
          社区荣誉
        </RouterLink>
        <RouterLink to="/games" class="sn-nav-item" :class="{ 'is-active': isGames }">
          游戏
        </RouterLink>
        <RouterLink to="/account" class="sn-nav-item" :class="{ 'is-active': isAccount }">
          账号
        </RouterLink>
      </nav>

      <div class="sn-appbar-right">
        <template v-if="auth.isAuthenticated">
          <RouterLink
            to="/account"
            class="sn-user-chip"
            :aria-label="username ? `账号：${username}` : '账号中心'"
          >
            <span class="sn-avatar" aria-hidden="true">{{ userInitial }}</span>
            <span class="sn-user-name">{{ username }}</span>
          </RouterLink>
          <button class="sn-logout" type="button" @click="onLogout">退出登录</button>
        </template>
      </div>
    </header>

    <main class="sn-page">
      <RouterView />
    </main>

    <LoginDialog :open="loginOpen" @close="onLoginClose" @success="onLoginSuccess" />
    <SteamBindDialog
      :open="bindOpen"
      :token="token"
      :context="bindContext"
      @close="onBindCancel"
      @bound="onBindBound"
      @unauthorized="onBindUnauthorized"
      @conflict="onBindConflict"
    />
  </div>
</template>

<style scoped>
.sn-shell {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  background: var(--sn-bg, #141415);
  color: var(--sn-text, #ededed);
  font-family: var(--sn-font, "Inter", "Segoe UI Variable Text", "Segoe UI", "PingFang SC",
    "HarmonyOS Sans SC", "Microsoft YaHei", system-ui, sans-serif);
  font-weight: var(--sn-w-body, 380);
  font-variant-numeric: tabular-nums;
}

.sn-appbar {
  position: sticky;
  top: 0;
  z-index: 30;
  display: flex;
  flex: none;
  align-items: center;
  gap: 26px;
  height: 56px;
  padding: 0 24px;
  background: var(--sn-band, #171718);
}

.sn-brand {
  display: flex;
  align-items: center;
  gap: 9px;
  color: var(--sn-text, #ededed);
  font-size: 14px;
  font-weight: var(--sn-w-strong, 520);
  letter-spacing: -0.01em;
  text-decoration: none;
  white-space: nowrap;
}

.sn-brand::before {
  content: "";
  width: 9px;
  height: 9px;
  border: 1.5px solid var(--sn-accent, #e2603c);
  border-radius: 2px;
  transform: rotate(45deg);
}

.sn-nav {
  display: flex;
  align-items: stretch;
  gap: 20px;
  height: 56px;
  min-width: 0;
}

.sn-nav-item {
  position: relative;
  display: flex;
  align-items: center;
  color: var(--sn-text-3, #85858b);
  font-size: 13px;
  text-decoration: none;
  white-space: nowrap;
  transition: color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-nav-item:hover {
  color: var(--sn-text-2, #a1a1a6);
}

.sn-nav-item.is-active {
  color: var(--sn-text, #ededed);
  font-weight: var(--sn-w-medium, 460);
}

.sn-nav-item.is-active::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 2px;
  border-radius: 1px;
  background: var(--sn-accent, #e2603c);
}

.sn-appbar-right {
  display: flex;
  flex: none;
  align-items: center;
  gap: 9px;
  margin-left: auto;
}

.sn-user-chip {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 3px 4px;
  border-radius: 8px;
  color: var(--sn-text-2, #a1a1a6);
  font-size: 12.5px;
  text-decoration: none;
}

.sn-user-name {
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sn-avatar {
  display: grid;
  flex: none;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: var(--sn-accent-soft, rgba(226, 96, 60, 0.14));
  color: var(--sn-accent, #e2603c);
  font-size: 11px;
  font-weight: var(--sn-w-medium, 460);
}

.sn-logout {
  flex: none;
  height: 32px;
  padding: 0 12px;
  border: 0;
  border-radius: 8px;
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
  font: inherit;
  font-size: 12px;
  font-weight: var(--sn-w-medium, 460);
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-logout:hover {
  background: var(--sn-step-4, #333336);
}

.sn-brand:focus-visible,
.sn-nav-item:focus-visible,
.sn-user-chip:focus-visible,
.sn-logout:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 3px;
}

.sn-page {
  flex: 1;
  background:
    radial-gradient(
      120% 78% at 50% -12%,
      var(--sn-accent-glow, rgba(226, 96, 60, 0.055)),
      transparent 58%
    ),
    var(--sn-bg, #141415);
}

@media (max-width: 700px) {
  .sn-appbar {
    gap: 12px;
    padding: 0 16px;
  }

  .sn-nav {
    gap: 14px;
  }
}

@media (max-width: 560px) {
  .sn-appbar {
    gap: 10px;
    padding: 0 12px;
  }

  .sn-nav {
    gap: 10px;
  }

  .sn-user-name {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sn-nav-item,
  .sn-logout {
    transition: none;
  }
}
</style>
