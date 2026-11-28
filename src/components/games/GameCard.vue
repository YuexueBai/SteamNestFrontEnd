<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { GameSummary } from '@/types/games'
import {
  gameDiscountText,
  gameInitial,
  gameNameOf,
  gameOriginalPriceText,
  gamePriceText,
  gameStockText,
  safeImageUrl,
} from '@/utils/games'

const props = withDefaults(
  defineProps<{
    game: GameSummary
    /** 当前卡片的购买请求进行中 */
    busy?: boolean
    /** 绑定/资格层明确不可购买 */
    purchaseBlocked?: boolean
    purchaseBlockedReason?: string
  }>(),
  {
    busy: false,
    purchaseBlocked: false,
    purchaseBlockedReason: '',
  },
)

const emit = defineEmits<{
  buy: [game: GameSummary]
}>()

const imageFailed = ref(false)

watch(
  () => props.game.image_url,
  () => {
    imageFailed.value = false
  },
)

const name = computed(() => gameNameOf(props.game))
const coverSrc = computed(() => safeImageUrl(props.game.image_url))
const showCover = computed(() => Boolean(coverSrc.value) && !imageFailed.value)
const initial = computed(() => gameInitial(name.value))

const available = computed(() => Number(props.game.available_gifts ?? 0) || 0)
const hasStock = computed(() => available.value > 0)
const priceText = computed(() => gamePriceText(props.game.price))
const originalPrice = computed(() => gameOriginalPriceText(props.game.price))
const discount = computed(() => gameDiscountText(props.game.price))
const stockText = computed(() => gameStockText(available.value))

const disabled = computed(() => !hasStock.value || props.purchaseBlocked || props.busy)
const disabledReason = computed(() => {
  if (!hasStock.value) return '暂时无库存'
  if (props.busy) return '正在处理当前游戏'
  return props.purchaseBlockedReason
})
const buttonLabel = computed(() => (props.busy ? '处理中…' : '购买并赠送'))
const buttonAriaLabel = computed(() => {
  const base = `${name.value}：${buttonLabel.value}`
  return disabledReason.value ? `${base}（${disabledReason.value}）` : base
})

function onBuy(): void {
  if (disabled.value) return
  emit('buy', props.game)
}
</script>

<template>
  <article class="sn-game-card">
    <div class="sn-game-cover" aria-hidden="true">
      <img
        v-if="showCover"
        :src="coverSrc"
        alt=""
        loading="lazy"
        decoding="async"
        referrerpolicy="no-referrer"
        @error="imageFailed = true"
      />
      <span v-else class="sn-game-initial">{{ initial }}</span>
    </div>

    <div class="sn-game-body">
      <h3 class="sn-game-name" :title="name">{{ name }}</h3>

      <div class="sn-game-price">
        <s v-if="originalPrice" class="sn-game-price-old">{{ originalPrice }}</s>
        <span class="sn-game-price-now">{{ priceText }}</span>
        <span v-if="discount" class="sn-game-off">{{ discount }}</span>
      </div>

      <div class="sn-game-stock" :class="{ 'is-none': !hasStock }">{{ stockText }}</div>

      <button
        class="sn-game-buy"
        type="button"
        :disabled="disabled"
        :title="disabledReason || undefined"
        :aria-label="buttonAriaLabel"
        :aria-busy="props.busy"
        @click="onBuy"
      >
        {{ buttonLabel }}
      </button>
    </div>
  </article>
</template>

<style scoped>
.sn-game-card {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 12px;
  background: var(--sn-step-1, #0f0f10);
  color: var(--sn-text, #ededed);
  font-family: var(--sn-font, "Inter", "Segoe UI", "PingFang SC", system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
}

.sn-game-card,
.sn-game-card * {
  box-sizing: border-box;
}

.sn-game-cover {
  display: grid;
  place-items: center;
  aspect-ratio: 16 / 9;
  background: var(--sn-step-3, #2a2a2d);
  overflow: hidden;
}

.sn-game-cover img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.sn-game-initial {
  color: var(--sn-text-3, #85858b);
  font-size: 30px;
  font-weight: var(--sn-w-strong, 520);
  line-height: 1;
}

.sn-game-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  padding: 10px 12px 12px;
}

.sn-game-name {
  display: -webkit-box;
  min-height: 38px;
  margin: 0;
  overflow: hidden;
  color: var(--sn-text, #ededed);
  font-size: 13.5px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1.4;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.sn-game-price {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  margin-top: 6px;
  font-size: 13px;
  line-height: 1.4;
}

.sn-game-price-old {
  color: var(--sn-text-3, #85858b);
  font-size: 11.5px;
}

.sn-game-price-now {
  color: var(--sn-text, #ededed);
  font-weight: var(--sn-w-medium, 460);
}

.sn-game-off {
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--sn-success-soft, rgba(76, 195, 138, 0.12));
  color: var(--sn-success, #4cc38a);
  font-size: 11px;
  line-height: 1.4;
}

.sn-game-stock {
  min-height: 18px;
  margin-top: 4px;
  color: var(--sn-text-3, #85858b);
  font-size: 12px;
  line-height: 1.5;
}

.sn-game-stock.is-none {
  color: var(--sn-text-2, #a1a1a6);
}

.sn-game-buy {
  width: 100%;
  height: 32px;
  margin-top: 10px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: var(--sn-paper, #ededed);
  color: var(--sn-paper-ink, #101011);
  font: inherit;
  font-size: 12.5px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1;
  cursor: pointer;
  transition:
    background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    transform 140ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-game-buy:hover:not(:disabled) {
  background: var(--sn-paper-hover, #f7f7f7);
}

.sn-game-buy:active:not(:disabled) {
  transform: translateY(1px);
}

.sn-game-buy:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

.sn-game-buy:disabled {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text-3, #85858b);
  cursor: not-allowed;
}

@media (prefers-reduced-motion: reduce) {
  .sn-game-buy {
    transition: none;
  }
}
</style>
