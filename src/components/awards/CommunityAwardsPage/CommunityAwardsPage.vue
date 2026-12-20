<script setup lang="ts">
import { defineAsyncComponent } from 'vue'

import AwardConfirmDialog from '../AwardConfirmDialog/AwardConfirmDialog.vue'
import AwardsSelectionPanel from '../AwardsSelectionPanel/AwardsSelectionPanel.vue'
import AwardsSettlePanel from '../AwardsSettlePanel/AwardsSettlePanel.vue'
import AwardsTargetBar from '../AwardsTargetBar/AwardsTargetBar.vue'
import MobileCheckoutDock from '../MobileCheckoutDock/MobileCheckoutDock.vue'
import MobileProviderBar from '../MobileProviderBar/MobileProviderBar.vue'
import MobileProviderSheet from '../MobileProviderSheet/MobileProviderSheet.vue'

import type { CommunityAwardsPageEmit, CommunityAwardsPageProps } from './CommunityAwardsPage'
import { useCommunityAwardsPageLogic } from './CommunityAwardsPage'

// 游戏面板与购买弹层按需动态分包，避免仅访问 /rewards 首屏时加载游戏模块。
const GameSelectionPanel = defineAsyncComponent(() => import('@/components/games/GameSelectionPanel/GameSelectionPanel.vue'))
const GamePurchaseDialog = defineAsyncComponent(() => import('@/components/games/GamePurchaseDialog/GamePurchaseDialog.vue'))
const props = withDefaults(defineProps<CommunityAwardsPageProps>(), { enabled: true, initialTab: 'awards' })
const emit = defineEmits<CommunityAwardsPageEmit>()
const {
  activeTab, isGamesTab, setActiveTab, showcase, showcaseError, offer, offerError, catalog, selected,
  awardStates, addableCount, accessState, bindingError, selectedPoints, submitting,
  dialogError, confirmAwards, successAwards, lastOrder, activeNotice, currentProvider, successText,
  successDetail, refresh, resumeAfterAuth, cancelPendingCheckout, refreshOffer, toggleAward, selectAll,
  clearSelection, closeDialog, confirmOrder, initialErrorMessage, hasWorkspaceError, isSelectionLoading,
  isSettleLoading, isCatalogEmpty, isTargetLoading, targetProfile, settle, payablePriceText, selectedGamePayableText,
  gameDiscountRateLabel, gameDiscountRateTooltip, priceAriaLabel, buyButtonLabel, buyButtonTooltip,
  isBuyButtonDisabled, isBuyButtonBusy, isDialogOpen, activeDialogStep, handleSelectSettleProvider,
  handleAddProviderFriend, handleCopyProviderFriendCode, handleBuyClick, handleRequireAuth,
  handleBindSteam, handleRetryBinding, handleRetryOffer, boundSteamId, selectedGame, activeStorePage,
  activeCoverUrl, storePageStatus, storePageError, hydrationError, isInOptionsView, selectedOptionKey,
  selectedGameOption, gameOrders, gameQuote, gameQuoteStatus, gameQuoteError, selectedGameProviderName,
  isPurchaseDialogOpen, dialogRequiresQuote, ownedAppIds, isPurchaseSubmitting, purchaseErrorMessage, lastCreatedGameOrder, shopMode,
  shopQuery, shopItems, shopStatus, shopError, shouldShowShopPending, shouldShowShopClosed, retryShop,
  handleSelectGame, handleExitOptions, handleSelectOption, handleRetryQuote, retryStorePage, retryHydration,
  handleShowFeaturedGames, handleShopSearch, handleRecheckFeatures, handleClosePurchaseDialog, handlePurchaseSubmit,
  isMobileLayout, isProviderSheetOpen, selectedProvider, selectedProviderContent, isMobileDockVisible,
  mobileDockSummaryText, mobileDockStatusHint, handleDisabledBuyTap, awardToggleAllLabel,
  isAwardToggleAllDisabled, handleAwardToggleAll, openProviderSheet, closeProviderSheet,
} = useCommunityAwardsPageLogic(props, emit)
defineExpose({ refreshOffer, resumeAfterAuth, cancelPendingCheckout })
</script>

