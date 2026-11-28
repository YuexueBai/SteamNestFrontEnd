<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { EligibilityView } from '@/composables/useGiftEligibility'
import type { GameSummary, ListStatus, ShopMode } from '@/types/games'

import GameCard from './GameCard.vue'
import GiftEligibilityBar from './GiftEligibilityBar.vue'

const props = defineProps<{
  items: GameSummary[]
  status: ListStatus
  error: string
  mode: ShopMode
  query: string
  page: number
  totalPages: number
  showPager: boolean
  statusLine: string
  bound: boolean
  bindingLoading: boolean
  bindingError: string
  eligibilityView: EligibilityView
  eligibilityRefreshing: boolean
  purchaseBusyId: number | null
}>()

const emit = defineEmits<{
  buy: [game: GameSummary]
  search: [query: string]
  'set-mode': [mode: 'featured' | 'catalog']
  'change-page': [page: number]
  'refresh-eligibility': []
  'add-friend': []
  retry: []
  'retry-binding': []
}>()

const queryInput = ref('')

watch(
  () => [props.mode, props.query] as const,
  ([mode, query]) => {
    queryInput.value = mode === 'search' ? query : ''
  },
  { immediate: true },
)

const loading = computed(() => props.status === 'loading')
const initialLoading = computed(() => loading.value && props.items.length === 0)
const emptyError = computed(() => props.status === 'error' && props.items.length === 0)
const empty = computed(() => props.status === 'ready' && props.items.length === 0)
const incrementalError = computed(() => props.status === 'error' && props.items.length > 0)

const emptyText = computed(() =>
  props.mode === 'search' ? '没有找到相关游戏。' : '暂无可赠送的游戏。',
)

const purchaseBlocked = computed(
  () =>
    props.bindingLoading ||
    Boolean(props.bindingError) ||
    (props.bound && !props.eligibilityView.canPurchase),
)

const purchaseBlockedReason = computed(() => {
  if (props.bindingLoading) return '正在读取绑定状态'
  if (props.bindingError) return props.bindingError
  if (props.bound && !props.eligibilityView.canPurchase) return props.eligibilityView.text
  return ''
})

const pagerPages = computed(() => {
  const total = Math.max(1, props.totalPages)
  const current = Math.min(total, Math.max(1, props.page))
  const start = Math.max(1, Math.min(current - 1, total - 2))
  const end = Math.min(total, start + 2)
  const pages: number[] = []
  for (let value = start; value <= end; value += 1) pages.push(value)
  return pages
})

function onSearch(): void {
  if (loading.value) return
  emit('search', queryInput.value)
}

function onMode(mode: 'featured' | 'catalog'): void {
  if (loading.value || props.mode === mode) return
  emit('set-mode', mode)
}

function onPage(target: number): void {
  if (loading.value) return
  emit('change-page', target)
}
</script>

