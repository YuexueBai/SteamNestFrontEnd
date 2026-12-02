import { computed, ref, watch } from 'vue'

import type { GameSummary } from '@/types/games'
import {
  gameDiscountText,
  gameInitial,
  gameNameOf,
  gameOriginalPriceText,
  gamePriceText,
  safeImageUrl,
} from '@/utils/games'

export interface GameCardProps {
  game: GameSummary
  selected?: boolean
}

export interface GameCardEmits {
  (event: 'select', game: GameSummary): void
}

export function useGameCardLogic(
  props: Readonly<GameCardProps>,
  emit: GameCardEmits,
) {
  const coverLoadFailed = ref(false)

  watch(
    () => props.game.image_url,
    () => {
      coverLoadFailed.value = false
    },
  )

  const gameName = computed(() => gameNameOf(props.game))
  const coverImageUrl = computed(() => safeImageUrl(props.game.image_url))
  const shouldShowCover = computed(() => Boolean(coverImageUrl.value) && !coverLoadFailed.value)
  const fallbackInitial = computed(() => gameInitial(gameName.value))
  const currentPriceText = computed(() => gamePriceText(props.game.price))
  const originalPriceText = computed(() => gameOriginalPriceText(props.game.price))
  const discountBadgeText = computed(() => gameDiscountText(props.game.price))

  // 可购状态由后端按服务账号余额判定；null 表示未知，保持可点。
  const isBlocked = computed(() => props.game.purchasable === false)
  const blockReasonText = computed(() => {
    if (!isBlocked.value) return ''
    if (props.game.purchase_block_reason === 'insufficient_balance') return '余额不足'
    return '暂不可购买'
  })

  const cardAriaLabel = computed(() => {
    const baseLabel = `${gameName.value}，${currentPriceText.value}`
    return blockReasonText.value ? `${baseLabel}，${blockReasonText.value}` : baseLabel
  })

  function handleCoverError(): void {
    coverLoadFailed.value = true
  }

  function handleSelect(): void {
    if (isBlocked.value) return
    emit('select', props.game)
  }

  return {
    gameName,
    coverImageUrl,
    shouldShowCover,
    fallbackInitial,
    currentPriceText,
    originalPriceText,
    discountBadgeText,
    isBlocked,
    blockReasonText,
    cardAriaLabel,
    handleCoverError,
    handleSelect,
  }
}
