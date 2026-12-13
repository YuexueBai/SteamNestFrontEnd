import { computed, useId, useTemplateRef } from 'vue'

import type {
  GameGiftQuote,
  GamePrice,
  GamePurchaseOption,
  GameSummary,
  ListStatus,
} from '@/types/games'
import { formatCents } from '@/utils/awards'
import {
  formatGameDiscountRate,
  gamePayablePriceText,
  gamePriceText,
  purchaseOptionKindLabel,
  resolveOptionBlockMessage,
  safeImageUrl,
} from '@/utils/games'

export interface GamePurchaseDialogProps {
  open: boolean
  game: GameSummary | null
  option?: GamePurchaseOption | null
  quote?: GameGiftQuote | null
  quoteStatus?: ListStatus
  quoteError?: string
  recipientSteamId: string
  /** 页面选中的赠送服务账号昵称；为空时不展示该行 */
  serviceName?: string
  submitting: boolean
  error: string
}

export interface GamePurchaseDialogEmits {
  (event: 'close'): void
  (event: 'submit', quote: GameGiftQuote | null): void
  (event: 'retry-quote'): void
}

/**
 * 纯展示型购买确认弹层：实时试算与状态管理全部收敛在 `useGameOptionPicker`，
 * 弹层不自行发起 `/steam/games/quote`，避免与工作台双发报价。
 */
export function useGamePurchaseDialogLogic(
  props: Readonly<GamePurchaseDialogProps>,
  emit: GamePurchaseDialogEmits,
) {
  const uniquePrefix = useId()
  const titleElementId = `${uniquePrefix}-game-purchase-title`

  const closeButtonElement = useTemplateRef<HTMLButtonElement>('closeButtonElement')

  const activeQuote = computed<GameGiftQuote | null>(() => props.quote ?? null)
  const detailStatus = computed<ListStatus>(() => props.quoteStatus ?? 'idle')
  const detailErrorMessage = computed(
    () => props.quoteError || '核验最终价格与资格失败，请稍后重试。',
  )

  const effectivePrice = computed<GamePrice | null>(() => {
    if (activeQuote.value?.giftable && activeQuote.value.price) {
      return activeQuote.value.price
    }
    return props.option?.price ?? null
  })

  const gameTitle = computed(
    () => props.option?.name?.trim() || props.game?.name?.trim() || '',
  )
  const optionKindBadge = computed(() =>
    props.option ? purchaseOptionKindLabel(props.option.option_kind) : '',
  )
  const coverCandidates = computed<string[]>(() => {
    const candidates: string[] = []
    const pushUnique = (raw: string | null | undefined) => {
      const url = safeImageUrl(raw)
      if (url && !candidates.includes(url)) candidates.push(url)
    }
    // 主游戏版本优先复用列表/详情已加载的封面图，避免弹层重复请求不同尺寸封面。
    if (props.option?.option_kind === 'game_edition') {
      pushUnique(props.game?.image_url)
      pushUnique(props.option?.image_url)
    } else {
      pushUnique(props.option?.image_url)
      pushUnique(props.game?.image_url)
    }
    return candidates
  })
  const currentPriceText = computed(() => gamePayablePriceText(effectivePrice.value))
  const steamPriceText = computed(() => gamePriceText(effectivePrice.value))
  const discountRateLabel = computed(() =>
    formatGameDiscountRate(effectivePrice.value?.discount_rate_bps),
  )
  const hasSiteDiscount = computed(() => {
    const price = effectivePrice.value
    return Boolean(
      price &&
        price.payable_cents != null &&
        price.final_cents != null &&
        price.payable_cents < price.final_cents,
    )
  })
  const bundleDeductionText = computed(() => {
    const q = activeQuote.value
    if (!q || !q.giftable || props.option?.item_type !== 'bundle') return ''
    const pkgCount = q.included_packages.length
    const currency = q.price?.currency ?? props.option?.price?.currency ?? 'CNY'
    if (q.deducted_cents && q.deducted_cents > 0 && q.list_price_cents) {
      const listText = formatCents(q.list_price_cents, currency)
      const deductedText = formatCents(q.deducted_cents, currency)
      const suffix = pkgCount > 0 ? ` · 本次补齐 ${pkgCount} 项` : ''
      return `原满价 ${listText}，已扣减 ${deductedText}${suffix}`
    }
    if (pkgCount > 0) {
      return `本次补齐 ${pkgCount} 个子包`
    }
    return ''
  })

  const quoteBlockedMessage = computed(() =>
    resolveOptionBlockMessage(props.option ?? null, activeQuote.value),
  )

  const isLoadingDetail = computed(
    () => detailStatus.value === 'idle' || detailStatus.value === 'loading',
  )
  const hasDetailError = computed(() => detailStatus.value === 'error')
  const isDetailReady = computed(() => detailStatus.value === 'ready')

  const canConfirmPurchase = computed(() => {
    if (!isDetailReady.value || props.submitting || !props.option) return false
    const q = activeQuote.value
    return Boolean(
      q &&
        q.giftable &&
        q.purchasable !== false &&
        q.price !== null &&
        q.price.final_cents !== null,
    )
  })

  function handleDialogOpened(): void {
    closeButtonElement.value?.focus()
  }

  function handleRequestClose(): void {
    if (props.submitting) return
    emit('close')
  }

  function handleConfirmPurchase(): void {
    if (!canConfirmPurchase.value) return
    emit('submit', activeQuote.value)
  }

  function handleRetryLoad(): void {
    emit('retry-quote')
  }

  return {
    titleElementId,
    detailErrorMessage,
    gameTitle,
    optionKindBadge,
    coverCandidates,
    currentPriceText,
    steamPriceText,
    discountRateLabel,
    hasSiteDiscount,
    bundleDeductionText,
    quoteBlockedMessage,
    isLoadingDetail,
    hasDetailError,
    canConfirmPurchase,
    handleDialogOpened,
    handleRetryLoad,
    handleRequestClose,
    handleConfirmPurchase,
  }
}
