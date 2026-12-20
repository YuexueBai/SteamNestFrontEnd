<script setup lang="ts">
import { SmartImage } from '@/framework'

import pointsCoinUrl from '../points-coin.svg'

import type { MobileProviderBarEmit, MobileProviderBarProps } from './MobileProviderBar'
import { useMobileProviderBarLogic } from './MobileProviderBar'

const props = withDefaults(defineProps<MobileProviderBarProps>(), { loading: false })
const emit = defineEmits<MobileProviderBarEmit>()
const {
  isLoading, isEmpty, displayName, avatarSources, isAvatarReady, dotToneClass, isDotPending,
  showCoin, metricText, friendPill, barAriaLabel, handleOpenSheet,
} = useMobileProviderBarLogic(props, emit)
</script>

<template>
  <div v-if="isLoading" class="mobile-provider-bar mobile-provider-bar--skeleton" aria-hidden="true">
    <span class="mobile-provider-bar__skeleton-avatar" />
    <span class="mobile-provider-bar__skeleton-line" />
    <span class="mobile-provider-bar__skeleton-line mobile-provider-bar__skeleton-line--short" />
  </div>
  <button v-else class="mobile-provider-bar sn-focus" type="button" :disabled="isEmpty" :aria-label="barAriaLabel" :title="props.content?.tooltip" @click="handleOpenSheet">
    <template v-if="!isEmpty">
      <span class="mobile-provider-bar__avatar" aria-hidden="true">
        <span class="mobile-provider-bar__avatar-image">
          <SmartImage :sources="avatarSources" :fallback-text="displayName" :ready="isAvatarReady" />
        </span>
        <span class="mobile-provider-bar__dot" :class="[dotToneClass, { 'mobile-provider-bar__dot--pending': isDotPending }]" />
      </span>
      <span class="mobile-provider-bar__identity">
        <span class="mobile-provider-bar__name">{{ displayName }}</span>
        <span class="mobile-provider-bar__metric">
          <img v-if="showCoin" class="mobile-provider-bar__coin" :src="pointsCoinUrl" width="12" height="12" alt="" aria-hidden="true" />
          <span class="mobile-provider-bar__metric-text">{{ metricText }}</span>
        </span>
      </span>
      <span v-if="friendPill" class="mobile-provider-bar__friend-pill" :class="`mobile-provider-bar__friend-pill--${friendPill.tone}`" :title="friendPill.title">{{ friendPill.label }}</span>
      <span class="mobile-provider-bar__switch">
        <span>切换</span>
        <span v-if="props.providerCount > 1" class="mobile-provider-bar__count">{{ props.providerCount }}</span>
        <svg class="mobile-provider-bar__chevron" width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="m2 3.5 3 3 3-3" />
        </svg>
      </span>
    </template>
    <span v-else class="mobile-provider-bar__empty">暂无可用服务账号</span>
  </button>
</template>

<style scoped src="./MobileProviderBar.css"></style>
