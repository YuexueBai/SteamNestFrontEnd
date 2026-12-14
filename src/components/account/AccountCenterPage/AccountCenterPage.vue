<script setup lang="ts">
import { defineAsyncComponent } from 'vue'

import LoginCard from '@/components/auth/LoginCard/LoginCard.vue'
import AwardOrdersSection from '@/components/awards/AwardOrdersSection/AwardOrdersSection.vue'
import AwardsTargetBar from '@/components/awards/AwardsTargetBar/AwardsTargetBar.vue'
import UnbindSteamDialog from '@/components/steam/UnbindSteamDialog/UnbindSteamDialog.vue'

import { useAccountCenterPageLogic } from './AccountCenterPage'

const GameOrdersSection = defineAsyncComponent(() => import('@/components/games/GameOrdersSection/GameOrdersSection.vue'))
const {
  isAuthenticated, accountEmail, activeOrderTab, isUnbindDialogOpen, isUnbindPending, unbindErrorMessage,
  isLogoutPending, steamBindingStatus, boundSteamAccount, steamBindingError, steamProfileUrl, targetBarMode,
  isTargetBarLoading, gameOrders, gameOrdersStatus, gameOrdersError, gameOrdersActionError, gameOrdersBusy,
  gameOrdersLoaded, awardOrders, awardOrdersLoaded, awardOrdersLoading, awardOrdersBusy, areOrdersLocked,
  awardOrdersStatusLine, selectOrderTab, handleBack, handleOrdersUnlock, handleRefreshAwardOrders,
  handleRefreshGameOrders, handleCancelGameOrder, handleRetryGameOrder, handleCancelAwardOrder,
  handleRetryAwardOrder, handleBindSteam, handleRetrySteamBinding, openUnbindDialog, closeUnbindDialog,
  confirmUnbindSteam, handleLogout,
} = useAccountCenterPageLogic()
</script>

<template>
  <section class="account-center" aria-labelledby="account-center-heading">
    <div class="account-center__frame">
      <header class="account-center__header">
        <h1 id="account-center-heading" class="account-center__title">账号中心</h1>
      </header>
      <div class="account-center__body">
        <div class="account-center__workbench">
          <section class="account-card sn-panel sn-panel--solid" :aria-labelledby="isAuthenticated ? 'steam-account-heading' : 'guest-account-heading'">
            <header class="account-card__header">
              <button class="account-card__back sn-btn sn-btn--secondary sn-focus" type="button" aria-label="返回上一页" title="返回" @click="handleBack">
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M8.75 2.75 4.5 7l4.25 4.25" />
                </svg>
                <span>返回</span>
              </button>
              <h2 :id="isAuthenticated ? 'steam-account-heading' : 'guest-account-heading'" class="account-card__label">{{ isAuthenticated ?
                'Steam 账号' : '账号' }}</h2>
            </header>
            <div v-if="isAuthenticated" class="account-card__body">
              <div class="account-card__content">
                <AwardsTargetBar ref="targetBarRef" class="account-card__target" :mode="targetBarMode" :loading="isTargetBarLoading" :error="steamBindingStatus === 'error' ? steamBindingError : ''" :target="null"
                  :account="boundSteamAccount" :profile-url="steamProfileUrl" @bind="handleBindSteam" @retry="handleRetrySteamBinding" />
                <dl v-if="accountEmail" class="account-card__meta">
                  <div class="account-card__meta-row"><dt>注册邮箱</dt><dd>{{ accountEmail }}</dd></div>
                </dl>
              </div>
              <footer class="account-card__actions">
                <button v-if="steamBindingStatus === 'bound'" class="action-button action-button--danger sn-btn sn-btn--danger sn-focus sn-focus--3" type="button" @click="openUnbindDialog">解绑 Steam 账号</button>
                <button class="action-button action-button--secondary sn-btn sn-btn--secondary sn-focus sn-focus--3" type="button" :disabled="isLogoutPending" @click="handleLogout">{{ isLogoutPending ? '退出中…' : '退出登录' }}</button>
              </footer>
            </div>
            <div v-else class="account-card__guest-body">
              <LoginCard ref="loginCardRef" embedded :autofocus="false" />
            </div>
          </section>
          <section class="orders-section sn-panel sn-panel--solid" aria-label="订单">
            <nav v-if="isAuthenticated" class="orders-tabs" role="tablist" aria-label="订单类型">
              <button v-for="tab in ([['game', '游戏赠送'], ['award', '社区荣誉']] as const)" :key="tab[0]" class="orders-tabs__item sn-focus sn-focus--3" type="button" role="tab" :aria-selected="activeOrderTab === tab[0]"
                @click="selectOrderTab(tab[0])">{{ tab[1] }}</button>
            </nav>
            <GameOrdersSection v-if="isAuthenticated && activeOrderTab === 'game'" class="orders-section__panel" :items="gameOrders" :status="gameOrdersStatus" :error="gameOrdersError"
              :action-error="gameOrdersActionError" :busy="gameOrdersBusy" :loaded="gameOrdersLoaded" @refresh="handleRefreshGameOrders" @cancel="handleCancelGameOrder" @retry="handleRetryGameOrder" />
            <AwardOrdersSection v-else class="orders-section__panel" :orders="awardOrders" :status-line="awardOrdersStatusLine" :loaded="awardOrdersLoaded" :locked="areOrdersLocked" :loading="awardOrdersLoading"
              :action-busy="awardOrdersBusy" @refresh="handleRefreshAwardOrders" @cancel="handleCancelAwardOrder" @retry="handleRetryAwardOrder" @unlock="handleOrdersUnlock" />
          </section>
        </div>
      </div>
    </div>
    <UnbindSteamDialog :open="isUnbindDialogOpen" :busy="isUnbindPending" :error="unbindErrorMessage" @close="closeUnbindDialog" @confirm="confirmUnbindSteam" />
  </section>
</template>

<style scoped src="./AccountCenterPage.css"></style>
