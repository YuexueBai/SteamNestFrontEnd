<script setup lang="ts">
import { computed, useId } from 'vue'

import type { AwardPricingView, AwardProviderView } from '@/types/awards'
import { formatCents, formatPoints, listPriceCents, type CheckoutCta } from '@/utils/awards'

import AwardProviderRow from './AwardProviderRow.vue'

const props = defineProps<{
  pricing: AwardPricingView
  providers: AwardProviderView[]
  providerId: string | null
  selectedCount: number
  availableCount: number
  selectedPoints: number
  pointDiff: number
  cta: CheckoutCta
}>()

const emit = defineEmits<{
  'select-provider': [steamId: string]
  continue: []
}>()

const titleId = `${useId()}-settle-title`

const listCents = computed(() => listPriceCents(props.selectedPoints, props.pricing))
const payableText = computed(() => {
  if (props.selectedPoints <= 0) return '—'
  if (props.pricing.free_mode) {
    return `测试期免费 · 原价 ${formatCents(listCents.value, props.pricing.currency)}`
  }
  return formatCents(listCents.value, props.pricing.currency)
})

const shortageText = computed(() =>
  props.pointDiff > 0 ? `还差 ${formatPoints(props.pointDiff)} 点` : '',
)
</script>

<template>
  <aside class="sn-awards-settle" :aria-labelledby="titleId">
    <h2 :id="titleId" class="sn-awards-panel-title">结算</h2>

    <dl class="sn-settle-rows">
      <div class="sn-settle-row">
        <dt>已选</dt>
        <dd>{{ props.selectedCount }} / {{ props.availableCount }} 项</dd>
      </div>
      <div class="sn-settle-row">
        <dt>点数</dt>
        <dd>{{ formatPoints(props.selectedPoints) }}</dd>
      </div>
      <div class="sn-settle-row is-total">
        <dt>应付</dt>
        <dd>{{ payableText }}</dd>
      </div>
    </dl>

    <div class="sn-settle-divider" aria-hidden="true" />

    <h3 class="sn-settle-label">服务账号</h3>
    <div class="sn-provider-list" role="radiogroup" aria-label="服务账号">
      <AwardProviderRow
        v-for="provider in props.providers"
        :key="provider.steam_id"
        :provider="provider"
        :selected="provider.steam_id === props.providerId"
        @select="emit('select-provider', $event)"
      />
    </div>

    <p v-if="shortageText" class="sn-settle-hint" role="status">{{ shortageText }}</p>

    <div class="sn-settle-divider" aria-hidden="true" />

    <button
      class="sn-settle-submit"
      :class="[`is-${props.cta.tone}`]"
      type="button"
      :disabled="props.cta.disabled"
      @click="emit('continue')"
    >
      {{ props.cta.label }}
    </button>
  </aside>
</template>

<style scoped>
.sn-awards-settle {
  box-sizing: border-box;
  padding: 24px;
  border-radius: var(--sn-r-card, 14px);
  background: linear-gradient(
    180deg,
    var(--sn-surface-top, #1c1c1e) 0%,
    var(--sn-surface, #19191b) 100%
  );
}

.sn-awards-panel-title {
  margin: 0 0 16px;
  font-size: 16px;
  font-weight: var(--sn-w-medium, 460);
  color: var(--sn-text, #ededed);
}

.sn-settle-rows {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
}

.sn-settle-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  font-size: 13.5px;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-text-2, #a1a1a6);
}

.sn-settle-row dt,
.sn-settle-row dd {
  margin: 0;
}

.sn-settle-row dd {
  color: var(--sn-text, #ededed);
  font-weight: var(--sn-w-medium, 460);
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.sn-settle-row.is-total {
  align-items: end;
  margin-top: 4px;
}

.sn-settle-row.is-total dd {
  font-size: 20px;
  line-height: 1.2;
}

.sn-settle-divider {
  height: 1px;
  margin: 18px 0;
  background: rgba(237, 237, 237, 0.07);
}

.sn-settle-label {
  margin: 0 0 10px;
  font-size: 12px;
  font-weight: var(--sn-w-medium, 460);
  color: var(--sn-text-3, #85858b);
}

.sn-provider-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.sn-settle-hint {
  margin: 12px 0 0;
  font-size: 12px;
  line-height: 1.55;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-danger-text, #f0a3a6);
}

.sn-settle-submit {
  width: 100%;
  height: 44px;
  border: 0;
  border-radius: 9px;
  background: var(--sn-paper, #ededed);
  color: var(--sn-paper-ink, #101011);
  font: inherit;
  font-size: 13.5px;
  font-weight: var(--sn-w-medium, 460);
  cursor: pointer;
  transition:
    background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    transform 140ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-settle-submit:hover:not(:disabled) {
  background: var(--sn-paper-hover, #f7f7f7);
}

/* 身份门槛：按钮仍可点击，只是视觉上不是主行动 */
.sn-settle-submit.is-identity {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
}

.sn-settle-submit.is-identity:hover {
  background: var(--sn-step-4, #333336);
}

.sn-settle-submit:active:not(:disabled) {
  transform: translateY(1px);
}

.sn-settle-submit:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 3px;
}

.sn-settle-submit:disabled {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text-3, #85858b);
  cursor: not-allowed;
}
</style>
