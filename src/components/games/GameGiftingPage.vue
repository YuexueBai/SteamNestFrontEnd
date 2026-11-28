<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { useGameOrders } from '@/composables/useGameOrders'
import { useGameShop } from '@/composables/useGameShop'
import { useGiftEligibility } from '@/composables/useGiftEligibility'
import { useIdentityGate } from '@/composables/useIdentityGate'
import { useInventoryGifts } from '@/composables/useInventoryGifts'
import { useAuthStore } from '@/stores/auth'
import { useFeaturesStore } from '@/stores/features'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { GameSummary } from '@/types/games'
import type { GameOrder } from '@/types/orders'
import type { SteamAccount } from '@/types/steam'

import GameOrdersSection from './GameOrdersSection.vue'
import GamePurchaseDialog from './GamePurchaseDialog.vue'
import GameShopPanel from './GameShopPanel.vue'
import GiftHistorySection from './GiftHistorySection.vue'
import InventoryGiftPanel from './InventoryGiftPanel.vue'
import ServiceAccountFriendDialog from './ServiceAccountFriendDialog.vue'

type SectionTab = 'shop' | 'gifts'
type NoticeType = 'success' | 'error' | 'info'

interface PageNotice {
  type: NoticeType
  text: string
}

interface GiftPayload {
  giftId: string
  recipientSteamId: string
  message: string
}

const auth = useAuthStore()
const binding = useSteamBindingStore()
const features = useFeaturesStore()
const gate = useIdentityGate()
const route = useRoute()
const router = useRouter()

const tab = ref<SectionTab>(route.query.tab === 'gifts' ? 'gifts' : 'shop')
const notice = ref<PageNotice | null>(null)
let noticeTimer: ReturnType<typeof setTimeout> | null = null

const purchaseOpen = ref(false)
const purchaseGame = ref<GameSummary | null>(null)
const purchaseSubmitting = ref(false)
const purchaseError = ref('')
const purchaseDialogRef = ref<InstanceType<typeof GamePurchaseDialog> | null>(null)

const friendOpen = ref(false)
const giftPanelRef = ref<InstanceType<typeof InventoryGiftPanel> | null>(null)
const giftSubmitError = ref('')

const bootstrapped = ref(false)
let signedInTask: Promise<void> | null = null
let requiresBindingRetried = false

/** 401 统一交给全局 gate：清会话、关弹层并打开登录；页面不自己开登录遮罩。 */
function handleUnauthorized(): void {
  friendOpen.value = false
  purchaseOpen.value = false
  purchaseGame.value = null
  purchaseSubmitting.value = false
  gate.handleUnauthorized()
}

const {
  mode: shopMode,
  query: shopQuery,
  page: shopPage,
  items: shopItems,
  status: shopStatus,
  error: shopError,
  totalPages: shopTotalPages,
  showPager: shopShowPager,
  statusLine: shopStatusLine,
  loadFeatured,
  loadCatalog,
  search: searchShop,
  goToPage,
  retry: retryShop,
  reloadCurrent: reloadShopInventory,
  reset: resetShop,
} = useGameShop({
  onUnauthorized: handleUnauthorized,
  onForbidden: () => {
    void features.load(true)
  },
})

const {
  items: orderItems,
  status: ordersStatus,
  error: ordersError,
  actionError: ordersActionError,
  busy: ordersBusy,
  loaded: ordersLoaded,
  load: loadOrders,
  create: createOrder,
  pay: payOrder,
  cancel: cancelOrder,
  retry: retryOrder,
  clear: clearOrders,
} = useGameOrders({ onUnauthorized: handleUnauthorized })

const {
  data: eligibilityData,
  status: eligibilityStatus,
  error: eligibilityError,
  requiresBinding,
  view: eligibilityView,
  load: loadEligibility,
  clear: clearEligibility,
} = useGiftEligibility({ onUnauthorized: handleUnauthorized })

