<script setup lang="ts">
import { defineAsyncComponent } from 'vue'

import AwardOrdersSection from '@/components/awards/AwardOrdersSection/AwardOrdersSection.vue'
import AwardsTargetBar from '@/components/awards/AwardsTargetBar/AwardsTargetBar.vue'
import SteamBindFlow from '@/components/steam/SteamBindFlow/SteamBindFlow.vue'
import UnbindSteamDialog from '@/components/steam/UnbindSteamDialog/UnbindSteamDialog.vue'

import { useAccountCenterPageLogic } from './AccountCenterPage'

const GameOrdersSection = defineAsyncComponent(
  () => import('@/components/games/GameOrdersSection/GameOrdersSection.vue'),
)

const {
  isAuthenticated,
  accessToken,
  activeOrderTab,
  isBindFlowVisible,
  isUnbindDialogOpen,
  isUnbindPending,
  unbindErrorMessage,
  isLogoutPending,
  steamBindingStatus,
  boundSteamAccount,
  steamBindingError,
  steamProfileUrl,
  bindingBadgeState,
  bindingBadgeLabel,
  targetBarMode,
  isTargetBarLoading,
  gameOrders,
  gameOrdersStatus,
  gameOrdersError,
  gameOrdersActionError,
  gameOrdersBusy,
  gameOrdersLoaded,
  awardOrders,
  awardOrdersLoaded,
  awardOrdersLoading,
  awardOrdersBusy,
  areOrdersLocked,
  awardOrdersStatusLine,
  selectOrderTab,
  handleBack,
  handleOrdersUnlock,
  handleRefreshAwardOrders,
  handleRefreshGameOrders,
  handlePayGameOrder,
  handleCancelGameOrder,
  handleRetryGameOrder,
  handlePayAwardOrder,
  handleCancelAwardOrder,
  handleRetryAwardOrder,
  handleOpenLogin,
  openBindFlow,
  handleSteamBound,
  handleBindCancel,
  handleBindUnauthorized,
  handleBindConflict,
  handleRetrySteamBinding,
  openUnbindDialog,
  closeUnbindDialog,
  confirmUnbindSteam,
  handleLogout,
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
          <section
            v-if="isAuthenticated"
            class="account-card"
            aria-labelledby="steam-account-heading"
          >
            <header class="account-card__header">
              <button
                class="account-card__back"
                type="button"
                aria-label="返回上一页"
                title="返回"
                @click="handleBack"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 14 14"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="M8.75 2.75 4.5 7l4.25 4.25" />
                </svg>
                <span>返回</span>
              </button>
              <h2 id="steam-account-heading" class="account-card__label">Steam 账号</h2>
              <span
                v-if="bindingBadgeState !== 'bound'"
                class="status-badge"
                :class="`status-badge--${bindingBadgeState}`"
              >
                <span class="status-badge__dot" aria-hidden="true" />
                <span>{{ bindingBadgeLabel }}</span>
              </span>
            </header>

            <div class="account-card__body">
              <div class="account-card__content">
                <AwardsTargetBar
                  ref="targetBarRef"
                  class="account-card__target"
                  :mode="targetBarMode"
                  :loading="isTargetBarLoading"
                  :error="steamBindingStatus === 'error' ? steamBindingError : ''"
                  :target="null"
                  :account="boundSteamAccount"
                  :profile-url="steamProfileUrl"
                  @bind="openBindFlow"
                  @retry="handleRetrySteamBinding"
                />

                <p
                  v-if="steamBindingStatus === 'unbound' && !isBindFlowVisible"
                  class="account-card__note"
                >
                  绑定后可接收好友请求、社区荣誉与游戏礼物。浏览和挑选不需要绑定。
                </p>

                <SteamBindFlow
                  v-if="isBindFlowVisible"
                  :token="accessToken"
                  context="account"
                  @bound="handleSteamBound"
                  @cancel="handleBindCancel"
                  @unauthorized="handleBindUnauthorized"
                  @conflict="handleBindConflict"
                />
              </div>

              <footer class="account-card__actions">
                <button
                  v-if="steamBindingStatus === 'bound'"
                  class="action-button action-button--danger"
                  type="button"
                  @click="openUnbindDialog"
                >
                  <span class="action-button__danger-mark" aria-hidden="true">!</span>
                  解绑 Steam 账号
                </button>
                <button
                  class="action-button action-button--secondary"
                  type="button"
                  :disabled="isLogoutPending"
                  @click="handleLogout"
                >
                  {{ isLogoutPending ? '退出中…' : '退出登录' }}
                </button>
              </footer>
            </div>
          </section>

          <section v-else class="account-card" aria-labelledby="guest-account-heading">
            <header class="account-card__header">
              <button
                class="account-card__back"
                type="button"
                aria-label="返回上一页"
                title="返回"
                @click="handleBack"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 14 14"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="M8.75 2.75 4.5 7l4.25 4.25" />
                </svg>
                <span>返回</span>
              </button>
              <h2 id="guest-account-heading" class="account-card__label">账号</h2>
            </header>
            <div class="account-card__guest-body">
              <h3 class="account-card__guest-title">登录后管理账号</h3>
              <button
                class="action-button action-button--primary"
                type="button"
                @click="handleOpenLogin"
              >
                登录
              </button>
            </div>
          </section>

          <section class="orders-section" aria-label="订单">
            <nav
              v-if="isAuthenticated"
              class="orders-tabs"
              role="tablist"
              aria-label="订单类型"
            >
              <button
                class="orders-tabs__item"
                type="button"
                role="tab"
                :aria-selected="activeOrderTab === 'game'"
                @click="selectOrderTab('game')"
              >
                游戏赠送
              </button>
              <button
                class="orders-tabs__item"
                type="button"
                role="tab"
                :aria-selected="activeOrderTab === 'award'"
                @click="selectOrderTab('award')"
              >
                社区荣誉
              </button>
            </nav>

            <GameOrdersSection
              v-if="isAuthenticated && activeOrderTab === 'game'"
              class="orders-section__panel"
              :items="gameOrders"
              :status="gameOrdersStatus"
              :error="gameOrdersError"
              :action-error="gameOrdersActionError"
              :busy="gameOrdersBusy"
              :loaded="gameOrdersLoaded"
              @refresh="handleRefreshGameOrders"
              @pay="handlePayGameOrder"
              @cancel="handleCancelGameOrder"
              @retry="handleRetryGameOrder"
            />

            <AwardOrdersSection
              v-else
              class="orders-section__panel"
              :orders="awardOrders"
              :status-line="awardOrdersStatusLine"
              :loaded="awardOrdersLoaded"
              :locked="areOrdersLocked"
              :loading="awardOrdersLoading"
              :action-busy="awardOrdersBusy"
              @refresh="handleRefreshAwardOrders"
              @pay="handlePayAwardOrder"
              @cancel="handleCancelAwardOrder"
              @retry="handleRetryAwardOrder"
              @unlock="handleOrdersUnlock"
            />
          </section>
        </div>
      </div>
    </div>

    <UnbindSteamDialog
      :open="isUnbindDialogOpen"
      :busy="isUnbindPending"
      :error="unbindErrorMessage"
      @close="closeUnbindDialog"
      @confirm="confirmUnbindSteam"
    />
  </section>
</template>

<style scoped src="./AccountCenterPage.css"></style>
