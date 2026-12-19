import { computed, nextTick, useId, useTemplateRef, watch } from 'vue'

import type { GameGiftQuote, GamePurchaseOption, GameSummary, ListStatus } from '@/types/games'
import type { GameOrder } from '@/types/orders'
import { formatCents } from '@/utils/awards'
import { GAME_ORDER_STATUS_LABELS, formatGameDiscountRate, gamePayablePriceText, gamePriceText, purchaseOptionKindLabel, resolveOptionBlockMessage, safeImageUrl } from '@/utils/games'

export interface GamePurchaseDialogProps {
  open: boolean; game: GameSummary | null; option?: GamePurchaseOption | null; quote?: GameGiftQuote | null
  quoteStatus?: ListStatus; quoteError?: string; quoteRequired?: boolean; recipientSteamId: string; serviceName?: string
  submitting: boolean; error: string; order?: GameOrder | null
}
export interface GamePurchaseDialogEmits {
  (event: 'close'): void; (event: 'submit', quote: GameGiftQuote | null): void; (event: 'retry-quote'): void
}
const RESULT_TITLES: Record<string, string> = { pending_payment: '订购已提交', paid: '正在赠送', gifted: '已赠送' }
const RESULT_TEXTS: Record<string, string> = {
  pending_payment: '游戏订购已提交，请通过线下交易付款；管理员确认后将按顺序审批发货。',
  paid: '订单已审批通过，正在后台为您赠送游戏，您也可以关闭弹窗继续浏览。',
  gifted: '游戏已通过 Steam 礼物发送，请留意 Steam 客户端的收礼通知。',
}
const RESULT_DETAILS: Record<string, string> = {
  pending_payment: '待审批订单永不过期，你也可以前往账号中心查看进度或随时取消订单。',
  paid: '可在账号中心查看最新赠送进度。',
}

/** 纯展示型购买确认弹层：实时试算与状态管理全部收敛在 `useGameOptionPicker`。 */
export function useGamePurchaseDialogLogic(props: Readonly<GamePurchaseDialogProps>, emit: GamePurchaseDialogEmits) {
  const titleElementId = `${useId()}-game-purchase-title`
  const offlineNoticeText = '线下交易模式：订购不提前锁定余额，游戏与荣誉各自最多同时保留 3 笔待审批订单，永不自动过期，确认收款后由管理员按顺序发货。'
  const closeButtonElement = useTemplateRef<HTMLButtonElement>('closeButtonElement')
  const resultCloseButtonElement = useTemplateRef<HTMLButtonElement>('resultCloseButtonElement')
  const isResultStep = computed(() => Boolean(props.order))
  const resultTitle = computed(() => RESULT_TITLES[props.order?.status ?? ''] ?? '订购已更新')
  const resultStatusLabel = computed(() => (props.order ? GAME_ORDER_STATUS_LABELS[props.order.status] : ''))
  const resultText = computed(() => RESULT_TEXTS[props.order?.status ?? ''] ?? '订单已创建，请在账号中心查看最新状态。')
  const resultDetail = computed(() => RESULT_DETAILS[props.order?.status ?? ''] ?? '')
  const orderDisplayTitle = computed(() => props.order?.option_name?.trim() || props.order?.game_name?.trim() || gameTitle.value)
  const orderPriceText = computed(() => {
    const order = props.order
    if (!order) return ''
    return order.price_formatted?.trim() || formatCents(order.price_cents, order.currency)
  })
  const orderRecipientSteamId = computed(() => props.order?.recipient_steam_id || props.recipientSteamId)
  const activeQuote = computed<GameGiftQuote | null>(() => props.quote ?? null)
  const detailStatus = computed<ListStatus>(() => props.quoteStatus ?? 'idle')
  const detailErrorMessage = computed(() => props.quoteError || '核验最终价格与资格失败，请稍后重试。')
  const effectivePrice = computed(() => activeQuote.value?.giftable && activeQuote.value.price ? activeQuote.value.price : (props.option?.price ?? null))
  const gameTitle = computed(() => props.option?.name?.trim() || props.game?.name?.trim() || '')
  const optionKindBadge = computed(() => (props.option ? purchaseOptionKindLabel(props.option.option_kind) : ''))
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
  const discountRateLabel = computed(() => formatGameDiscountRate(effectivePrice.value?.discount_rate_bps))
  const hasSiteDiscount = computed(() => {
    const price = effectivePrice.value
    return Boolean(price && price.payable_cents != null && price.final_cents != null && price.payable_cents < price.final_cents)
  })
  const bundleDeductionText = computed(() => {
    const q = activeQuote.value
    if (!q?.giftable || props.option?.item_type !== 'bundle') return ''
    const pkgCount = q.included_packages.length
    const currency = q.price?.currency ?? props.option?.price?.currency ?? 'CNY'
    if (q.deducted_cents && q.deducted_cents > 0 && q.list_price_cents) {
      const suffix = pkgCount > 0 ? ` · 本次补齐 ${pkgCount} 项` : ''
      return `原满价 ${formatCents(q.list_price_cents, currency)}，已扣减 ${formatCents(q.deducted_cents, currency)}${suffix}`
    }
    return pkgCount > 0 ? `本次补齐 ${pkgCount} 个子包` : ''
  })
  const quoteBlockedMessage = computed(() => resolveOptionBlockMessage(props.option ?? null, activeQuote.value))
  const isLoadingDetail = computed(() => Boolean(props.quoteRequired) && (detailStatus.value === 'idle' || detailStatus.value === 'loading'))
  const hasDetailError = computed(() => Boolean(props.quoteRequired) && detailStatus.value === 'error')
  const canConfirmPurchase = computed(() => {
    if (props.submitting || !props.option || quoteBlockedMessage.value) return false
    const q = activeQuote.value
    if (props.quoteRequired) {
      return detailStatus.value === 'ready' && Boolean(q?.giftable && q.purchasable !== false && q.price !== null && q.price.final_cents !== null)
    }
    if (q) return Boolean(q.giftable && q.purchasable !== false && q.price !== null && q.price.final_cents !== null)
    return props.option.is_giftable && props.option.purchasable !== false && effectivePrice.value?.final_cents != null
  })
  watch(isResultStep, async (inResult) => {
    if (!props.open || !inResult) return
    await nextTick()
    resultCloseButtonElement.value?.focus()
  })
  function handleDialogOpened(): void {
    if (isResultStep.value) resultCloseButtonElement.value?.focus()
    else closeButtonElement.value?.focus()
  }
  function handleRequestClose(): void { if (!props.submitting) emit('close') }
  function handleConfirmPurchase(): void { if (canConfirmPurchase.value) emit('submit', activeQuote.value) }
  return {
    titleElementId, offlineNoticeText, isResultStep, resultTitle, resultStatusLabel, resultText, resultDetail,
    orderDisplayTitle, orderPriceText, orderRecipientSteamId, detailErrorMessage, gameTitle, optionKindBadge,
    coverCandidates, currentPriceText, steamPriceText, discountRateLabel, hasSiteDiscount, bundleDeductionText,
    quoteBlockedMessage, isLoadingDetail, hasDetailError, canConfirmPurchase, handleDialogOpened,
    handleRetryLoad: () => emit('retry-quote'), handleRequestClose, handleConfirmPurchase,
  }
}
