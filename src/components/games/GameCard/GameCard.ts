import { computed } from 'vue'

import type { GameSummary } from '@/types/games'
import { gameDiscountText, gameNameOf, gameOriginalPriceText, gamePriceText, safeImageUrl } from '@/utils/games'

export interface GameCardProps {
  game: GameSummary
  loading?: boolean
}
export type GameCardEmits = (event: 'select', game: GameSummary) => void
export function useGameCardLogic(props: Readonly<GameCardProps>, emit: GameCardEmits) {
  const gameName = computed(() => gameNameOf(props.game))
  const coverSources = computed(() => {
    const url = safeImageUrl(props.game.image_url)
    return url ? [url] : []
  })
  const currentPriceText = computed(() => gamePriceText(props.game.price))
  // 解除整卡余额禁用：即使默认版余额不足，依然允许点击查看更便宜的 DLC 或其它版本。
  const blockReasonText = computed(() => {
    if (props.game.purchasable !== false) return ''
    return props.game.purchase_block_reason === 'insufficient_balance'
      ? '默认版余额不足 · 点此查看 DLC'
      : '点击查看可购项'
  })
  const cardAriaLabel = computed(() => {
    const parts = [gameName.value, currentPriceText.value]
    if (props.loading) parts.push('正在加载版本与 DLC')
    else if (blockReasonText.value) parts.push(blockReasonText.value)
    return parts.join('，')
  })
  return {
    gameName, coverSources, currentPriceText,
    originalPriceText: computed(() => gameOriginalPriceText(props.game.price)),
    discountBadgeText: computed(() => gameDiscountText(props.game.price)),
    isDefaultBalanceInsufficient: computed(() => props.game.purchasable === false),
    blockReasonText, cardAriaLabel,
    handleSelect: () => emit('select', props.game),
  }
}