<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router'

import LoginDialog from '@/components/auth/LoginDialog/LoginDialog.vue'
import VectorFieldBackground from '@/components/layout/VectorFieldBackground/VectorFieldBackground.vue'
import SteamBindDialog from '@/components/steam/SteamBindDialog/SteamBindDialog.vue'
import SteamUserAvatar from '@/components/steam/SteamUserAvatar/SteamUserAvatar.vue'
import { ToastHost } from '@/framework'

import { useAppShellLogic } from './AppShell'

const {
  accessToken, isLoginDialogOpen, isSteamBindDialogOpen, steamBindContext, handleLoginSuccess,
  handleLoginClose, handleSteamBindCompleted, handleSteamBindCancel, handleSteamBindUnauthorized,
  handleSteamBindConflict, isAccountRoute, mobileAccountState, mobileAccountSteamId,
  mobileAccountAvatarSrc, mobileAccountName, handleMobileLogin,
} = useAppShellLogic()
</script>

<template>
  <div class="app-shell">
    <VectorFieldBackground />
    <header class="app-header">
      <RouterLink to="/games" class="app-brand sn-focus sn-focus--3">SteamNest</RouterLink>
      <div v-if="!isAccountRoute" class="app-header__account">
        <span v-if="mobileAccountState === 'loading'" class="app-header__account-skeleton" aria-hidden="true" />
        <button v-else-if="mobileAccountState === 'anonymous'" class="app-header__login sn-btn sn-btn--paper sn-focus sn-focus--3" type="button" @click="handleMobileLogin">登录</button>
        <RouterLink v-else-if="mobileAccountState === 'bound'" to="/account" class="app-header__avatar-link sn-focus sn-focus--3" aria-label="前往账号中心" title="前往账号中心">
          <SteamUserAvatar :steam-id="mobileAccountSteamId" :src="mobileAccountAvatarSrc" :name="mobileAccountName" :size="28" />
        </RouterLink>
        <RouterLink v-else-if="mobileAccountState === 'unbound'" to="/account" class="app-header__avatar-link sn-focus sn-focus--3" aria-label="尚未绑定 Steam，前往账号中心" title="前往账号中心绑定 Steam">
          <span class="app-header__avatar-placeholder" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="8" r="3.5" /><path d="M5 19.5a7 7 0 0 1 14 0" />
            </svg>
          </span>
          <span class="app-header__account-dot app-header__account-dot--hint" aria-hidden="true" />
        </RouterLink>
        <RouterLink v-else-if="mobileAccountState === 'error'" to="/account" class="app-header__avatar-link sn-focus sn-focus--3" aria-label="读取 Steam 绑定状态失败，前往账号中心" title="读取绑定状态失败">
          <span class="app-header__avatar-placeholder app-header__avatar-placeholder--error" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="8" r="3.5" /><path d="M5 19.5a7 7 0 0 1 14 0" />
            </svg>
          </span>
          <span class="app-header__account-dot app-header__account-dot--error" aria-hidden="true" />
        </RouterLink>
      </div>
    </header>
    <main class="app-main">
      <RouterView />
    </main>
    <LoginDialog :open="isLoginDialogOpen" @close="handleLoginClose" @success="handleLoginSuccess" />
    <SteamBindDialog :open="isSteamBindDialogOpen" :token="accessToken" :context="steamBindContext" @close="handleSteamBindCancel" @bound="handleSteamBindCompleted" @unauthorized="handleSteamBindUnauthorized"
      @conflict="handleSteamBindConflict" />
    <ToastHost />
  </div>
</template>

<style scoped src="./AppShell.css"></style>