const {
  inventory,
  inventoryStatus,
  inventoryError,
  history,
  historyStatus,
  historyError,
  sending,
  loadInventory,
  loadHistory,
  send: sendInventoryGift,
  clearInventory,
  clear: clearGifts,
} = useInventoryGifts({ onUnauthorized: handleUnauthorized })

const token = computed(() => auth.session?.accessToken ?? '')
const authenticated = computed(() => auth.isAuthenticated)
const bound = computed(() => binding.status === 'bound')
const bindingLoading = computed(() => binding.status === 'idle' || binding.status === 'loading')
const bindingFailed = computed(() => binding.status === 'error')
const boundSteamId = computed(() => binding.account?.steam_id ?? '')
const eligibilityVisible = computed(() => bound.value && !requiresBinding.value)

const shopEnabled = computed(() => features.enabled('game_shop'))
const shopState = computed<'pending' | 'open' | 'closed'>(() => {
  if (features.status === 'ready') return shopEnabled.value ? 'open' : 'closed'
  if (features.status === 'error') return 'closed'
  return shopEnabled.value ? 'open' : 'pending'
})
const showShopPanel = computed(() => shopState.value === 'open')
const showShopPending = computed(() => shopState.value === 'pending')
const showShopClosed = computed(() => shopState.value === 'closed')

function setNotice(type: NoticeType, text: string): void {
  if (noticeTimer) clearTimeout(noticeTimer)
  notice.value = { type, text }
  noticeTimer = setTimeout(() => {
    notice.value = null
    noticeTimer = null
  }, 4200)
}

function clearNotice(): void {
  if (noticeTimer) {
    clearTimeout(noticeTimer)
    noticeTimer = null
  }
  notice.value = null
}

function setTab(next: SectionTab): void {
  if (tab.value === next) return
  tab.value = next
  const query = { ...route.query }
  if (next === 'gifts') query.tab = 'gifts'
  else delete query.tab
  void router.replace({ query })
}

watch(
  () => route.query.tab,
  (value) => {
    const next: SectionTab = value === 'gifts' ? 'gifts' : 'shop'
    if (tab.value !== next) tab.value = next
  },
)

function loadSignedIn(): Promise<void> {
  if (!authenticated.value) return Promise.resolve()
  if (signedInTask) return signedInTask

  signedInTask = (async () => {
    // 订单与记录只依赖登录，先发，不等功能开关或绑定。
    void loadOrders()
    void loadHistory()
    if (features.status === 'idle' || features.status === 'error') void features.load()

    if (binding.status === 'idle' || binding.status === 'loading') {
      await binding.load()
    }
    if (!authenticated.value) return

    if (binding.status === 'bound') {
      void loadEligibility(false)
      if (tab.value === 'gifts') void loadInventory()
    }

    // 开关已就绪时立即拉推荐；仍在加载时由 shopState watcher 接手。
    if (shopState.value === 'open' && shopStatus.value === 'idle') void loadFeatured()
  })().finally(() => {
    signedInTask = null
  })

  return signedInTask
}

function resetSignedIn(): void {
  resetShop()
  clearOrders()
  clearEligibility()
  clearGifts()
  purchaseOpen.value = false
  purchaseGame.value = null
  purchaseSubmitting.value = false
  purchaseError.value = ''
  friendOpen.value = false
  giftSubmitError.value = ''
  clearNotice()
}

onMounted(async () => {
  await auth.restore()
  bootstrapped.value = true
  if (!authenticated.value) return
  await loadSignedIn()
})

onBeforeUnmount(() => {
  if (noticeTimer) {
    clearTimeout(noticeTimer)
    noticeTimer = null
  }
})

// 登录成功：加载目录、订单与记录；不自动打开登录或绑定遮罩。
watch(authenticated, (value, previous) => {
  if (!bootstrapped.value) return
  if (!value) {
    resetSignedIn()
    return
  }
  if (!previous) void loadSignedIn()
})