<template>
  <section class="sn-shop-panel">
    <div class="sn-shop-toolbar" :aria-busy="loading">
      <form class="sn-shop-search" @submit.prevent="onSearch">
        <input
          v-model="queryInput"
          class="sn-shop-field"
          type="search"
          maxlength="120"
          placeholder="搜索 Steam 游戏"
          autocomplete="off"
          spellcheck="false"
          aria-label="搜索游戏"
          :disabled="loading"
        />
        <button class="sn-shop-btn is-secondary" type="submit" :disabled="loading">
          搜索
        </button>
      </form>

      <div class="sn-mode-group" role="group" aria-label="目录模式">
        <button
          class="sn-mode-btn"
          type="button"
          :aria-pressed="props.mode === 'featured'"
          :disabled="loading"
          @click="onMode('featured')"
        >
          推荐
        </button>
        <button
          class="sn-mode-btn"
          type="button"
          :aria-pressed="props.mode === 'catalog'"
          :disabled="loading"
          @click="onMode('catalog')"
        >
          全部游戏
        </button>
      </div>
    </div>

    <p v-if="!initialLoading && props.status !== 'idle'" class="sn-shop-status" role="status">
      {{ props.statusLine }}
    </p>

    <p v-if="props.bindingError" class="sn-shop-alert" role="alert">
      <span>{{ props.bindingError }}</span>
      <button class="sn-inline-btn" type="button" @click="emit('retry-binding')">重试</button>
    </p>

    <GiftEligibilityBar
      v-if="props.bound"
      :view="props.eligibilityView"
      :refreshing="props.eligibilityRefreshing"
      @refresh="emit('refresh-eligibility')"
      @add-friend="emit('add-friend')"
    />

    <div v-if="initialLoading" class="sn-game-grid" aria-hidden="true">
      <div v-for="index in 4" :key="index" class="sn-game-skeleton">
        <span class="sn-skeleton-cover" />
        <span class="sn-skeleton-line w-70" />
        <span class="sn-skeleton-line w-40" />
        <span class="sn-skeleton-line w-55" />
      </div>
    </div>

    <div v-else-if="emptyError" class="sn-shop-empty">
      <p class="sn-shop-empty-text" role="alert">{{ props.error }}</p>
      <button class="sn-shop-btn is-paper" type="button" @click="emit('retry')">重试</button>
    </div>

    <template v-else>
      <p v-if="incrementalError" class="sn-shop-alert" role="alert">
        <span>{{ props.error }}</span>
        <button class="sn-inline-btn" type="button" @click="emit('retry')">重试</button>
      </p>

      <div v-if="props.items.length > 0" class="sn-game-grid" :aria-busy="loading">
        <GameCard
          v-for="game in props.items"
          :key="game.app_id"
          :game="game"
          :busy="props.purchaseBusyId === game.app_id"
          :purchase-blocked="purchaseBlocked"
          :purchase-blocked-reason="purchaseBlockedReason"
          @buy="emit('buy', $event)"
        />
      </div>

      <div v-else-if="empty" class="sn-shop-empty">
        <p class="sn-shop-empty-text">{{ emptyText }}</p>
      </div>
    </template>

    <nav v-if="props.showPager && props.items.length > 0" class="sn-pager" aria-label="游戏目录分页">
      <button
        class="sn-page-btn"
        type="button"
        :disabled="loading || props.page <= 1"
        @click="onPage(props.page - 1)"
      >
        上一页
      </button>
      <button
        v-for="value in pagerPages"
        :key="value"
        class="sn-page-btn"
        :class="{ 'is-current': value === props.page }"
        type="button"
        :aria-current="value === props.page ? 'page' : undefined"
        :disabled="loading"
        @click="onPage(value)"
      >
        {{ value }}
      </button>
      <button
        class="sn-page-btn"
        type="button"
        :disabled="loading || props.page >= props.totalPages"
        @click="onPage(props.page + 1)"
      >
        下一页
      </button>
    </nav>
  </section>
</template>

