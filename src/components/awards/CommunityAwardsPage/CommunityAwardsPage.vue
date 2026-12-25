<script setup lang="ts">
import { defineAsyncComponent } from 'vue'

import { BaseDialog, SmartImage } from '@/framework'

import AwardConfirmDialog from '../AwardConfirmDialog/AwardConfirmDialog.vue'
import AwardsSelectionPanel from '../AwardsSelectionPanel/AwardsSelectionPanel.vue'
import AwardsSettlePanel from '../AwardsSettlePanel/AwardsSettlePanel.vue'
import AwardsTargetBar from '../AwardsTargetBar/AwardsTargetBar.vue'
import pointsCoinUrl from '../points-coin.svg'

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
  isMobileLayout, isProviderSheetOpen, selectedProviderContent, isMobileDockVisible,
  mobileProviderLoading, mobileProviderEmpty, mobileProviderName, mobileProviderAvatar, mobileFriendAction,
  mobileProviderAriaLabel, mobileDockHeadline, showMobileDockDiscount, mobileDockSecondary,
  handleMobileProviderSelect, handleMobileBuyClick, awardToggleAllLabel, isAwardToggleAllDisabled,
  handleAwardToggleAll, openProviderSheet, closeProviderSheet,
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
              <div v-if="mobileProviderLoading" class="mobile-provider-bar mobile-provider-bar--skeleton" aria-hidden="true">
                <span class="mobile-provider-bar__skeleton-avatar" />
                <span class="mobile-provider-bar__skeleton-line" />
                <span class="mobile-provider-bar__skeleton-line mobile-provider-bar__skeleton-line--short" />
              </div>
              <button v-else class="mobile-provider-bar sn-focus" type="button" :disabled="mobileProviderEmpty" :aria-label="mobileProviderAriaLabel" :title="selectedProviderContent?.tooltip" @click="openProviderSheet">
                <template v-if="!mobileProviderEmpty">
                  <span class="mobile-provider-bar__avatar" aria-hidden="true">
                    <span class="mobile-provider-bar__avatar-image">
                      <SmartImage :sources="mobileProviderAvatar.sources" :fallback-text="mobileProviderName" :ready="mobileProviderAvatar.ready" />
                    </span>
                    <span class="mobile-provider-bar__dot" :class="[`mobile-provider-bar__dot--${selectedProviderContent?.dotState ?? 'unknown'}`, { 'mobile-provider-bar__dot--pending': selectedProviderContent?.dotState === 'pending' }]" />
                  </span>
                  <span class="mobile-provider-bar__identity">
                    <span class="mobile-provider-bar__name">{{ mobileProviderName }}</span>
                    <span class="mobile-provider-bar__metric">
                      <img v-if="selectedProviderContent?.showCoin" class="mobile-provider-bar__coin" :src="pointsCoinUrl" width="12" height="12" alt="" aria-hidden="true" />
                      <span class="mobile-provider-bar__metric-text">{{ selectedProviderContent?.metricText }}</span>
                    </span>
                  </span>
                  <span v-if="mobileFriendAction" class="mobile-provider-bar__friend-pill" :class="`mobile-provider-bar__friend-pill--${mobileFriendAction.tone ?? 'muted'}`" :title="mobileFriendAction.tooltip">{{ mobileFriendAction.label }}</span>
                  <span class="mobile-provider-bar__switch">
                    <span>切换</span>
                    <span v-if="settle.providers.length > 1" class="mobile-provider-bar__count">{{ settle.providers.length }}</span>
                    <svg class="mobile-provider-bar__chevron" width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="m2 3.5 3 3 3-3" />
                    </svg>
                  </span>
                </template>
                <span v-else class="mobile-provider-bar__empty">暂无可用服务账号</span>
              </button>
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
              <BaseDialog dialog-class="sn-sheet-dialog" :open="isProviderSheetOpen" aria-label="选择服务账号" @close="closeProviderSheet">
                <div class="mobile-provider-sheet">
                  <span class="mobile-provider-sheet__handle" aria-hidden="true" />
                  <header class="mobile-provider-sheet__header">
                    <div class="mobile-provider-sheet__title-group">
                      <h2 class="mobile-provider-sheet__title">服务账号</h2>
                      <span class="mobile-provider-sheet__count">{{ settle.providers.length }}</span>
                    </div>
                    <button class="mobile-provider-sheet__close sn-icon-btn sn-focus sn-focus--3" type="button" aria-label="关闭" title="关闭" @click="closeProviderSheet">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                        <path d="M18 6 6 18" /><path d="m6 6 12 12" />
                      </svg>
                    </button>
                  </header>
                  <div class="mobile-provider-sheet__body">
                    <AwardsSettlePanel :providers="settle.providers" :provider-id="settle.providerId" :row-contents="settle.rowContents" :loading="isSettleLoading"
                      @select-provider="handleMobileProviderSelect" @add-friend="handleAddProviderFriend" @copy-friend-code="handleCopyProviderFriendCode" />
                  </div>
                </div>
              </BaseDialog>
              <aside v-if="isMobileDockVisible" class="mobile-checkout-dock" aria-label="结算">
                <div class="mobile-checkout-dock__info">
                  <div class="mobile-checkout-dock__main">
                    <span class="mobile-checkout-dock__headline" :class="{ 'mobile-checkout-dock__headline--title': accessState === 'anonymous' || accessState === 'error' }"
                      :aria-label="accessState === 'anonymous' || accessState === 'error' ? undefined : priceAriaLabel">{{ mobileDockHeadline }}</span>
                    <span v-if="showMobileDockDiscount" class="mobile-checkout-dock__discount">{{ gameDiscountRateLabel }}</span>
                  </div>
                  <span v-if="mobileDockSecondary" class="mobile-checkout-dock__hint" :title="mobileDockSecondary">{{ mobileDockSecondary }}</span>
                </div>
                <div class="mobile-checkout-dock__actions">
                  <button v-if="isSettleLoading || accessState === 'loading'" class="mobile-checkout-dock__button mobile-checkout-dock__button--skeleton" type="button" disabled aria-busy="true" aria-label="加载中">
                    <span class="mobile-checkout-dock__skeleton" aria-hidden="true" />
                  </button>
                  <button v-else-if="accessState === 'anonymous'" class="mobile-checkout-dock__button sn-btn sn-btn--paper sn-focus sn-focus--3" type="button" @click="handleRequireAuth">登录</button>
                  <template v-else-if="accessState === 'unbound'">
                    <button v-if="bindingError" class="mobile-checkout-dock__button mobile-checkout-dock__button--quiet sn-btn sn-btn--secondary sn-focus sn-focus--3" type="button" @click="handleRetryBinding">重试</button>
                    <button class="mobile-checkout-dock__button sn-btn sn-btn--paper sn-focus sn-focus--3" type="button" @click="handleBindSteam">绑定 Steam</button>
                  </template>
                  <button v-else-if="accessState === 'error'" class="mobile-checkout-dock__button mobile-checkout-dock__button--quiet sn-btn sn-btn--secondary sn-focus sn-focus--3" type="button" @click="handleRetryBinding">重试</button>
                  <button v-else class="mobile-checkout-dock__button mobile-checkout-dock__button--buy sn-btn sn-focus sn-focus--3" type="button" :aria-disabled="isBuyButtonDisabled || undefined"
                    :aria-busy="isBuyButtonBusy || undefined" :title="buyButtonTooltip" @click="handleMobileBuyClick">{{ buyButtonLabel }}</button>
                </div>
              </aside>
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
