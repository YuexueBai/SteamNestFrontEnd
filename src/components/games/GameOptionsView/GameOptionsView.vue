<script setup lang="ts">
import { RingDotLoader, SmartImage } from '@/framework'
import type { GamePurchaseOption } from '@/types/games'

import { type GameOptionsViewProps, useGameOptionsViewLogic } from './GameOptionsView'

const props = withDefaults(defineProps<GameOptionsViewProps>(), {
  preferredCoverUrl: null, orders: () => [], recipientSteamId: null, ownedAppIds: null,
  loading: false, error: '', hydrationError: '',
})
const emit = defineEmits<{
  back: []; 'select-option': [option: GamePurchaseOption]; 'retry-quote': []; 'retry-page': []; 'retry-hydration': []
}>()
const {
  dlcFilter, storeHref, coverCandidates, editions, bundles, allDlcs, shouldShowDlcFilter, filteredDlcs,
  visibleDlcs, hasHiddenDlcs, isInitialLoading, isInitialError, isBundleContentPending, isBundleContentError,
  isDlcPending, isDlcError, shouldShowEmpty, isSelected, optionPriceText, optionOriginalPriceText, optionDiscountText,
  optionDisabledReason, isOptionMuted, isBundleExpanded, toggleBundleExpanded, bundleQuoteSummary,
  isQuoteLoadingFor, bundleItemOwnership, bundleItemOwnershipText, handleSelectOption, handleRetryQuote,
  handleExpandDlcs, handleRetryPage, handleRetryHydration,
} = useGameOptionsViewLogic(props, emit)
</script>

