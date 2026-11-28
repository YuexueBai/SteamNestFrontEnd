<script setup lang="ts">
import { computed, onMounted, toRef, watch } from 'vue'

import { useCommunityAwards } from '@/composables/useCommunityAwards'
import type { AwardOrder, SteamAccount } from '@/types/awards'

import AwardConfirmDialog from './AwardConfirmDialog.vue'
import AwardOrdersSection from './AwardOrdersSection.vue'
import AwardsSelectionPanel from './AwardsSelectionPanel.vue'
import AwardsSettlePanel from './AwardsSettlePanel.vue'
import AwardsTargetBar from './AwardsTargetBar.vue'

const props = withDefaults(
  defineProps<{
    /** 宿主传入的功能开关；false 时显示「社区荣誉暂未开放」 */
    enabled?: boolean
    /** 宿主已知的绑定状态；null 表示页面自己去 GET /steam/binding */
    bound?: boolean | null
    /** 宿主已有的绑定账号信息，避免重复请求 */
    steamAccount?: SteamAccount | null
    /** 是否在已绑定后自动加载订单，默认 true */
    autoLoadOrders?: boolean
  }>(),
  {
    enabled: true,
    bound: null,
    steamAccount: null,
    autoLoadOrders: true,
  },
)

const emit = defineEmits<{
  'require-auth': []
  'bind-steam': []
  'order-created': [order: AwardOrder]
  rebind: []
}>()

const {
  showcase,
  showcaseLoading,
  showcaseError,
  offer,
  offerLoading,
  offerError,
  providers,
  pricing,
  catalog,
  selected,
  providerId,
  accessState,
  boundState,
  bindingAccount,
  bindingError,
  selectedAwards,
  selectedPoints,
  remainingCount,
  pointDiff,
  cta,
  orders,
  ordersLoaded,
  ordersLocked,
  ordersStatusLine,
  submitting,
  actionBusy,
  dialogStep,
  dialogError,
  confirmAwards,
  successAwards,
  lastOrder,
  notice,
  currentProvider,
  successText,
  successDetail,
  initialize,
  resolveBinding,
  refresh,
  resumeAfterAuth,
  cancelPendingCheckout,
  guardCheckout,
  refreshOffer,
  refreshOrders,
  selectProvider,
  toggleAward,
  selectAll,
  clearSelection,
  closeDialog,
  confirmOrder,
  payOrder,
  cancelOrder,
  retryOrder,
} = useCommunityAwards({
  enabled: toRef(props, 'enabled'),
  bound: toRef(props, 'bound'),
  steamAccount: toRef(props, 'steamAccount'),
  autoLoadOrders: toRef(props, 'autoLoadOrders'),
  onRequireAuth: () => emit('require-auth'),
  onBindSteam: () => emit('bind-steam'),
  onOrderCreated: (order) => emit('order-created', order),
})

onMounted(() => {
  void initialize()
})

watch(
  () => props.enabled,
  (value) => {
    if (value) void initialize()
  },
)

defineExpose({ refreshOffer, refreshOrders, resumeAfterAuth, cancelPendingCheckout })

const workspaceLoading = computed(
  () => showcaseLoading.value && !showcase.value && !offer.value,
)
const workspaceError = computed(
  () => Boolean(showcaseError.value) && !showcase.value && !offer.value,
)
const targetLoading = computed(
  () =>
    (!showcase.value && !offer.value && showcaseLoading.value) ||
    (accessState.value !== 'anonymous' &&
      boundState.value === null &&
      !bindingError.value &&
      !offer.value),
)
const refreshing = computed(() => showcaseLoading.value || offerLoading.value)

function onOrdersUnlock(): void {
  if (accessState.value === 'anonymous') emit('require-auth')
  else if (accessState.value === 'unbound') emit('bind-steam')
}
</script>

