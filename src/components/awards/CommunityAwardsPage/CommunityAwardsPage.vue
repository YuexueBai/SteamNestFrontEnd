<script setup lang="ts">
import { defineAsyncComponent } from 'vue'

import AwardConfirmDialog from '../AwardConfirmDialog/AwardConfirmDialog.vue'
import AwardsSelectionPanel from '../AwardsSelectionPanel/AwardsSelectionPanel.vue'
import AwardsSettlePanel from '../AwardsSettlePanel/AwardsSettlePanel.vue'
import AwardsTargetBar from '../AwardsTargetBar/AwardsTargetBar.vue'

import type {
  CommunityAwardsPageEmit,
  CommunityAwardsPageProps,
} from './CommunityAwardsPage'
import { useCommunityAwardsPageLogic } from './CommunityAwardsPage'

// 游戏面板与购买弹层按需动态分包，避免仅访问 /rewards 首屏时加载游戏模块。
const GameSelectionPanel = defineAsyncComponent(
  () => import('@/components/games/GameSelectionPanel/GameSelectionPanel.vue'),
)
const GamePurchaseDialog = defineAsyncComponent(
  () => import('@/components/games/GamePurchaseDialog/GamePurchaseDialog.vue'),
)

const props = withDefaults(defineProps<CommunityAwardsPageProps>(), {
  enabled: true,
  initialTab: 'awards',
})

const emit = defineEmits<CommunityAwardsPageEmit>()

const {
  activeTab,
  isGamesTab,
  setActiveTab,
  showcase,
  showcaseError,
  offer,
  offerError,
  catalog,
  selected,
  awardStates,
  addableCount,
  accessState,
  bindingAccount,
  bindingError,
  selectedPoints,
  submitting,
  dialogError,
  confirmAwards,
  successAwards,
  lastOrder,
  activeNotice,
  currentProvider,
  successText,
  successDetail,
  refresh,
  resumeAfterAuth,
  cancelPendingCheckout,
  refreshOffer,
  toggleAward,
  selectAll,
  clearSelection,
  closeDialog,
  confirmOrder,
  initialErrorMessage,
  hasWorkspaceError,
  isSelectionLoading,
  isSettleLoading,
  isCatalogEmpty,
  isTargetLoading,
  payablePriceText,
  selectedGamePayableText,
  gameDiscountRateLabel,
  gameDiscountRateTooltip,
  priceAriaLabel,
  buyButtonLabel,
  buyButtonTooltip,
  isBuyButtonDisabled,
  isBuyButtonBusy,
  isDialogOpen,
  activeDialogStep,
  settleProviders,
  settleProviderId,
  settleProviderStates,
  settleProviderSubtitles,
  settleProviderTooltips,
  settleProviderDisabled,
  settleProviderFriendActions,
  showGameRefreshEligibilityAction,
  isGameEligibilityRefreshing,
  handleSelectSettleProvider,
  handleAddProviderFriend,
  handleCopyProviderFriendCode,
  handleRefreshGameEligibility,
  handleBuyClick,
  handleRequireAuth,
  handleBindSteam,
  handleRetryBinding,
  handleRetryOffer,
  boundSteamId,
  selectedGame,
  activeStorePage,
  activeCoverUrl,
  storePageStatus,
  storePageError,
  inspectingAppId,
  isInOptionsView,
  selectedOptionKey,
  selectedGameOption,
  gameOrders,
  gameQuote,
  gameQuoteStatus,
  gameQuoteError,
  selectedGameProviderName,
  isPurchaseDialogOpen,
  isPurchaseSubmitting,
  purchaseErrorMessage,
  lastCreatedGameOrder,
  shopMode,
  shopQuery,
  shopItems,
  shopStatus,
  shopError,
  shouldShowShopPending,
  shouldShowShopClosed,
  retryShop,
  handleSelectGame,
  handleExitOptions,
  handleSelectOption,
  handleRetryQuote,
  handleShowFeaturedGames,
  handleShopSearch,
  handleRecheckFeatures,
  handleClosePurchaseDialog,
  handlePurchaseSubmit,
} = useCommunityAwardsPageLogic(props, emit)

defineExpose({ refreshOffer, resumeAfterAuth, cancelPendingCheckout })
</script>