<style scoped>
.sn-shop-panel {
  color: var(--sn-text, #ededed);
  font-family: var(--sn-font, "Inter", "Segoe UI", "PingFang SC", system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
}

.sn-shop-panel,
.sn-shop-panel * {
  box-sizing: border-box;
}

.sn-shop-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.sn-shop-search {
  display: flex;
  flex: 1;
  gap: 8px;
  min-width: 220px;
}

.sn-shop-field {
  flex: 1;
  min-width: 0;
  height: 38px;
  padding: 0 12px;
  border: 0;
  border-radius: 8px;
  background: var(--sn-step-1, #0f0f10);
  color: var(--sn-text, #ededed);
  font: inherit;
  font-size: 13px;
}

.sn-shop-field::placeholder {
  color: var(--sn-text-3, #85858b);
}

.sn-shop-field:focus {
  outline: none;
  box-shadow:
    0 0 0 2px var(--sn-focus-ring, rgba(226, 96, 60, 0.62)),
    0 0 0 6px var(--sn-focus-ring-soft, rgba(226, 96, 60, 0.14));
}

.sn-shop-field:disabled {
  color: var(--sn-text-3, #85858b);
}

.sn-mode-group {
  display: flex;
  flex: none;
  overflow: hidden;
  border-radius: 8px;
  background: var(--sn-step-1, #0f0f10);
}

.sn-mode-btn {
  height: 38px;
  padding: 0 14px;
  border: 0;
  background: transparent;
  color: var(--sn-text-2, #a1a1a6);
  font: inherit;
  font-size: 12.5px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-mode-btn:hover:not(:disabled):not([aria-pressed="true"]) {
  color: var(--sn-text, #ededed);
}

.sn-mode-btn[aria-pressed="true"] {
  background: var(--sn-paper, #ededed);
  color: var(--sn-paper-ink, #101011);
}

.sn-mode-btn:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: -2px;
}

.sn-mode-btn:disabled {
  cursor: not-allowed;
  opacity: 0.7;
}

.sn-shop-status {
  margin: 8px 0 12px;
  color: var(--sn-text-3, #85858b);
  font-size: 12px;
  line-height: 1.5;
}

.sn-shop-alert {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0 0 14px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--sn-danger-soft, rgba(229, 72, 77, 0.14));
  color: var(--sn-danger-text, #f0a3a6);
  font-size: 12px;
  line-height: 1.5;
}

.sn-inline-btn {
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

.sn-game-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

.sn-game-skeleton {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-radius: 12px;
  background: var(--sn-step-1, #0f0f10);
}

.sn-skeleton-cover {
  aspect-ratio: 16 / 9;
  border-radius: 8px;
  background: var(--sn-step-2, #232325);
  animation: sn-shop-pulse 1.4s ease-in-out infinite alternate;
}

.sn-skeleton-line {
  height: 12px;
  border-radius: 4px;
  background: var(--sn-step-2, #232325);
  animation: sn-shop-pulse 1.4s ease-in-out infinite alternate;
}

.sn-skeleton-line.w-70 {
  width: 70%;
}

.sn-skeleton-line.w-55 {
  width: 55%;
}

.sn-skeleton-line.w-40 {
  width: 40%;
}

.sn-shop-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  padding: 40px 24px;
  border-radius: var(--sn-r-card, 14px);
  background: linear-gradient(
    180deg,
    var(--sn-surface-top, #1c1c1e) 0%,
    var(--sn-surface, #19191b) 100%
  );
  text-align: center;
}

.sn-shop-empty-text {
  margin: 0;
  color: var(--sn-text-3, #85858b);
  font-size: 13.5px;
  line-height: 1.6;
}

.sn-shop-btn {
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

.sn-shop-btn.is-secondary {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
}

.sn-shop-btn.is-secondary:hover:not(:disabled) {
  background: var(--sn-step-4, #333336);
}

.sn-shop-btn.is-paper {
  background: var(--sn-paper, #ededed);
  color: var(--sn-paper-ink, #101011);
}

.sn-shop-btn.is-paper:hover:not(:disabled) {
  background: var(--sn-paper-hover, #f7f7f7);
}

.sn-shop-btn:active:not(:disabled) {
  transform: translateY(1px);
}

.sn-shop-btn:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 3px;
}

.sn-shop-btn:disabled {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text-3, #85858b);
  cursor: not-allowed;
}

.sn-pager {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin-top: 18px;
}

.sn-page-btn {
  min-width: 32px;
  height: 30px;
  padding: 0 10px;
  border: 0;
  border-radius: 7px;
  background: var(--sn-step-1, #0f0f10);
  color: var(--sn-text-2, #a1a1a6);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.sn-page-btn:hover:not(:disabled):not(.is-current) {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
}

.sn-page-btn.is-current {
  background: var(--sn-paper, #ededed);
  color: var(--sn-paper-ink, #101011);
  font-weight: var(--sn-w-medium, 460);
}

.sn-page-btn:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

.sn-page-btn:disabled {
  color: var(--sn-text-3, #85858b);
  cursor: not-allowed;
}

@keyframes sn-shop-pulse {
  from {
    opacity: 0.5;
  }
  to {
    opacity: 0.9;
  }
}

@media (max-width: 1100px) {
  .sn-game-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .sn-game-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .sn-shop-toolbar {
    align-items: stretch;
  }

  .sn-shop-search {
    flex-basis: 100%;
    min-width: 0;
  }

  .sn-mode-group {
    width: 100%;
  }

  .sn-mode-btn {
    flex: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sn-mode-btn,
  .sn-shop-btn {
    transition: none;
  }

  .sn-skeleton-cover,
  .sn-skeleton-line {
    animation: none;
  }
}
</style>