<template>
  <section class="sn-awards">
    <header class="sn-awards-head">
      <div class="sn-awards-heading">
        <h1 class="sn-awards-title">社区荣誉</h1>
        <p class="sn-awards-sub">用 Steam 点数为账号领取官方社区奖励。</p>
      </div>
      <button
        v-if="props.enabled"
        class="sn-btn is-secondary"
        type="button"
        :disabled="refreshing"
        @click="refresh"
      >
        {{ refreshing ? '刷新中…' : '刷新' }}
      </button>
    </header>

    <div
      v-if="notice"
      class="sn-awards-notice"
      :class="`is-${notice.type}`"
      :role="notice.type === 'error' ? 'alert' : 'status'"
      aria-live="polite"
    >
      <span class="sn-awards-notice-dot" aria-hidden="true" />
      {{ notice.text }}
    </div>

    <div v-if="!props.enabled" class="sn-empty-panel">
      <p class="sn-empty">社区荣誉暂未开放</p>
    </div>

    <template v-else>
      <AwardsTargetBar
        :mode="accessState"
        :loading="targetLoading"
        :error="bindingError"
        :target="offer?.target ?? null"
        :account="bindingAccount"
        :remaining="offer ? remainingCount : null"
        @login="emit('require-auth')"
        @bind="emit('bind-steam')"
        @retry="resolveBinding()"
      >
        <template #target-actions>
          <slot name="target-actions" :rebind="() => emit('rebind')" />
        </template>
      </AwardsTargetBar>

      <div v-if="workspaceLoading" class="sn-skeleton" role="status" aria-label="正在加载社区荣誉">
        <div class="sn-skeleton-grid" aria-hidden="true">
          <span v-for="index in 6" :key="index" class="sn-skeleton-card" />
        </div>
        <span class="sn-skeleton-aside" aria-hidden="true" />
      </div>

      <div v-else-if="workspaceError" class="sn-empty-panel">
        <p class="sn-empty" role="alert">{{ showcaseError }}</p>
        <button class="sn-btn is-paper" type="button" @click="refresh">重试</button>
      </div>

      <div v-else-if="catalog.length === 0" class="sn-empty-panel">
        <p class="sn-empty">暂无可赠送的荣誉。</p>
      </div>

      <template v-else>
        <p v-if="showcaseError && showcase" class="sn-inline-alert" role="alert">
          {{ showcaseError }}
          <button class="sn-inline-btn" type="button" @click="refresh">重试</button>
        </p>
        <p v-else-if="accessState === 'ready' && offerLoading && !offer" class="sn-inline-note" role="status">
          正在读取个人奖励状态…
        </p>
        <p v-else-if="accessState === 'ready' && offerError" class="sn-inline-alert" role="alert">
          {{ offerError }}
          <button class="sn-inline-btn" type="button" @click="refreshOffer()">重试</button>
        </p>

        <div
          class="sn-awards-workbench"
          :class="{ 'is-dimmed': offerLoading }"
          :aria-busy="offerLoading"
        >
          <AwardsSelectionPanel
            :awards="catalog"
            :selected-ids="selected"
            @toggle="toggleAward"
            @select-all="selectAll"
            @clear="clearSelection"
          />

          <AwardsSettlePanel
            v-if="pricing"
            :pricing="pricing"
            :providers="providers"
            :provider-id="providerId"
            :selected-count="selectedAwards.length"
            :available-count="remainingCount"
            :selected-points="selectedPoints"
            :point-diff="pointDiff"
            :cta="cta"
            @select-provider="selectProvider"
            @continue="guardCheckout"
          />
        </div>
      </template>

      <AwardOrdersSection
        v-if="!workspaceLoading && !workspaceError"
        :orders="orders"
        :status-line="ordersStatusLine"
        :loaded="ordersLoaded"
        :locked="ordersLocked"
        :action-busy="actionBusy"
        @pay="payOrder"
        @cancel="cancelOrder"
        @retry="retryOrder"
        @unlock="onOrdersUnlock"
      />

      <AwardConfirmDialog
        :open="dialogStep !== 'closed'"
        :step="dialogStep === 'success' ? 'success' : 'confirm'"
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
    </template>
  </section>
</template>

