<script setup lang="ts">
import GamePurchaseDialog from '../GamePurchaseDialog/GamePurchaseDialog.vue'
import GameSelectionPanel from '../GameSelectionPanel/GameSelectionPanel.vue'
import GameSettlePanel from '../GameSettlePanel/GameSettlePanel.vue'
import ServiceAccountFriendDialog from '../ServiceAccountFriendDialog/ServiceAccountFriendDialog.vue'
import { useGameGiftingPageLogic } from './GameGiftingPage'

const {
  activeNotice,
  selectedGame,
  isPurchaseDialogOpen,
  isPurchaseSubmitting,
  purchaseErrorMessage,
  isFriendDialogOpen,
  shopMode,
  shopQuery,
  shopPage,
  shopItems,
  shopStatus,
  shopError,
  shopTotalPages,
  shopShowPager,
  shopStatusLine,
  retryShop,
  eligibilityData,
  eligibilityStatus,
  eligibilityError,
  eligibilityProviders,
  eligibilityProvidersStatus,
  eligibilityProvidersError,
  eligibilityProviderId,
  eligibilityView,
  isEligibilityRefreshing,
  accessToken,
  isAuthenticated,
  isSteamBound,
  isBindingLoading,
  bindingErrorMessage,
  boundSteamAccount,
  bindingStatus,
  boundSteamId,
  selectedProviderName,
  shouldShowShopPanel,
  shouldShowShopPending,
  shouldShowShopClosed,
  handleUnauthorized,
  handleLogin,
  handleClosePurchaseDialog,
  handleSelectGame,
  handleStartPurchase,
  handlePurchaseSubmit,
  handlePurchaseForbidden,
  handleShopModeChange,
  handleShopPageChange,
  handleShopSearch,
  handleRefreshEligibility,
  handleSelectProvider,
  handleRetryBinding,
  handleRecheckFeatures,
  handleBindSteam,
  handleOpenFriendDialog,
  handleCloseFriendDialog,
  handleFriendDialogBound,
  handleFriendDialogConflict,
  handleFriendDialogRecheck,
} = useGameGiftingPageLogic()
</script>

<template>
  <section class="game-gifting-page">
    <div class="game-gifting-page__frame">
      <header class="game-gifting-page__header">
        <div class="game-gifting-page__heading">
          <h1 class="game-gifting-page__title">游戏赠送</h1>
        </div>

        <nav v-if="isAuthenticated" class="game-gifting-page__actions" aria-label="快捷入口">
          <RouterLink class="game-gifting-page__button is-secondary" to="/account?orders=game">
            我的订单
          </RouterLink>
          <button
            class="game-gifting-page__button is-secondary"
            type="button"
            aria-haspopup="dialog"
            @click="handleOpenFriendDialog"
          >
            服务账号好友
          </button>
        </nav>
      </header>

      <div class="game-gifting-page__body">
        <section v-if="!isAuthenticated" class="game-gifting-page__state-card">
          <h2 class="game-gifting-page__state-title">登录后浏览游戏目录</h2>
          <p class="game-gifting-page__state-text">游戏目录与订单仅对已登录账号开放。</p>
          <button
            class="game-gifting-page__button is-paper"
            type="button"
            @click="handleLogin"
          >
            登录
          </button>
        </section>

        <section v-else class="game-gifting-page__stage" aria-label="游戏赠送">
          <div v-if="shouldShowShopPending" class="game-gifting-page__pending" aria-busy="true">
            <p>正在读取服务状态…</p>
            <div class="game-gifting-page__pending-grid" aria-hidden="true">
              <div v-for="index in 4" :key="index" class="game-gifting-page__pending-card">
                <span class="game-gifting-page__pending-cover" />
                <span class="game-gifting-page__pending-line is-wide" />
                <span class="game-gifting-page__pending-line is-narrow" />
              </div>
            </div>
          </div>

          <div v-else-if="shouldShowShopClosed" class="game-gifting-page__closed-banner">
            <div class="game-gifting-page__closed-copy">
              <h2>游戏出售服务暂未开放</h2>
              <p>已有订单仍可在账号中心支付、取消或重试赠送。</p>
            </div>
            <button
              class="game-gifting-page__button is-secondary"
              type="button"
              @click="handleRecheckFeatures"
            >
              重新检查
            </button>
          </div>

          <div v-else-if="shouldShowShopPanel" class="game-gifting-page__workbench">
            <GameSelectionPanel
              :items="shopItems"
              :status="shopStatus"
              :error="shopError"
              :mode="shopMode"
              :query="shopQuery"
              :page="shopPage"
              :total-pages="shopTotalPages"
              :show-pager="shopShowPager"
              :status-line="shopStatusLine"
              :selected-id="selectedGame?.app_id ?? null"
              @search="handleShopSearch"
              @set-mode="handleShopModeChange"
              @change-page="handleShopPageChange"
              @select="handleSelectGame"
              @retry="retryShop"
            />

            <GameSettlePanel
              :providers="eligibilityProviders"
              :provider-id="eligibilityProviderId"
              :providers-status="eligibilityProvidersStatus"
              :providers-error="eligibilityProvidersError"
              :eligibility-view="eligibilityView"
              :eligibility-refreshing="isEligibilityRefreshing"
              :bound="isSteamBound"
              :binding-loading="isBindingLoading"
              :binding-error="bindingErrorMessage"
              :account="boundSteamAccount"
              :selected-game="selectedGame"
              :submitting="isPurchaseSubmitting"
              @select-provider="handleSelectProvider"
              @refresh-eligibility="handleRefreshEligibility"
              @add-friend="handleOpenFriendDialog"
              @retry-binding="handleRetryBinding"
              @bind="handleBindSteam"
              @buy="handleStartPurchase"
            />
          </div>
        </section>
      </div>
    </div>

    <aside class="game-gifting-page__toast-region" aria-label="操作提示">
      <div
        v-if="activeNotice"
        class="game-gifting-page__notice"
        :class="`is-${activeNotice.type}`"
        :role="activeNotice.type === 'error' ? 'alert' : 'status'"
        aria-live="polite"
      >
        <span class="game-gifting-page__notice-dot" aria-hidden="true" />
        {{ activeNotice.text }}
      </div>
    </aside>

    <GamePurchaseDialog
      ref="purchaseDialogRef"
      :open="isPurchaseDialogOpen"
      :token="accessToken"
      :game="selectedGame"
      :recipient-steam-id="boundSteamId"
      :service-name="selectedProviderName"
      :provider-id="eligibilityProviderId"
      :submitting="isPurchaseSubmitting"
      :error="purchaseErrorMessage"
      @close="handleClosePurchaseDialog"
      @submit="handlePurchaseSubmit"
      @unauthorized="handleUnauthorized"
      @forbidden="handlePurchaseForbidden"
    />

    <ServiceAccountFriendDialog
      :open="isFriendDialogOpen"
      :token="accessToken"
      :binding-status="bindingStatus"
      :eligibility="eligibilityData"
      :eligibility-status="eligibilityStatus"
      :eligibility-error="eligibilityError"
      @close="handleCloseFriendDialog"
      @bound="handleFriendDialogBound"
      @conflict="handleFriendDialogConflict"
      @recheck="handleFriendDialogRecheck"
      @unauthorized="handleUnauthorized"
    />
  </section>
</template>

<style scoped src="./GameGiftingPage.css"></style>