// 绑定成功后重新读资格（不能沿用绑定前的空状态）；解绑后清资格与库存并刷新订单。
watch(
  () => binding.status,
  (value, previous) => {
    if (!authenticated.value) return
    if (value === 'bound') {
      void loadEligibility(false)
      if (tab.value === 'gifts') void loadInventory()
      return
    }
    if (value === 'unbound' && previous !== 'unbound') {
      clearEligibility()
      clearInventory()
      void loadOrders()
    }
  },
)

// 资格接口返回「请先绑定」时，转为绑定引导：刷新绑定的唯一事实来源。
// 每次回退只重试一次，避免后端绑定/资格不一致时形成请求循环。
watch(requiresBinding, (value) => {
  if (!value) {
    requiresBindingRetried = false
    return
  }
  if (requiresBindingRetried) return
  requiresBindingRetried = true
  void binding.load(true)
})

watch(shopState, (value) => {
  if (value !== 'open' || !authenticated.value) return
  if (shopStatus.value === 'idle') void loadFeatured()
  // 开关重新打开时静默刷新当前列表，避免沿用关闭前的库存。
  else if (shopStatus.value === 'ready') void reloadShopInventory()
})

watch(tab, (value) => {
  if (!authenticated.value || value !== 'gifts') return
  if (historyStatus.value === 'idle') void loadHistory()
  if (bound.value && inventoryStatus.value === 'idle') void loadInventory()
})

async function onLogin(): Promise<void> {
  await gate.openLogin()
}

function closePurchase(): void {
  if (purchaseSubmitting.value) return
  purchaseOpen.value = false
  purchaseGame.value = null
  purchaseError.value = ''
}

async function onBuy(game: GameSummary): Promise<void> {
  const wasBound = bound.value
  const account = await gate.promptBind({ context: 'checkout' })
  if (!account) return // 取消：保留列表、筛选与滚动位置
  if (!authenticated.value) return

  // 绑定成功后必须重新 loadEligibility()，不能沿用绑定前的空状态。
  if (!wasBound || eligibilityStatus.value !== 'ready' || requiresBinding.value) {
    await loadEligibility(false)
  }
  if (!authenticated.value || requiresBinding.value) return

  if (
    eligibilityStatus.value === 'ready' &&
    eligibilityData.value !== null &&
    !eligibilityData.value.eligible
  ) {
    // 具体原因由资格条承担，不打开确认弹层，避免重复文案。
    return
  }

  purchaseGame.value = game
  purchaseError.value = ''
  purchaseOpen.value = true
}

async function onPurchaseSubmit(message: string): Promise<void> {
  if (!purchaseGame.value || purchaseSubmitting.value) return

  const game = purchaseGame.value
  purchaseSubmitting.value = true
  purchaseError.value = ''

  const result = await createOrder(game.app_id, message)
  purchaseSubmitting.value = false

  if (result.ok) {
    purchaseOpen.value = false
    purchaseGame.value = null
    setNotice(
      'success',
      `已锁定一份「${result.order.game_name || game.name}」，请在 15 分钟内完成支付。`,
    )
    void reloadShopInventory()
    return
  }

  if (result.kind === 'unauthorized') {
    purchaseOpen.value = false
    purchaseGame.value = null
    handleUnauthorized()
    return
  }

  if (result.kind === 'forbidden') {
    purchaseOpen.value = false
    purchaseGame.value = null
    setNotice('info', '游戏出售服务暂未开放。')
    void features.load(true)
    return
  }

  purchaseError.value = result.message
  if (result.kind === 'conflict') {
    void loadEligibility(true)
    void reloadShopInventory()
    purchaseDialogRef.value?.reloadDetail()
  }
}

function onPurchaseForbidden(): void {
  purchaseOpen.value = false
  purchaseGame.value = null
  purchaseError.value = ''
  setNotice('info', '游戏出售服务暂未开放。')
  void features.load(true)
}