<template>
  <div class="game-options-view">
    <section class="game-options-view__hero" :aria-label="props.page.name">
      <span class="game-options-view__hero-backdrop" aria-hidden="true">
        <SmartImage :sources="coverCandidates" :fallback-text="props.page.name" />
      </span>
      <span class="game-options-view__hero-scrim" aria-hidden="true" />
      <div class="game-options-view__hero-bar">
        <button class="game-options-view__hero-pill game-options-view__back sn-focus" type="button" aria-label="返回列表" title="返回列表 (Esc)" @click="emit('back')">
          <span class="game-options-view__back-icon" aria-hidden="true">←</span><span>返回</span>
        </button>
        <a v-if="storeHref" class="game-options-view__hero-pill game-options-view__store-link sn-focus" :href="storeHref" target="_blank" rel="noopener noreferrer" aria-label="在 Steam 商店中打开" title="在 Steam 商店中打开">
          <span>Steam 商店</span><span aria-hidden="true">↗</span>
        </a>
      </div>
      <div class="game-options-view__hero-meta">
        <h3 class="game-options-view__game-name" :title="props.page.name">{{ props.page.name }}</h3>
        <p v-if="props.page.short_description" class="game-options-view__desc">{{ props.page.short_description }}</p>
      </div>
    </section>
    <div v-if="isInitialLoading" class="game-options-view__loading" role="status" aria-live="polite">
      <div class="game-options-view__skeleton-group" aria-hidden="true">
        <span v-for="index in 3" :key="index" class="game-options-view__skeleton-row">
          <span class="game-options-view__skeleton-dot" />
          <span class="game-options-view__skeleton-line is-wide" />
          <span class="game-options-view__skeleton-line is-narrow" />
        </span>
      </div>
      <p class="game-options-view__status-line"><RingDotLoader :size="16" :dot-size="3" /><span>正在读取游戏版本与简介…</span></p>
    </div>
    <div v-else-if="isInitialError" class="game-options-view__error-card" role="alert">
      <p class="game-options-view__error-text">{{ props.error }}</p>
      <button class="game-options-view__retry-button sn-btn sn-btn--paper sn-focus" type="button" @click="handleRetryPage">重试</button>
    </div>
    <template v-else>
      <div v-if="shouldShowEmpty" class="game-options-view__empty">
        <p>该商店页当前暂无可购买的付费项目。</p>
      </div>
      <div v-else class="game-options-view__groups">
        <section v-if="editions.length > 0" class="game-options-view__group" aria-label="游戏版本">
          <div class="game-options-view__group-head">
            <h4 class="game-options-view__group-title">游戏版本</h4>
            <span class="game-options-view__group-count">{{ editions.length }} 项</span>
          </div>
          <div class="game-options-view__list" role="radiogroup" aria-label="游戏版本">
            <button v-for="option in editions" :key="option.option_key" class="game-options-view__row sn-focus" :class="{ 'is-selected': isSelected(option), 'is-muted': isOptionMuted(option) }" type="button" role="radio"
              :aria-checked="isSelected(option)" @click="handleSelectOption(option)">
              <span class="game-options-view__radio" aria-hidden="true" />
              <span class="game-options-view__row-main">
                <span class="game-options-view__row-name">{{ option.name }}</span>
                <span v-if="optionDisabledReason(option)" class="game-options-view__tag is-danger">{{ optionDisabledReason(option) }}</span>
              </span>
              <span class="game-options-view__row-price">
                <s v-if="optionOriginalPriceText(option)" class="game-options-view__price-original">{{ optionOriginalPriceText(option) }}</s>
                <span class="game-options-view__price-current">{{ optionPriceText(option) }}</span>
                <span v-if="optionDiscountText(option)" class="game-options-view__discount">{{ optionDiscountText(option) }}</span>
              </span>
            </button>
          </div>
        </section>
        <section v-if="bundles.length > 0" class="game-options-view__group" aria-label="捆绑包">
          <div class="game-options-view__group-head">
            <h4 class="game-options-view__group-title">捆绑包</h4>
            <span class="game-options-view__group-count">{{ bundles.length }} 项</span>
          </div>
          <div class="game-options-view__list" role="radiogroup" aria-label="捆绑包">
            <div v-for="option in bundles" :key="option.option_key" class="game-options-view__bundle-card" :class="{ 'is-selected': isSelected(option), 'is-muted': isOptionMuted(option) }">
              <button class="game-options-view__row game-options-view__row--bundle sn-focus" :class="{ 'is-selected': isSelected(option) }" type="button" role="radio" :aria-checked="isSelected(option)"
                @click="handleSelectOption(option)">
                <span class="game-options-view__radio" aria-hidden="true" />
                <span class="game-options-view__row-main">
                  <span class="game-options-view__row-name">{{ option.name }}</span>
                  <span v-if="optionDisabledReason(option)" class="game-options-view__tag is-danger">{{ optionDisabledReason(option) }}</span>
                </span>
                <span class="game-options-view__row-price">
                  <s v-if="optionOriginalPriceText(option)" class="game-options-view__price-original">{{ optionOriginalPriceText(option) }}</s>
                  <span class="game-options-view__price-current">{{ optionPriceText(option) }}</span>
                  <span v-if="optionDiscountText(option)" class="game-options-view__discount">{{ optionDiscountText(option) }}</span>
                </span>
              </button>
              <div v-if="bundleQuoteSummary(option).tone !== 'none'" class="game-options-view__quote-banner" :class="`is-${bundleQuoteSummary(option).tone}`"
                :role="bundleQuoteSummary(option).tone === 'error' || bundleQuoteSummary(option).tone === 'blocked' ? 'alert' : 'status'">
                <span>{{ bundleQuoteSummary(option).text }}</span>
                <button v-if="bundleQuoteSummary(option).tone === 'error'" class="game-options-view__inline-action sn-focus" type="button" @click.stop="handleRetryQuote">重试核算</button>
              </div>
              <div v-if="(option.included_items && option.included_items.length > 0) || isBundleContentPending || isBundleContentError" class="game-options-view__bundle-footer">
                <template v-if="option.included_items && option.included_items.length > 0">
                  <button class="game-options-view__expand-toggle sn-focus" :class="{ 'is-loading': isQuoteLoadingFor(option) }" type="button" :aria-busy="isQuoteLoadingFor(option)"
                    :aria-expanded="isBundleExpanded(option.option_key)" @click.stop="toggleBundleExpanded(option.option_key)">
                    <template v-if="isQuoteLoadingFor(option)">正在核算包含内容（{{ option.included_items.length }} 项）…
