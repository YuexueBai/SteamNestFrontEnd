import { computed } from 'vue'

import type { GameSummary } from '@/types/games'
import {
  gameDiscountText,
  gameNameOf,
  gameOriginalPriceText,
  gamePriceText,
  safeImageUrl,
} from '@/utils/games'

export interface GameCardProps {
  game: GameSummary
  loading?: boolean
}

export interface GameCardEmits {
  (event: 'select', game: GameSummary): void
}

export function useGameCardLogic(
  props: Readonly<GameCardProps>,
  emit: GameCardEmits,
) {
  const gameName = computed(() => gameNameOf(props.game))
  const coverSources = computed(() => {
    const url = safeImageUrl(props.game.image_url)
    return url ? [url] : []
  })
  const currentPriceText = computed(() => gamePriceText(props.game.price))
  const originalPriceText = computed(() => gameOriginalPriceText(props.game.price))
  const discountBadgeText = computed(() => gameDiscountText(props.game.price))

  // 解除整卡余额禁用：即使默认版余额不足，依然允许点击查看更便宜的 DLC 或其它版本。
  const isDefaultBalanceInsufficient = computed(() => props.game.purchasable === false)
  const blockReasonText = computed(() => {
    if (!isDefaultBalanceInsufficient.value) return ''
    if (props.game.purchase_block_reason === 'insufficient_balance') {
      return '默认版余额不足 · 点此查看 DLC'
    }
    return '点击查看可购项'
  })

  const cardAriaLabel = computed(() => {
    const parts = [gameName.value, currentPriceText.value]
    if (props.loading) {
      parts.push('正在加载版本与 DLC')
    } else if (blockReasonText.value) {
      parts.push(blockReasonText.value)
    }
    return parts.join('，')
  })

  function handleSelect(): void {
    emit('select', props.game)
  }

  return {
    gameName,
    coverSources,
    currentPriceText,
    originalPriceText,
    discountBadgeText,
    isDefaultBalanceInsufficient,
    blockReasonText,
    cardAriaLabel,
    handleSelect,
  }
}