<template>
  <section class="community-awards-page">
    <div class="community-awards-page__frame">
      <header class="community-awards-page__header">
        <div class="community-awards-page__heading">
          <h1
            class="community-awards-page__title"
            role="tablist"
            aria-label="切换荣誉或游戏"
          >
            <button
              type="button"
              role="tab"
              class="community-awards-page__mode-tab sn-focus sn-focus--4"
              :class="{ 'community-awards-page__mode-tab--active': activeTab === 'awards' }"
              :aria-selected="activeTab === 'awards'"
              @click="setActiveTab('awards')"
            >
              荣誉
            </button>
            <button
              type="button"
              role="tab"
              class="community-awards-page__mode-tab sn-focus sn-focus--4"
              :class="{ 'community-awards-page__mode-tab--active': activeTab === 'games' }"
              :aria-selected="activeTab === 'games'"
              @click="setActiveTab('games')"
            >
              游戏
            </button>
          </h1>
        </div>
      </header>

      <div class="community-awards-page__body">
        <div v-if="!props.enabled && !isGamesTab" class="community-awards-page__empty-panel sn-panel">
          <p class="community-awards-page__empty-message">社区荣誉暂未开放</p>
        </div>

        <template v-else>
          <div v-if="hasWorkspaceError" class="community-awards-page__empty-panel sn-panel">
            <p class="community-awards-page__empty-message" role="alert">
              {{ initialErrorMessage }}
            </p>
            <button
              class="community-awards-page__button community-awards-page__button--primary sn-btn sn-btn--paper sn-focus sn-focus--3"
              type="button"
              @click="refresh"
            >
              重试
            </button>
          </div>

          <div v-else-if="isCatalogEmpty" class="community-awards-page__empty-panel sn-panel">
            <p class="community-awards-page__empty-message">暂无可赠送的荣誉。</p>
          </div>

          <div v-else class="community-awards-page__workbench">
            <AwardsSelectionPanel
              v-if="!isGamesTab"
              :awards="catalog"
              :selected-ids="selected"
              :award-states="awardStates"
              :addable-count="addableCount"
              :loading="isSelectionLoading"
              @toggle="toggleAward"
              @select-all="selectAll"
              @clear="clearSelection"
            />

            <GameSelectionPanel
              v-else
              embedded
              :items="shopItems"
              :status="shopStatus"
              :error="shopError"
              :mode="shopMode"
              :query="shopQuery"
              :active-store-page="activeStorePage"
              :active-cover-url="activeCoverUrl"
              :is-in-options-view="isInOptionsView"
              :store-page-status="storePageStatus"
              :store-page-error="storePageError"
              :inspecting-app-id="inspectingAppId"
              :selected-option-key="selectedOptionKey"
              :quote="gameQuote"
              :quote-status="gameQuoteStatus"
              :quote-error="gameQuoteError"
              :orders="boundSteamId ? gameOrders : []"
              :recipient-steam-id="boundSteamId"
              :shop-pending="shouldShowShopPending"
              :shop-closed="shouldShowShopClosed"
              @search="handleShopSearch"
              @show-featured="handleShowFeaturedGames"
              @select="handleSelectGame"
              @exit-options="handleExitOptions"
              @select-option="handleSelectOption"
              @retry-quote="handleRetryQuote"
              @retry="retryShop"
              @login="handleRequireAuth"
              @recheck-features="handleRecheckFeatures"
            />

            <AwardsSettlePanel
              :list-key="activeTab"
              :announcement-kind="isGamesTab ? 'games' : 'awards'"
              :providers="settleProviders"
              :provider-id="settleProviderId"
              :provider-states="settleProviderStates"
              :provider-subtitles="settleProviderSubtitles"
              :provider-tooltips="settleProviderTooltips"
              :provider-disabled="settleProviderDisabled"
              :provider-friend-actions="settleProviderFriendActions"
              :loading="isSettleLoading"
              @select-provider="handleSelectSettleProvider"
              @add-friend="handleAddProviderFriend"
              @copy-friend-code="handleCopyProviderFriendCode"
            >
              <template v-if="showGameRefreshEligibilityAction" #providers-actions>
                <button
                  class="community-awards-page__friend-action sn-btn sn-btn--secondary sn-focus"
                  type="button"
                  :disabled="isGameEligibilityRefreshing"
                  :aria-busy="isGameEligibilityRefreshing || undefined"
                  @click="handleRefreshGameEligibility"
                >
                  {{ isGameEligibilityRefreshing ? '刷新中…' : '刷新状态' }}
                </button>
              </template>

              <template #target>
                <AwardsTargetBar
                  :mode="accessState"
                  :loading="isTargetLoading"
                  :error="bindingError"
                  :target="isGamesTab ? null : (offer?.target ?? null)"
                  :account="bindingAccount"
                  avatar-to="/account"
                  @login="handleRequireAuth"
                  @bind="handleBindSteam"
                  @retry="handleRetryBinding"
                >
                  <template #target-actions>
                    <output
                      v-if="!isGamesTab || selectedGamePayableText || gameDiscountRateLabel"
                      class="community-awards-page__target-price"
                      :aria-label="priceAriaLabel"
                      :title="isGamesTab ? gameDiscountRateTooltip || undefined : undefined"
                    >
                      <template v-if="isGamesTab">
                        <template v-if="selectedGamePayableText">
                          {{ selectedGamePayableText }}
                        </template>
                        <span
                          v-if="gameDiscountRateLabel"
                          class="community-awards-page__target-discount"
                        >
                          {{ gameDiscountRateLabel }}
                        </span>
                      </template>
                      <template v-else>{{ payablePriceText }}</template>
                    </output>
                    <span class="community-awards-page__buy-wrap" :title="buyButtonTooltip">
                      <button
                        class="community-awards-page__buy-button"
                        type="button"
                        :aria-disabled="isBuyButtonDisabled || undefined"
                        :aria-busy="isBuyButtonBusy || undefined"
                        :title="buyButtonTooltip"
                        @click="handleBuyClick"
                      >
                        {{ buyButtonLabel }}
                      </button>
                    </span>
                  </template>
                </AwardsTargetBar>
              </template>
            </AwardsSettlePanel>
          </div>
        </template>
      </div>
    </div>

    <!-- 状态消息固定在视口底部，不参与文档流，避免加载/错误提示让页面上下跳动。 -->
    <div class="community-awards-page__status-region">
      <p
        v-if="!isGamesTab && showcaseError && showcase"
        class="community-awards-page__inline-alert"
        role="alert"
      >
        {{ showcaseError }}
        <button class="community-awards-page__inline-retry sn-focus sn-focus--3" type="button" @click="refresh">
          重试
        </button>
      </p>
      <p
        v-else-if="!isGamesTab && accessState === 'ready' && offerError && !hasWorkspaceError"
        class="community-awards-page__inline-alert"
        role="alert"
      >
        {{ offerError }}
        <button class="community-awards-page__inline-retry sn-focus sn-focus--3" type="button" @click="handleRetryOffer">
          重试
        </button>
      </p>

      <div
        v-if="activeNotice"
        class="community-awards-page__notice"
        :class="`community-awards-page__notice--${activeNotice.type}`"
        :role="activeNotice.type === 'error' ? 'alert' : 'status'"
        aria-live="polite"
      >
        <span class="community-awards-page__notice-dot" aria-hidden="true" />
        {{ activeNotice.text }}
      </div>
    </div>

    <AwardConfirmDialog
      v-if="props.enabled"
      :open="isDialogOpen"
      :step="activeDialogStep"
      :offer="offer"
      :provider="currentProvider"
      :confirm-awards="confirmAwards"
      :success-awards="successAwards"
      :selected-points="selectedPoints"
      :submitting="submitting"
      :error="dialogError"
      :order="lastOrder"
      :success-text="successText"
      :success-detail="successDetail"
      @close="closeDialog"
      @confirm="confirmOrder"
    />

    <GamePurchaseDialog
      v-if="isPurchaseDialogOpen"
      :open="isPurchaseDialogOpen"
      :game="selectedGame"
      :option="selectedGameOption"
      :quote="gameQuote"
      :quote-status="gameQuoteStatus"
      :quote-error="gameQuoteError"
      :recipient-steam-id="boundSteamId"
      :service-name="selectedGameProviderName"
      :submitting="isPurchaseSubmitting"
      :error="purchaseErrorMessage"
      :order="lastCreatedGameOrder"
      @close="handleClosePurchaseDialog"
      @submit="handlePurchaseSubmit"
      @retry-quote="handleRetryQuote"
    />
  </section>
</template>

<style scoped src="./CommunityAwardsPage.css"></style>
