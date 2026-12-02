<script setup lang="ts">
import GameServiceAccountPicker from '../GameServiceAccountPicker/GameServiceAccountPicker.vue'
import GameTargetBar from '../GameTargetBar/GameTargetBar.vue'
import {
  type GameSettlePanelProps,
  useGameSettlePanelLogic,
} from './GameSettlePanel'

const props = defineProps<GameSettlePanelProps>()

const emit = defineEmits<{
  'select-provider': [steamId: string]
  'refresh-eligibility': []
  'add-friend': []
  'retry-binding': []
  buy: []
  login: []
  bind: []
}>()

const {
  headingId,
  recipientTargetMode,
  currentPriceText,
  originalPriceText,
  discountBadgeText,
  isBuyDisabled,
  statusHint,
  buyButtonTooltip,
  eligibilityErrorMessage,
  handleBuy,
  handleSelectProvider,
  handleRefreshEligibility,
  handleAddFriend,
  handleLogin,
  handleBind,
  handleRetryBinding,
} = useGameSettlePanelLogic(props, emit)
</script>

<template>
  <aside class="game-settle-panel" :aria-labelledby="headingId">
    <h2 :id="headingId" class="game-settle-panel__title">结算</h2>

    <hr class="game-settle-panel__divider" aria-hidden="true" />

    <div class="game-settle-panel__providers">
      <GameServiceAccountPicker
        :providers="props.providers"
        :provider-id="props.providerId"
        :loading="props.providersStatus === 'loading'"
        :error="props.providersError"
        :refreshing="props.eligibilityRefreshing"
        :eligibility-error="eligibilityErrorMessage"
        :show-add-friend="props.eligibilityView.showAddFriend"
        scrollable
        @select="handleSelectProvider"
        @refresh="handleRefreshEligibility"
        @add-friend="handleAddFriend"
      />
    </div>

    <hr class="game-settle-panel__divider" aria-hidden="true" />

    <section class="game-settle-panel__section" aria-label="收礼账号">
      <h3 class="game-settle-panel__label">收礼账号</h3>
      <GameTargetBar
        :mode="recipientTargetMode"
        :loading="props.bindingLoading"
        :error="props.bindingError"
        :account="props.account"
        @login="handleLogin"
        @bind="handleBind"
        @retry="handleRetryBinding"
      />
    </section>

    <hr class="game-settle-panel__divider" aria-hidden="true" />

    <section class="game-settle-panel__section" aria-label="应付金额与下单">
      <div class="game-settle-panel__price-row">
        <output class="game-settle-panel__price" :aria-label="`应付 ${currentPriceText}`">
          <s v-if="originalPriceText" class="game-settle-panel__price-original">
            {{ originalPriceText }}
          </s>
          <span class="game-settle-panel__price-current">{{ currentPriceText }}</span>
          <span v-if="discountBadgeText" class="game-settle-panel__discount">
            {{ discountBadgeText }}
          </span>
        </output>
        <span class="game-settle-panel__buy-wrap" :title="buyButtonTooltip">
          <button
            class="game-settle-panel__buy-button"
            type="button"
            :disabled="isBuyDisabled"
            @click="handleBuy"
          >
            {{ props.submitting ? '处理中…' : '购买并赠送' }}
          </button>
        </span>
      </div>
      <p v-if="statusHint" class="game-settle-panel__hint" role="status">{{ statusHint }}</p>
    </section>
  </aside>
</template>

<style scoped src="./GameSettlePanel.css"></style>