<style scoped>
.sn-awards {
  box-sizing: border-box;
  max-width: 1456px;
  margin: 0 auto;
  padding: 0 48px 56px;
  color: var(--sn-text, #ededed);
  font-family: var(--sn-font, "Inter", "Segoe UI Variable Text", "Segoe UI", "PingFang SC",
    "HarmonyOS Sans SC", "Microsoft YaHei", system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
}

.sn-awards *,
.sn-awards *::before,
.sn-awards *::after {
  box-sizing: border-box;
}

.sn-awards-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 32px;
}

.sn-awards-heading {
  min-width: 0;
}

.sn-awards-title {
  margin: 0;
  font-size: 40px;
  line-height: 1.18;
  font-weight: var(--sn-w-medium, 460);
  letter-spacing: -0.012em;
  color: var(--sn-text, #ededed);
}

.sn-awards-sub {
  max-width: 640px;
  margin: 10px 0 0;
  font-size: 14.5px;
  line-height: 1.7;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-text-2, #a1a1a6);
}

.sn-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 38px;
  padding: 0 16px;
  border: 0;
  border-radius: 9px;
  font: inherit;
  font-size: 12.5px;
  font-weight: var(--sn-w-medium, 460);
  cursor: pointer;
  transition:
    background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    transform 140ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-btn.is-secondary {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text-2, #a1a1a6);
}

.sn-btn.is-secondary:hover:not(:disabled) {
  background: var(--sn-step-4, #333336);
  color: var(--sn-text, #ededed);
}

.sn-btn.is-paper {
  height: 44px;
  padding: 0 18px;
  background: var(--sn-paper, #ededed);
  color: var(--sn-paper-ink, #101011);
}

.sn-btn.is-paper:hover:not(:disabled) {
  background: var(--sn-paper-hover, #f7f7f7);
}

.sn-btn:active:not(:disabled) {
  transform: translateY(1px);
}

.sn-btn:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 3px;
}

.sn-btn:disabled {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text-3, #85858b);
  cursor: not-allowed;
}

.sn-awards-notice {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 20px;
  padding: 10px 12px;
  border-radius: 8px;
  font-size: 12px;
  line-height: 1.5;
}

.sn-awards-notice.is-success {
  background: var(--sn-success-soft, rgba(76, 195, 138, 0.12));
  color: var(--sn-success, #4cc38a);
}

.sn-awards-notice.is-error {
  background: var(--sn-danger-soft, rgba(229, 72, 77, 0.14));
  color: var(--sn-danger-text, #f0a3a6);
}

.sn-awards-notice.is-info {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text-2, #a1a1a6);
}

.sn-awards-notice-dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.sn-inline-alert,
.sn-inline-note {
  margin: 0 0 16px;
  padding: 10px 12px;
  border-radius: 8px;
  font-size: 12px;
  line-height: 1.5;
}

.sn-inline-alert {
  background: var(--sn-danger-soft, rgba(229, 72, 77, 0.14));
  color: var(--sn-danger-text, #f0a3a6);
}

.sn-inline-note {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text-2, #a1a1a6);
}

.sn-inline-btn {
  margin-left: 6px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--sn-text, #ededed);
  font: inherit;
  font-weight: var(--sn-w-medium, 460);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.sn-inline-btn:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 3px;
}

.sn-empty-panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding: 40px 24px;
  border-radius: var(--sn-r-card, 14px);
  background: linear-gradient(
    180deg,
    var(--sn-surface-top, #1c1c1e) 0%,
    var(--sn-surface, #19191b) 100%
  );
  text-align: center;
}

.sn-empty {
  max-width: 520px;
  margin: 0;
  font-size: 13.5px;
  line-height: 1.7;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-text-3, #85858b);
}

.sn-skeleton {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 448px;
  gap: 32px;
  align-items: start;
}

.sn-skeleton-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.sn-skeleton-card {
  height: 84px;
  border-radius: 12px;
  background: var(--sn-step-1, #0f0f10);
  animation: sn-skeleton-pulse 1.4s ease-in-out infinite alternate;
}

.sn-skeleton-aside {
  height: 360px;
  border-radius: var(--sn-r-card, 14px);
  background: var(--sn-surface, #19191b);
  animation: sn-skeleton-pulse 1.4s ease-in-out infinite alternate;
}

.sn-awards-workbench {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 448px;
  gap: 32px;
  align-items: start;
  transition: opacity 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-awards-workbench.is-dimmed {
  opacity: 0.55;
}

@keyframes sn-skeleton-pulse {
  from {
    opacity: 0.55;
  }
  to {
    opacity: 0.9;
  }
}

@media (max-width: 1100px) {
  .sn-awards-workbench,
  .sn-skeleton {
    grid-template-columns: minmax(0, 1fr);
  }

  .sn-skeleton-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 700px) {
  .sn-awards {
    padding: 0 20px 40px;
  }

  .sn-awards-title {
    font-size: 30px;
  }

  .sn-awards-head {
    align-items: flex-start;
  }

  .sn-awards-head .sn-btn {
    margin-left: auto;
  }

  .sn-skeleton-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .sn-btn,
  .sn-awards-workbench {
    transition: none;
  }

  .sn-skeleton-card,
  .sn-skeleton-aside {
    animation: none;
  }
}
</style>