async function onPay(order: GameOrder): Promise<void> {
  const result = await payOrder(order)
  if (!result.ok) {
    if (result.kind === 'unauthorized') handleUnauthorized()
    else void reloadShopInventory()
    return
  }
  if (result.order.status === 'gifted') {
    setNotice('success', `支付成功，服务账号已赠送「${result.order.game_name}」。`)
  } else if (result.order.status === 'paid') {
    setNotice('info', '支付成功，赠送尚未完成，可稍后重试赠送。')
  }
  void reloadShopInventory()
}

async function onCancel(order: GameOrder): Promise<void> {
  const result = await cancelOrder(order)
  if (!result.ok) {
    if (result.kind === 'unauthorized') handleUnauthorized()
    else void reloadShopInventory()
    return
  }
  setNotice('success', '订单已取消，锁定的礼物已释放。')
  void reloadShopInventory()
}

async function onRetry(order: GameOrder): Promise<void> {
  const result = await retryOrder(order)
  if (!result.ok) {
    if (result.kind === 'unauthorized') handleUnauthorized()
    else void reloadShopInventory()
    return
  }
  // 仍是 paid 时错误写在订单卡片上，不在页面重复同一条原因。
  if (result.order.status === 'gifted') {
    setNotice('success', `服务账号已赠送「${result.order.game_name}」。`)
  }
  void reloadShopInventory()
}

function onShopMode(mode: 'featured' | 'catalog'): void {
  if (mode === 'featured') void loadFeatured()
  else void loadCatalog(1)
}

function onGoToPage(target: number): void {
  void goToPage(target)
}

function onRefreshEligibility(): void {
  if (bound.value) void loadEligibility(true)
}

function onRetryBinding(): void {
  void binding.load(true)
}

function onRecheckFeatures(): void {
  void features.load(true)
}

async function onBindForGifts(): Promise<void> {
  // 绑定成功后由绑定状态 watcher 重新加载库存与好友；不自动提交。
  await gate.promptBind({ context: 'checkout' })
}

async function openFriendDialog(): Promise<void> {
  if (!authenticated.value) return
  friendOpen.value = true
  if (bound.value && eligibilityStatus.value === 'idle') void loadEligibility(false)
}

function closeFriendDialog(): void {
  friendOpen.value = false
}

function onFriendBound(account: SteamAccount): void {
  // 绑定成功后不关闭弹窗，继续显示服务账号。
  binding.setBound(account)
  if (eligibilityStatus.value !== 'ready') void loadEligibility(false)
}

function onFriendConflict(): void {
  void binding.load(true)
}

function onFriendRecheck(): void {
  if (bound.value) {
    void loadEligibility(true)
    return
  }
  void binding.load(true)
}

async function onSendGift(payload: GiftPayload): Promise<void> {
  giftSubmitError.value = ''
  const result = await sendInventoryGift(
    payload.giftId,
    payload.recipientSteamId,
    payload.message,
  )

  if (result.ok) {
    setNotice('success', '游戏赠送成功。')
    giftPanelRef.value?.resetAfterSuccess()
    return
  }
  if (result.kind === 'unauthorized') {
    handleUnauthorized()
    return
  }
  giftSubmitError.value = result.message
}
</script>

