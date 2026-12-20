<script setup lang="ts">
import type { MobileCheckoutDockEmit, MobileCheckoutDockProps } from './MobileCheckoutDock'
import { useMobileCheckoutDockLogic } from './MobileCheckoutDock'

const props = withDefaults(defineProps<MobileCheckoutDockProps>(), { loading: false })
const emit = defineEmits<MobileCheckoutDockEmit>()
const {
  isSkeleton, isTitleHeadline, headline, showDiscount, secondaryText, showRetry, handleBuy,
  handleLogin, handleBind, handleRetry,
} = useMobileCheckoutDockLogic(props, emit)
</script>

<template>
  <aside class="mobile-checkout-dock" aria-label="结算">
    <div class="mobile-checkout-dock__info">
      <div class="mobile-checkout-dock__main">
        <span class="mobile-checkout-dock__headline" :class="{ 'mobile-checkout-dock__headline--title': isTitleHeadline }" :aria-label="isTitleHeadline ? undefined : props.priceAriaLabel">{{ headline }}</span>
        <span v-if="showDiscount" class="mobile-checkout-dock__discount">{{ props.discountLabel }}</span>
      </div>
      <span v-if="secondaryText" class="mobile-checkout-dock__hint" :title="secondaryText">{{ secondaryText }}</span>
    </div>
    <div class="mobile-checkout-dock__actions">
      <button v-if="isSkeleton" class="mobile-checkout-dock__button mobile-checkout-dock__button--skeleton" type="button" disabled aria-busy="true" aria-label="加载中">
        <span class="mobile-checkout-dock__skeleton" aria-hidden="true" />
      </button>
      <button v-else-if="props.mode === 'anonymous'" class="mobile-checkout-dock__button sn-btn sn-btn--paper sn-focus sn-focus--3" type="button" @click="handleLogin">登录</button>
      <template v-else-if="props.mode === 'unbound'">
        <button v-if="showRetry" class="mobile-checkout-dock__button mobile-checkout-dock__button--quiet sn-btn sn-btn--secondary sn-focus sn-focus--3" type="button" @click="handleRetry">重试</button>
        <button class="mobile-checkout-dock__button sn-btn sn-btn--paper sn-focus sn-focus--3" type="button" @click="handleBind">绑定 Steam</button>
      </template>
      <button v-else-if="props.mode === 'error'" class="mobile-checkout-dock__button mobile-checkout-dock__button--quiet sn-btn sn-btn--secondary sn-focus sn-focus--3" type="button" @click="handleRetry">重试</button>
      <button v-else class="mobile-checkout-dock__button mobile-checkout-dock__button--buy sn-btn sn-focus sn-focus--3" type="button" :aria-disabled="props.buyDisabled || undefined"
        :aria-busy="props.buyBusy || undefined" :title="props.buyTooltip" @click="handleBuy">{{ props.buyLabel }}</button>
    </div>
  </aside>
</template>

<style scoped src="./MobileCheckoutDock.css"></style>
