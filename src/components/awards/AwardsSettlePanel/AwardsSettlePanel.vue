<script setup lang="ts">
import AwardProviderRow from '../AwardProviderRow/AwardProviderRow.vue'

import type { AwardsSettlePanelEmit, AwardsSettlePanelProps } from './AwardsSettlePanel'
import { useAwardsSettlePanelLogic } from './AwardsSettlePanel'

const props = defineProps<AwardsSettlePanelProps>()
const emit = defineEmits<AwardsSettlePanelEmit>()

const {
  shortageHintText,
  isInitialLoading,
  overflowing,
  canScrollUp,
  canScrollDown,
  thumbStyle,
  getProviderDotState,
  getProviderSubtitle,
  getProviderTooltip,
  getProviderDisabled,
  handleSelectProvider,
} = useAwardsSettlePanelLogic(props, emit)
</script>

<template>
  <aside class="awards-settle-panel" aria-label="结算">
    <section class="awards-settle-panel__section awards-settle-panel__providers-section">
      <header class="awards-settle-panel__label-row">
        <div class="awards-settle-panel__label-group">
          <h3 class="awards-settle-panel__label">服务账号</h3>
          <span v-if="overflowing" class="awards-settle-panel__count">
            {{ props.providers.length }}
          </span>
        </div>
        <span v-if="shortageHintText" class="awards-settle-panel__shortage-hint" role="status">
          {{ shortageHintText }}
        </span>
        <slot v-else name="providers-actions" />
      </header>

      <div
        class="awards-settle-panel__provider-scroll"
        :class="{
          'awards-settle-panel__provider-scroll--can-up': canScrollUp,
          'awards-settle-panel__provider-scroll--can-down': canScrollDown,
        }"
        :aria-busy="isInitialLoading"
      >
        <div
          v-if="isInitialLoading"
          class="awards-settle-panel__provider-list"
          aria-hidden="true"
        >
          <span v-for="index in 5" :key="index" class="awards-settle-panel__skeleton" />
        </div>

        <p v-else-if="props.providers.length === 0" class="awards-settle-panel__empty">
          暂无可用服务账号
        </p>

        <div
          v-else
          ref="providerListRef"
          class="awards-settle-panel__provider-list"
          role="radiogroup"
          aria-label="服务账号"
        >
          <AwardProviderRow
            v-for="provider in props.providers"
            :key="provider.steam_id"
            :provider="provider"
            :selected="provider.steam_id === props.providerId"
            :dot-state="getProviderDotState(provider.steam_id)"
            :subtitle-override="getProviderSubtitle(provider.steam_id)"
            :tooltip-override="getProviderTooltip(provider.steam_id)"
            :disabled-override="getProviderDisabled(provider.steam_id)"
            @select="handleSelectProvider"
          />
        </div>

        <span
          class="awards-settle-panel__scroll-fade awards-settle-panel__scroll-fade--top"
          aria-hidden="true"
        />
        <span
          class="awards-settle-panel__scroll-fade awards-settle-panel__scroll-fade--bottom"
          aria-hidden="true"
        />
        <span v-if="overflowing" class="awards-settle-panel__scroll-rail" aria-hidden="true">
          <span class="awards-settle-panel__scroll-thumb" :style="thumbStyle" />
        </span>
      </div>
    </section>

    <div v-if="$slots.target" class="awards-settle-panel__divider" aria-hidden="true" />

    <section
      v-if="$slots.target"
      class="awards-settle-panel__section awards-settle-panel__target-section"
    >
      <h3 class="awards-settle-panel__label">收礼账号</h3>
      <slot name="target" />
    </section>
  </aside>
</template>

<style scoped src="./AwardsSettlePanel.css"></style>