<template>
  <section class="community-awards-page" :class="{ 'community-awards-page--dock-visible': isMobileDockVisible }">
    <div class="community-awards-page__frame">
      <header class="community-awards-page__header">
        <div class="community-awards-page__heading">
          <h1 class="community-awards-page__title" role="tablist" aria-label="切换荣誉或游戏">
            <button v-for="tab in (['games', 'awards'] as const)" :key="tab" type="button" role="tab" class="community-awards-page__mode-tab sn-focus sn-focus--4"
              :class="{ 'community-awards-page__mode-tab--active': activeTab === tab }" :aria-selected="activeTab === tab" @click="setActiveTab(tab)">
              <span class="community-awards-page__mode-tab-label">{{ tab === 'awards' ? '荣誉' : '游戏' }}</span>
              <span class="community-awards-page__mode-tab-sizer" aria-hidden="true">{{ tab === 'awards' ? '荣誉' : '游戏' }}</span>
            </button>
          </h1>
        </div>
        <div v-if="isMobileLayout" class="community-awards-page__header-aside">
          <span v-if="isGamesTab && gameDiscountRateLabel" class="community-awards-page__header-discount" :title="gameDiscountRateTooltip">{{ gameDiscountRateLabel }}</span>
          <button v-else-if="!isGamesTab" class="community-awards-page__header-toggle sn-btn sn-btn--secondary sn-focus sn-focus--3" type="button" :disabled="isAwardToggleAllDisabled" @click="handleAwardToggleAll">{{ awardToggleAllLabel }}</button>
        </div>
      </header>
      <div class="community-awards-page__body">
        <div v-if="!props.enabled && !isGamesTab" class="community-awards-page__empty-panel sn-panel">
          <p class="community-awards-page__empty-message">社区荣誉暂未开放</p>
        </div>
        <template v-else>
          <div v-if="hasWorkspaceError" class="community-awards-page__empty-panel sn-panel">
            <p class="community-awards-page__empty-message" role="alert">{{ initialErrorMessage }}</p>
            <button class="community-awards-page__button community-awards-page__button--primary sn-btn sn-btn--paper sn-focus sn-focus--3" type="button" @click="refresh">重试</button>
          </div>
          <div v-else-if="isCatalogEmpty" class="community-awards-page__empty-panel sn-panel">
            <p class="community-awards-page__empty-message">暂无可赠送的荣誉。</p>
          </div>
          <div v-else class="community-awards-page__workbench">
            <div v-if="isMobileLayout" class="community-awards-page__provider-sticky">
              <MobileProviderBar :provider="selectedProvider" :content="selectedProviderContent" :provider-count="settle.providers.length" :loading="isSettleLoading" :is-games-tab="isGamesTab"
                @open-sheet="openProviderSheet" />
            </div>
            <AwardsSelectionPanel v-if="!isGamesTab" :awards="catalog" :selected-ids="selected" :award-states="awardStates" :addable-count="addableCount" :loading="isSelectionLoading" :hide-toolbar="isMobileLayout" @toggle="toggleAward"
              @select-all="selectAll" @clear="clearSelection" />
            <GameSelectionPanel v-else embedded :items="shopItems" :status="shopStatus" :error="shopError" :mode="shopMode" :query="shopQuery" :active-store-page="activeStorePage" :active-cover-url="activeCoverUrl"
              :is-in-options-view="isInOptionsView" :store-page-status="storePageStatus" :store-page-error="storePageError" :hydration-error="hydrationError" :selected-option-key="selectedOptionKey" :quote="gameQuote"
              :quote-status="gameQuoteStatus" :quote-error="gameQuoteError" :orders="boundSteamId ? gameOrders : []" :recipient-steam-id="boundSteamId" :owned-app-ids="ownedAppIds" :shop-pending="shouldShowShopPending"
              :shop-closed="shouldShowShopClosed" @search="handleShopSearch" @show-featured="handleShowFeaturedGames" @select="handleSelectGame" @exit-options="handleExitOptions" @select-option="handleSelectOption"
              @retry-quote="handleRetryQuote" @retry-page="retryStorePage" @retry-hydration="retryHydration" @retry="retryShop" @login="handleRequireAuth" @recheck-features="handleRecheckFeatures" />
            <AwardsSettlePanel v-if="!isMobileLayout" :providers="settle.providers" :provider-id="settle.providerId" :row-contents="settle.rowContents" :loading="isSettleLoading"
              @select-provider="handleSelectSettleProvider" @add-friend="handleAddProviderFriend" @copy-friend-code="handleCopyProviderFriendCode">
              <template #target>
                <AwardsTargetBar :mode="accessState" :loading="isTargetLoading" :error="bindingError" :target="targetProfile" avatar-to="/account"
                  @login="handleRequireAuth" @bind="handleBindSteam" @retry="handleRetryBinding">
                  <template #target-actions>
                    <output v-if="!isGamesTab || selectedGamePayableText || gameDiscountRateLabel" class="community-awards-page__target-price" :aria-label="priceAriaLabel"
                      :title="isGamesTab ? gameDiscountRateTooltip || undefined : undefined">
                      <template v-if="isGamesTab">
                        <template v-if="selectedGamePayableText">{{ selectedGamePayableText }}</template>
                        <span v-if="gameDiscountRateLabel" class="community-awards-page__target-discount">{{ gameDiscountRateLabel }}</span>
                      </template>
                      <template v-else>{{ payablePriceText }}</template>
                    </output>
                    <span class="community-awards-page__buy-wrap" :title="buyButtonTooltip">
                      <button class="community-awards-page__buy-button" type="button" :aria-disabled="isBuyButtonDisabled || undefined" :aria-busy="isBuyButtonBusy || undefined" :title="buyButtonTooltip"
                        @click="handleBuyClick">{{ buyButtonLabel }}</button>
                    </span>
                  </template>
                </AwardsTargetBar>
              </template>
            </AwardsSettlePanel>
            <template v-else>
              <MobileProviderSheet :open="isProviderSheetOpen" :providers="settle.providers" :provider-id="settle.providerId" :row-contents="settle.rowContents" :loading="isSettleLoading"
                @close="closeProviderSheet" @select-provider="handleSelectSettleProvider" @add-friend="handleAddProviderFriend" @copy-friend-code="handleCopyProviderFriendCode" />
              <MobileCheckoutDock v-if="isMobileDockVisible" :mode="accessState" :loading="isSettleLoading" :binding-error="bindingError" :is-games-tab="isGamesTab"
                :price-text="isGamesTab ? selectedGamePayableText : payablePriceText" :discount-label="gameDiscountRateLabel || undefined" :summary-text="mobileDockSummaryText"
                :status-hint="mobileDockStatusHint" :price-aria-label="priceAriaLabel" :buy-label="buyButtonLabel" :buy-tooltip="buyButtonTooltip" :buy-disabled="isBuyButtonDisabled"
                :buy-busy="isBuyButtonBusy" @login="handleRequireAuth" @bind="handleBindSteam" @retry="handleRetryBinding" @buy="handleBuyClick" @disabled-buy-tap="handleDisabledBuyTap" />
            </template>
          </div>
        </template>
      </div>
    </div>
    <!-- 状态消息固定在视口底部，不参与文档流，避免加载/错误提示让页面上下跳动。 -->
    <div class="community-awards-page__status-region">
      <p v-if="!isGamesTab && showcaseError && showcase" class="community-awards-page__inline-alert" role="alert">
        {{ showcaseError }}
        <button class="community-awards-page__inline-retry sn-focus sn-focus--3" type="button" @click="refresh">重试</button>
      </p>
      <p v-else-if="!isGamesTab && accessState === 'ready' && offerError && !hasWorkspaceError" class="community-awards-page__inline-alert" role="alert">
        {{ offerError }}
        <button class="community-awards-page__inline-retry sn-focus sn-focus--3" type="button" @click="handleRetryOffer">重试</button>
      </p>
      <div v-if="activeNotice" class="community-awards-page__notice" :class="`community-awards-page__notice--${activeNotice.type}`" :role="activeNotice.type === 'error' ? 'alert' : 'status'" aria-live="polite">
        <span class="community-awards-page__notice-dot" aria-hidden="true" />
        {{ activeNotice.text }}
      </div>
    </div>
    <AwardConfirmDialog v-if="props.enabled" :open="isDialogOpen" :step="activeDialogStep" :offer="offer" :provider="currentProvider" :confirm-awards="confirmAwards" :success-awards="successAwards"
      :selected-points="selectedPoints" :submitting="submitting" :error="dialogError" :order="lastOrder" :success-text="successText" :success-detail="successDetail" @close="closeDialog" @confirm="confirmOrder" />
    <GamePurchaseDialog v-if="isPurchaseDialogOpen" :open="isPurchaseDialogOpen" :game="selectedGame" :option="selectedGameOption" :quote="gameQuote" :quote-status="gameQuoteStatus" :quote-error="gameQuoteError"
      :quote-required="dialogRequiresQuote" :recipient-steam-id="boundSteamId" :service-name="selectedGameProviderName" :submitting="isPurchaseSubmitting" :error="purchaseErrorMessage" :order="lastCreatedGameOrder" @close="handleClosePurchaseDialog"
      @submit="handlePurchaseSubmit" @retry-quote="handleRetryQuote" />
  </section>
</template>

<style scoped src="./CommunityAwardsPage.css"></style>