</template>
                    <template v-else>{{ isBundleExpanded(option.option_key) ? `收起包含内容（${option.included_items.length} 项）` :
                      `查看包含内容（${option.included_items.length} 项）` }}</template>
                  </button>
                  <ul v-if="isBundleExpanded(option.option_key)" class="game-options-view__included-list">
                    <li v-for="(item, idx) in option.included_items" :key="`${item.app_id ?? item.package_id ?? idx}-${item.name}`" class="game-options-view__included-item" :class="`is-${bundleItemOwnership(option, item)}`">
                      <span class="game-options-view__ownership-dot" aria-hidden="true" />
                      <span class="game-options-view__included-name">{{ item.name }}</span>
                      <span v-if="bundleItemOwnershipText(bundleItemOwnership(option, item))" class="sn-sr-only">（{{
                        bundleItemOwnershipText(bundleItemOwnership(option, item)) }}）</span>
                    </li>
                  </ul>
                </template>
                <p v-else-if="isBundleContentPending" class="game-options-view__pending-line">正在读取包含内容…</p>
                <p v-else class="game-options-view__pending-line is-error">
                  <span>读取包含内容失败</span>
                  <button class="game-options-view__inline-action sn-focus" type="button" @click.stop="handleRetryHydration">重试</button>
                </p>
              </div>
            </div>
          </div>
        </section>
        <section v-if="allDlcs.length > 0" class="game-options-view__group" aria-label="可下载内容">
          <div class="game-options-view__group-head">
            <h4 class="game-options-view__group-title">可下载内容（DLC）</h4>
            <span class="game-options-view__group-count">{{ allDlcs.length }} 项</span>
          </div>
          <p class="game-options-view__group-tip">赠送 DLC 需收礼账号已拥有主游戏本体</p>
          <input v-if="shouldShowDlcFilter" v-model="dlcFilter" class="game-options-view__dlc-filter" type="search" maxlength="80" placeholder="筛选 DLC 名称…" autocomplete="off" spellcheck="false" aria-label="筛选 DLC 名称" />
          <div v-if="visibleDlcs.length > 0" class="game-options-view__list" role="radiogroup" aria-label="可下载内容">
            <button v-for="option in visibleDlcs" :key="option.option_key" class="game-options-view__row sn-focus" :class="{ 'is-selected': isSelected(option), 'is-muted': isOptionMuted(option) }" type="button"
              role="radio" :aria-checked="isSelected(option)" @click="handleSelectOption(option)">
              <span class="game-options-view__radio" aria-hidden="true" />
              <span class="game-options-view__row-main">
                <span class="game-options-view__row-name">{{ option.name }}</span>
                <span v-if="optionDisabledReason(option)" class="game-options-view__tag is-danger">{{ optionDisabledReason(option) }}</span>
              </span>
              <span class="game-options-view__row-price">
                <s v-if="optionOriginalPriceText(option)" class="game-options-view__price-original">{{ optionOriginalPriceText(option) }}</s>
                <span class="game-options-view__price-current">{{ optionPriceText(option) }}</span>
                <span v-if="optionDiscountText(option)" class="game-options-view__discount">{{ optionDiscountText(option) }}</span>
              </span>
            </button>
          </div>
          <p v-else class="game-options-view__filter-empty">没有匹配的 DLC。</p>
          <button v-if="hasHiddenDlcs" class="game-options-view__show-all sn-focus" type="button" @click="handleExpandDlcs">展开全部 {{ filteredDlcs.length
            }} 个 DLC</button>
        </section>
        <div v-if="isDlcPending" class="game-options-view__status-bar" role="status" aria-live="polite">
          <RingDotLoader :size="14" :dot-size="3" /><span>正在加载可下载内容（DLC）…</span>
        </div>
        <div v-else-if="isDlcError" class="game-options-view__inline-alert" role="alert">
          <span>{{ props.hydrationError || (allDlcs.length > 0 ? '部分可下载内容读取失败' : '读取可下载内容失败') }}</span>
          <button class="game-options-view__inline-action sn-focus" type="button" @click="handleRetryHydration">重试</button>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped src="./GameOptionsView.css"></style>