<template>
  <section class="sn-gifting">
    <header class="sn-page-head">
      <div class="sn-page-heading">
        <h1 class="sn-page-title">游戏赠送</h1>
        <p class="sn-page-sub">挑选游戏送给好友，或直接送出库存礼物。</p>
      </div>
      <div v-if="authenticated" class="sn-page-actions">
        <button class="sn-btn is-secondary" type="button" aria-haspopup="dialog" @click="openFriendDialog">
          服务账号好友
        </button>
      </div>
    </header>

    <div
      v-if="notice"
      class="sn-page-notice"
      :class="`is-${notice.type}`"
      :role="notice.type === 'error' ? 'alert' : 'status'"
      aria-live="polite"
    >
      <span class="sn-notice-dot" aria-hidden="true" />
      {{ notice.text }}
    </div>

    <section v-if="!auth.restored" class="sn-state-card" aria-busy="true">
      <p class="sn-state-text">正在读取登录状态…</p>
    </section>

    <section v-else-if="!authenticated" class="sn-state-card">
      <h2 class="sn-state-title">登录后浏览游戏目录</h2>
      <p class="sn-state-text">游戏目录与订单仅对已登录账号开放。</p>
      <button class="sn-btn is-paper" type="button" @click="onLogin">登录</button>
    </section>

    <template v-else>
      <div class="sn-tabs" role="tablist" aria-label="游戏赠送分区">
        <button
          class="sn-tab"
          type="button"
          role="tab"
          :aria-selected="tab === 'shop'"
          aria-controls="sn-tab-shop"
          @click="setTab('shop')"
        >
          购买赠送
        </button>
        <button
          class="sn-tab"
          type="button"
          role="tab"
          :aria-selected="tab === 'gifts'"
          aria-controls="sn-tab-gifts"
          @click="setTab('gifts')"
        >
          库存礼物
        </button>
      </div>

      <section v-if="tab === 'shop'" id="sn-tab-shop" role="tabpanel" aria-label="购买赠送">
        <div v-if="showShopPending" class="sn-shop-pending" aria-busy="true">
          <p>正在读取服务状态…</p>
          <span class="sn-pending-line w-40" aria-hidden="true" />
          <span class="sn-pending-line w-70" aria-hidden="true" />
        </div>

        <div v-else-if="showShopClosed" class="sn-closed-notice">
          <div class="sn-closed-copy">
            <h2>游戏出售服务暂未开放</h2>
            <p>已有订单仍可支付、取消或重试赠送。</p>
          </div>
          <button class="sn-btn is-secondary" type="button" @click="onRecheckFeatures">
            重新检查
          </button>
        </div>

        <GameShopPanel
          v-if="showShopPanel"
          :items="shopItems"
          :status="shopStatus"
          :error="shopError"
          :mode="shopMode"
          :query="shopQuery"
          :page="shopPage"
          :total-pages="shopTotalPages"
          :show-pager="shopShowPager"
          :status-line="shopStatusLine"
          :bound="eligibilityVisible"
          :binding-loading="bindingLoading"
          :binding-error="bindingFailed ? binding.error : ''"
          :eligibility-view="eligibilityView"
          :eligibility-refreshing="eligibilityStatus === 'loading'"
          :purchase-busy-id="purchaseOpen ? purchaseGame?.app_id ?? null : null"
          @buy="onBuy"
          @search="searchShop"
          @set-mode="onShopMode"
          @change-page="onGoToPage"
          @refresh-eligibility="onRefreshEligibility"
          @add-friend="openFriendDialog"
          @retry="retryShop"
          @retry-binding="onRetryBinding"
        />

        <GameOrdersSection
          :items="orderItems"
          :status="ordersStatus"
          :error="ordersError"
          :action-error="ordersActionError"
          :busy="ordersBusy"
          :loaded="ordersLoaded"
          @refresh="loadOrders"
          @pay="onPay"
          @cancel="onCancel"
          @retry="onRetry"
        />
      </section>

      <section v-else id="sn-tab-gifts" role="tabpanel" aria-label="库存礼物">
        <div class="sn-gift-layout">
          <div class="sn-gift-main">
            <div v-if="bindingLoading" class="sn-lock-card" aria-busy="true">
              <p class="sn-state-text">正在读取绑定状态…</p>
            </div>

            <div v-else-if="bindingFailed" class="sn-lock-card">
              <h2 class="sn-state-title">无法读取绑定状态</h2>
              <p class="sn-state-text">{{ binding.error }}</p>
              <button class="sn-btn is-paper" type="button" @click="onRetryBinding">
                重试
              </button>
            </div>

            <div v-else-if="!bound" class="sn-lock-card">
              <h2 class="sn-state-title">绑定 Steam 后使用库存礼物</h2>
              <p class="sn-state-text">需要读取你的 Steam 库存与好友列表。</p>
              <button class="sn-btn is-paper" type="button" @click="onBindForGifts">
                绑定 Steam 账号
              </button>
            </div>

            <InventoryGiftPanel
              v-else
              ref="giftPanelRef"
              :bound-steam-id="boundSteamId"
              :inventory="inventory"
              :inventory-status="inventoryStatus"
              :inventory-error="inventoryError"
              :submitting="sending"
              :submit-error="giftSubmitError"
              @send="onSendGift"
              @reload-inventory="loadInventory"
            />
          </div>

          <GiftHistorySection
            class="sn-gift-aside"
            :items="history"
            :status="historyStatus"
            :error="historyError"
            @refresh="loadHistory"
          />
        </div>
      </section>
    </template>

    <GamePurchaseDialog
      ref="purchaseDialogRef"
      :open="purchaseOpen"
      :token="token"
      :game="purchaseGame"
      :recipient-steam-id="boundSteamId"
      :submitting="purchaseSubmitting"
      :error="purchaseError"
      @close="closePurchase"
      @submit="onPurchaseSubmit"
      @unauthorized="handleUnauthorized"
      @forbidden="onPurchaseForbidden"
    />

    <ServiceAccountFriendDialog
      :open="friendOpen"
      :token="token"
      :binding-status="binding.status"
      :eligibility="eligibilityData"
      :eligibility-status="eligibilityStatus"
      :eligibility-error="eligibilityError"
      @close="closeFriendDialog"
      @bound="onFriendBound"
      @conflict="onFriendConflict"
      @recheck="onFriendRecheck"
      @unauthorized="handleUnauthorized"
    />
  </section>
