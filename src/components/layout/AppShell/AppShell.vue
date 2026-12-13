<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router'

import LoginDialog from '@/components/auth/LoginDialog/LoginDialog.vue'
import VectorFieldBackground from '@/components/layout/VectorFieldBackground/VectorFieldBackground.vue'
import AlipayCheckoutDialog from '@/components/payments/AlipayCheckoutDialog/AlipayCheckoutDialog.vue'
import SteamBindDialog from '@/components/steam/SteamBindDialog/SteamBindDialog.vue'
import { ToastHost } from '@/framework'

import { useAppShellLogic } from './AppShell'

const {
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
} = useAppShellLogic()
</script>

<template>
  <div class="app-shell">
    <VectorFieldBackground />

    <header class="app-header">
      <RouterLink to="/rewards" class="app-brand">SteamNest</RouterLink>
    </header>

    <main class="app-main">
      <RouterView />
    </main>

    <LoginDialog
      :open="isLoginDialogOpen"
      @close="handleLoginClose"
      @success="handleLoginSuccess"
    />
    <SteamBindDialog
      :open="isSteamBindDialogOpen"
      :token="accessToken"
      :context="steamBindContext"
      @close="handleSteamBindCancel"
      @bound="handleSteamBindCompleted"
      @unauthorized="handleSteamBindUnauthorized"
      @conflict="handleSteamBindConflict"
    />
    <AlipayCheckoutDialog />
    <ToastHost />
  </div>
</template>

<style scoped src="./AppShell.css"></style>
