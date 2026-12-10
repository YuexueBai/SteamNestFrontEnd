<script setup lang="ts">
import { BaseDialog } from '@/framework'

import { useAlipayCheckoutDialogLogic } from './AlipayCheckoutDialog'

const {
  store,
  titleId,
  embedPayUrl,
  fullCashierUrl,
  iframeReady,
  hasFullCashierFallback,
  remainingText,
  isExpired,
  handleIframeLoad,
  handleCashierLinkClick,
  handleOpenFullCashier,
  handleRefreshStatus,
  handleClose,
} = useAlipayCheckoutDialogLogic()
</script>

<template>
  <BaseDialog
    :open="store.isOpen"
    :aria-labelledby="titleId"
    @close="handleClose"
  >
    <article class="alipay-checkout-dialog">
      <header class="alipay-checkout-dialog__header">
        <div class="alipay-checkout-dialog__title-row">
          <h2 :id="titleId" class="alipay-checkout-dialog__title">支付宝付款</h2>
          <span v-if="store.checkout?.sandbox" class="alipay-checkout-dialog__badge">沙箱</span>
        </div>
        <p v-if="store.checkout?.subject" class="alipay-checkout-dialog__subject">
          {{ store.checkout.subject }}
        </p>
      </header>

      <div v-if="store.paid" class="alipay-checkout-dialog__paid">
        <div class="alipay-checkout-dialog__paid-icon" aria-hidden="true">
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <p class="alipay-checkout-dialog__paid-title">支付成功</p>
        <p class="alipay-checkout-dialog__paid-hint">{{ store.statusHint }}</p>
      </div>

      <template v-else>
        <div v-if="store.checkout" class="alipay-checkout-dialog__amount-row">
          <span class="alipay-checkout-dialog__currency">¥</span>
          <span class="alipay-checkout-dialog__amount">{{ store.checkout.total_amount }}</span>
        </div>

        <div v-if="store.loading" class="alipay-checkout-dialog__stage">
          <div class="alipay-checkout-dialog__placeholder">
            <span class="alipay-checkout-dialog__spinner" aria-hidden="true" />
            <span>正在连接支付宝…</span>
          </div>
        </div>

        <div v-else-if="embedPayUrl && !store.cashierOpenedInNewTab" class="alipay-checkout-dialog__stage">
          <div
            class="alipay-checkout-dialog__qr-frame"
            :class="{ 'alipay-checkout-dialog__qr-frame--expired': isExpired || store.terminal }"
          >
            <div v-if="!iframeReady" class="alipay-checkout-dialog__iframe-loading">
              <span class="alipay-checkout-dialog__spinner alipay-checkout-dialog__spinner--dark" aria-hidden="true" />
            </div>
            <iframe
              class="alipay-checkout-dialog__iframe"
              :class="{ 'is-ready': iframeReady }"
              :src="embedPayUrl"
              title="支付宝官方扫码支付"
              sandbox="allow-scripts allow-forms allow-same-origin"
              referrerpolicy="no-referrer"
              @load="handleIframeLoad"
            />
          </div>
        </div>

        <div v-else-if="store.checkout && !store.terminal && !isExpired" class="alipay-checkout-dialog__waiting">
          <span class="alipay-checkout-dialog__spinner" aria-hidden="true" />
          <p class="alipay-checkout-dialog__waiting-title">
            {{ store.popupBlocked ? '请点击下方按钮打开支付宝收银台' : '已在新标签页打开支付宝收银台' }}
          </p>
          <p class="alipay-checkout-dialog__waiting-hint">
            完成付款后，本页会自动同步订单状态，无需重复提交。
          </p>
        </div>

        <p v-if="remainingText" class="alipay-checkout-dialog__countdown">
          {{ remainingText }}
        </p>

        <p
          v-if="store.statusHint && !store.error && store.cashierOpenedInNewTab && !store.terminal"
          class="alipay-checkout-dialog__status"
        >
          {{ store.statusHint }}
        </p>

        <div v-if="hasFullCashierFallback && !isExpired && !store.terminal" class="alipay-checkout-dialog__actions">
          <a
            v-if="store.popupBlocked && fullCashierUrl"
            class="alipay-checkout-dialog__primary"
            :href="fullCashierUrl"
            target="_blank"
            rel="noopener noreferrer"
            @click="handleCashierLinkClick"
          >
            在新标签页打开支付宝收银台
          </a>

          <button
            v-if="store.cashierOpenedInNewTab"
            class="alipay-checkout-dialog__primary"
            type="button"
            :disabled="store.checkingStatus"
            @click="handleRefreshStatus"
          >
            {{ store.checkingStatus ? '正在核对…' : '已完成付款，刷新状态' }}
          </button>

          <a
            v-if="fullCashierUrl && !store.popupBlocked"
            class="alipay-checkout-dialog__fallback"
            :href="fullCashierUrl"
            target="_blank"
            rel="noopener noreferrer"
            @click="handleCashierLinkClick"
          >
            {{
              store.cashierOpenedInNewTab
                ? '重新在新标签页打开支付宝收银台'
                : '无法扫码？在新标签页打开支付宝收银台'
            }}
          </a>
          <button
            v-else-if="!fullCashierUrl"
            class="alipay-checkout-dialog__fallback"
            type="button"
            @click="handleOpenFullCashier"
          >
            {{
              store.cashierOpenedInNewTab
                ? '重新在新标签页打开支付宝收银台'
                : '无法扫码？在新标签页打开支付宝收银台'
            }}
          </button>
        </div>

        <p v-if="store.checkout?.sandbox" class="alipay-checkout-dialog__sandbox-tip">
          沙箱测试请使用支付宝开放平台提供的「支付宝沙箱版」App 扫码，或点击上方链接在新标签页登录沙箱账号付款。
        </p>

        <p v-if="store.error" class="alipay-checkout-dialog__error" role="alert">
          {{ store.error }}
        </p>
      </template>
    </article>
  </BaseDialog>
</template>

<style scoped src="./AlipayCheckoutDialog.css"></style>