</template>

<style scoped>
.sn-gifting {
  box-sizing: border-box;
  max-width: 1216px;
  margin: 0 auto;
  padding: 32px 48px 56px;
  color: var(--sn-text, #ededed);
  font-family: var(--sn-font, "Inter", "Segoe UI Variable Text", "Segoe UI", "PingFang SC",
    "HarmonyOS Sans SC", "Microsoft YaHei", system-ui, sans-serif);
  font-weight: var(--sn-w-body, 380);
  font-variant-numeric: tabular-nums;
}

.sn-gifting *,
.sn-gifting *::before,
.sn-gifting *::after {
  box-sizing: border-box;
}

.sn-page-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 18px;
  margin-bottom: 14px;
}

.sn-page-heading {
  min-width: 0;
}

.sn-page-title {
  margin: 0;
  color: var(--sn-text, #ededed);
  font-size: 30px;
  font-weight: var(--sn-w-medium, 460);
  letter-spacing: -0.012em;
  line-height: 1.2;
}

.sn-page-sub {
  margin: 6px 0 0;
  color: var(--sn-text-3, #85858b);
  font-size: 13.5px;
  line-height: 1.6;
}

.sn-page-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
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
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    transform 140ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-btn.is-secondary {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
}

.sn-btn.is-secondary:hover:not(:disabled) {
  background: var(--sn-step-4, #333336);
}

.sn-btn.is-paper {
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

.sn-page-notice {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;
  padding: 10px 12px;
  border-radius: 8px;
  font-size: 12px;
  line-height: 1.5;
}

.sn-page-notice.is-success {
  background: var(--sn-success-soft, rgba(76, 195, 138, 0.12));
  color: var(--sn-success, #4cc38a);
}

.sn-page-notice.is-error {
  background: var(--sn-danger-soft, rgba(229, 72, 77, 0.14));
  color: var(--sn-danger-text, #f0a3a6);
}

.sn-page-notice.is-info {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text-2, #a1a1a6);
}

.sn-notice-dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.sn-state-card,
.sn-lock-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 44px 24px;
  border-radius: var(--sn-r-card, 14px);
  background: linear-gradient(
    180deg,
    var(--sn-surface-top, #1c1c1e) 0%,
    var(--sn-surface, #19191b) 100%
  );
  text-align: center;
}

.sn-lock-card {
  padding: 48px 24px;
}

.sn-state-title {
  margin: 0;
  color: var(--sn-text, #ededed);
  font-size: 17px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1.35;
}

.sn-state-text {
  max-width: 520px;
  margin: 0;
  color: var(--sn-text-3, #85858b);
  font-size: 13px;
  line-height: 1.65;
}

.sn-tabs {
  display: flex;
  gap: 22px;
  margin-bottom: 16px;
  box-shadow: inset 0 -1px 0 var(--sn-step-2, #232325);
}

.sn-tab {
  position: relative;
  height: 38px;
  padding: 0 2px;
  border: 0;
  background: none;
  color: var(--sn-text-3, #85858b);
  font: inherit;
  font-size: 13.5px;
  cursor: pointer;
}

.sn-tab[aria-selected="true"] {
  color: var(--sn-text, #ededed);
  font-weight: var(--sn-w-medium, 460);
}

.sn-tab[aria-selected="true"]::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 2px;
  border-radius: 1px;
  background: var(--sn-accent, #e2603c);
}

.sn-tab:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 3px;
}

.sn-shop-pending {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 22px;
  border-radius: var(--sn-r-card, 14px);
  background: linear-gradient(
    180deg,
    var(--sn-surface-top, #1c1c1e) 0%,
    var(--sn-surface, #19191b) 100%
  );
}

.sn-shop-pending p {
  margin: 0;
  color: var(--sn-text-3, #85858b);
  font-size: 12.5px;
}

.sn-pending-line {
  height: 12px;
  border-radius: 4px;
  background: var(--sn-step-2, #232325);
  animation: sn-gifting-pulse 1.4s ease-in-out infinite alternate;
}

.sn-pending-line.w-70 {
  width: 70%;
}

.sn-pending-line.w-40 {
  width: 40%;
}

.sn-closed-notice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
  margin-bottom: 20px;
  padding: 18px 20px;
  border-radius: var(--sn-r-card, 14px);
  background: linear-gradient(
    180deg,
    var(--sn-surface-top, #1c1c1e) 0%,
    var(--sn-surface, #19191b) 100%
  );
}

.sn-closed-copy {
  min-width: 0;
  flex: 1;
}

.sn-closed-copy h2 {
  margin: 0;
  color: var(--sn-text, #ededed);
  font-size: 15px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1.4;
}

.sn-closed-copy p {
  margin: 4px 0 0;
  color: var(--sn-text-3, #85858b);
  font-size: 12.5px;
  line-height: 1.5;
}

.sn-gift-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 400px;
  gap: 16px;
  align-items: start;
}

.sn-gift-main {
  min-width: 0;
}

.sn-gift-aside {
  min-width: 0;
}

@keyframes sn-gifting-pulse {
  from {
    opacity: 0.5;
  }
  to {
    opacity: 0.9;
  }
}

@media (max-width: 1100px) {
  .sn-gift-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 760px) {
  .sn-gifting {
    padding: 24px 20px 40px;
  }

  .sn-page-head {
    align-items: flex-start;
  }

  .sn-page-actions {
    margin-left: auto;
  }

  .sn-closed-notice {
    align-items: flex-start;
  }

  .sn-closed-notice .sn-btn {
    margin-left: 0;
  }
}

@media (max-width: 560px) {
  .sn-gifting {
    padding: 20px 16px 36px;
  }

  .sn-page-title {
    font-size: 24px;
  }

  .sn-page-actions {
    width: 100%;
  }

  .sn-page-actions .sn-btn {
    width: 100%;
  }

  .sn-state-card,
  .sn-lock-card {
    padding: 36px 18px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sn-btn {
    transition: none;
  }

  .sn-pending-line {
    animation: none;
  }
}
</style>
