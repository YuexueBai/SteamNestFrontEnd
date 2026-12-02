<script setup lang="ts">
import GamePurchaseDialog from '@/components/games/GamePurchaseDialog/GamePurchaseDialog.vue'
import GameSelectionPanel from '@/components/games/GameSelectionPanel/GameSelectionPanel.vue'
import ServiceAccountFriendDialog from '@/components/games/ServiceAccountFriendDialog/ServiceAccountFriendDialog.vue'

import AwardConfirmDialog from '../AwardConfirmDialog/AwardConfirmDialog.vue'
import AwardsSelectionPanel from '../AwardsSelectionPanel/AwardsSelectionPanel.vue'
import AwardsSettlePanel from '../AwardsSettlePanel/AwardsSettlePanel.vue'
import AwardsTargetBar from '../AwardsTargetBar/AwardsTargetBar.vue'

import type {
  CommunityAwardsPageEmit,
  CommunityAwardsPageProps,
} from './CommunityAwardsPage'
import { useCommunityAwardsPageLogic } from './CommunityAwardsPage'

const props = withDefaults(defineProps<CommunityAwardsPageProps>(), {
  enabled: true,
  bound: null,
  steamAccount: null,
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
  pointDiff,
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
  isFreeDiscounted,
  originalPriceText,
  payablePriceText,
  gameDiscountBadgeText,
  priceAriaLabel,
  buyButtonLabel,
  buyButtonTooltip,
  isBuyButtonDisabled,
  isDialogOpen,
  activeDialogStep,
  settleProviders,
  settleProviderId,
  settleProviderStates,
  settleProviderSubtitles,
  settleProviderTooltips,
  settleProviderDisabled,
  settleProviderFriendActions,
  settleStatusHint,
  showGameRefreshEligibilityAction,
  isGameEligibilityRefreshing,
  handleSelectSettleProvider,
  handleAddProviderFriend,
  handleRefreshGameEligibility,
  handleBuyClick,
  handleRequireAuth,
  handleBindSteam,
  handleRetryBinding,
  handleRetryOffer,
  isAuthenticated,
  accessToken,
  bindingStatus,
  boundSteamId,
  selectedGame,
  selectedGameProviderName,
  eligibilityData,
  eligibilityStatus,
  eligibilityError,
  eligibilityProviderId,
  isPurchaseDialogOpen,
  isPurchaseSubmitting,
  purchaseErrorMessage,
  isFriendDialogOpen,
  shopMode,
  shopQuery,
  shopItems,
  shopStatus,
  shopError,
  shopStatusLine,
  shouldShowShopPending,
  shouldShowShopClosed,
  retryShop,
  handleSelectGame,
  handleShowFeaturedGames,
  handleShopSearch,
  handleRecheckFeatures,
  handleCloseFriendDialog,
  handleFriendDialogBound,
  handleFriendDialogConflict,
  handleFriendDialogRecheck,
  handleClosePurchaseDialog,
  handlePurchaseSubmit,
  handlePurchaseForbidden,
  handleGameUnauthorized,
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
              class="community-awards-page__mode-tab"
              :class="{ 'community-awards-page__mode-tab--active': activeTab === 'awards' }"
              :aria-selected="activeTab === 'awards'"
              @click="setActiveTab('awards')"
            >
              荣誉
            </button>
            <button
              type="button"
              role="tab"
              class="community-awards-page__mode-tab"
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
        <div v-if="!props.enabled && !isGamesTab" class="community-awards-page__empty-panel">
          <p class="community-awards-page__empty-message">社区荣誉暂未开放</p>
        </div>

        <template v-else>
          <div v-if="hasWorkspaceError" class="community-awards-page__empty-panel">
            <p class="community-awards-page__empty-message" role="alert">
              {{ initialErrorMessage }}
            </p>
            <button
              class="community-awards-page__button community-awards-page__button--primary"
              type="button"
              @click="refresh"
            >
              重试
            </button>
          </div>

          <div v-else-if="isCatalogEmpty" class="community-awards-page__empty-panel">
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
              :status-line="shopStatusLine"
              :selected-id="selectedGame?.app_id ?? null"
              :requires-auth="!isAuthenticated"
              :shop-pending="shouldShowShopPending"
              :shop-closed="shouldShowShopClosed"
              @search="handleShopSearch"
              @show-featured="handleShowFeaturedGames"
              @select="handleSelectGame"
              @retry="retryShop"
              @login="handleRequireAuth"
              @recheck-features="handleRecheckFeatures"
            />

            <AwardsSettlePanel
              :list-key="activeTab"
              :providers="settleProviders"
              :provider-id="settleProviderId"
              :provider-states="settleProviderStates"
              :provider-subtitles="settleProviderSubtitles"
              :provider-tooltips="settleProviderTooltips"
              :provider-disabled="settleProviderDisabled"
              :provider-friend-actions="settleProviderFriendActions"
              :status-hint="settleStatusHint"
              :point-diff="isGamesTab ? 0 : pointDiff"
              :loading="isSettleLoading"
              @select-provider="handleSelectSettleProvider"
              @add-friend="handleAddProviderFriend"
            >
              <template v-if="showGameRefreshEligibilityAction" #providers-actions>
                <button
                  class="community-awards-page__friend-action"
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
                  :target="offer?.target ?? null"
                  :account="bindingAccount"
                  avatar-to="/account"
                  @login="handleRequireAuth"
                  @bind="handleBindSteam"
                  @retry="handleRetryBinding"
                >
                  <template #target-actions>
                    <output
                      class="community-awards-page__target-price"
                      :aria-label="priceAriaLabel"
                    >
                      <template v-if="isFreeDiscounted">
                        <s class="community-awards-page__target-price-original">
                          {{ originalPriceText }}
                        </s>
                        <span class="community-awards-page__target-discount">免费</span>
                      </template>
                      <template v-else-if="isGamesTab">
                        <s
                          v-if="originalPriceText"
                          class="community-awards-page__target-price-original"
                        >
                          {{ originalPriceText }}
                        </s>
                        <span>{{ payablePriceText }}</span>
                        <span
                          v-if="gameDiscountBadgeText"
                          class="community-awards-page__target-discount"
                        >
                          {{ gameDiscountBadgeText }}
                        </span>
                      </template>
                      <template v-else>{{ payablePriceText }}</template>
                    </output>
                    <span class="community-awards-page__buy-wrap" :title="buyButtonTooltip">
                      <button
                        class="community-awards-page__buy-button"
                        type="button"
                        :disabled="isBuyButtonDisabled"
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
        <button class="community-awards-page__inline-retry" type="button" @click="refresh">
          重试
        </button>
      </p>
      <p
        v-else-if="!isGamesTab && accessState === 'ready' && offerError && !hasWorkspaceError"
        class="community-awards-page__inline-alert"
        role="alert"
      >
        {{ offerError }}
        <button class="community-awards-page__inline-retry" type="button" @click="handleRetryOffer">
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
      ref="purchaseDialogRef"
      :open="isPurchaseDialogOpen"
      :token="accessToken"
      :game="selectedGame"
      :recipient-steam-id="boundSteamId"
      :service-name="selectedGameProviderName"
      :provider-id="eligibilityProviderId"
      :submitting="isPurchaseSubmitting"
      :error="purchaseErrorMessage"
      @close="handleClosePurchaseDialog"
      @submit="handlePurchaseSubmit"
      @unauthorized="handleGameUnauthorized"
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
      @unauthorized="handleGameUnauthorized"
    />
  </section>
</template>

<style scoped src="./CommunityAwardsPage.css"></style>
