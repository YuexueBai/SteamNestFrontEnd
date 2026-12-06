<script setup lang="ts">
import { BaseDialog } from '@/framework'

import { useAlipayQrDialogLogic } from './AlipayQrDialog'

const {
  store,
  titleId,
  qrImageUrl,
  errorMessage,
  remainingText,
  isExpired,
  handleClose,
} = useAlipayQrDialogLogic()
</script>

<template>
  <BaseDialog
    :open="store.isOpen"
    :aria-labelledby="titleId"
    @close="handleClose"
  >
    <article class="alipay-qr-dialog">
      <header class="alipay-qr-dialog__header">
        <div class="alipay-qr-dialog__title-row">
          <h2 :id="titleId" class="alipay-qr-dialog__title">支付宝扫码支付</h2>
          <span v-if="store.checkout?.sandbox" class="alipay-qr-dialog__badge">沙箱</span>
        </div>
        <p v-if="store.checkout?.subject" class="alipay-qr-dialog__subject">
          {{ store.checkout.subject }}
        </p>
      </header>

      <div v-if="store.paid" class="alipay-qr-dialog__paid">
        <div class="alipay-qr-dialog__paid-icon" aria-hidden="true">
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
        <p class="alipay-qr-dialog__paid-title">支付成功</p>
        <p class="alipay-qr-dialog__paid-hint">{{ store.statusHint }}</p>
      </div>

      <template v-else>
        <div v-if="store.checkout" class="alipay-qr-dialog__amount-row">
          <span class="alipay-qr-dialog__currency">¥</span>
          <span class="alipay-qr-dialog__amount">{{ store.checkout.total_amount }}</span>
        </div>

        <div class="alipay-qr-dialog__stage">
          <div v-if="store.loading" class="alipay-qr-dialog__placeholder">
            <span class="alipay-qr-dialog__spinner" aria-hidden="true" />
            <span>正在生成付款码…</span>
          </div>

          <div
            v-else-if="qrImageUrl"
            class="alipay-qr-dialog__qr-frame"
            :class="{ 'alipay-qr-dialog__qr-frame--expired': isExpired }"
          >
            <img
              class="alipay-qr-dialog__qr-image"
              :src="qrImageUrl"
              alt="支付宝付款二维码"
              width="220"
              height="220"
            />
          </div>

          <div v-else class="alipay-qr-dialog__placeholder">
            <span>暂未获取到付款码</span>
          </div>
        </div>

        <p v-if="remainingText" class="alipay-qr-dialog__countdown">
          {{ remainingText }}
        </p>

        <p v-if="store.checkout?.sandbox" class="alipay-qr-dialog__sandbox-tip">
          沙箱测试请使用支付宝开放平台提供的「支付宝沙箱版」App 扫码付款（正式版支付宝无法识别沙箱码）。
        </p>

        <p v-if="errorMessage" class="alipay-qr-dialog__error" role="alert">
          {{ errorMessage }}
        </p>
      </template>
    </article>
  </BaseDialog>
</template>

<style scoped src="./AlipayQrDialog.css"></style>
