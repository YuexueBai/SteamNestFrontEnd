import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  useId,
  useTemplateRef,
  watch,
} from 'vue'

import { quoteGameOption } from '@/api/games'
import { ApiError } from '@/api/http'
import type {
  GameGiftQuote,
  GamePrice,
  GamePurchaseOption,
  GameSummary,
  ListStatus,
} from '@/types/games'
import { formatCents } from '@/utils/awards'
import {
  createBlockedQuote,
  formatGameDiscountRate,
  gamePayablePriceText,
  gamePriceText,
  isQuoteFresh,
  purchaseOptionKindLabel,
  resolveOptionBlockMessage,
  safeImageUrl,
} from '@/utils/games'

export interface GamePurchaseDialogProps {
  open: boolean
  token: string
  game: GameSummary | null
  option?: GamePurchaseOption | null
  quote?: GameGiftQuote | null
  appId?: number | null
  recipientSteamId: string
  /** 页面选中的赠送服务账号昵称；为空时不展示该行 */
  serviceName?: string
  /** 当前选中的服务账号，用于按余额计算可购状态 */
  providerId?: string | null
  submitting: boolean
  error: string
}

export interface GamePurchaseDialogEmits {
  (event: 'close'): void
  (event: 'submit', quote: GameGiftQuote | null): void
  (event: 'quote-updated', quote: GameGiftQuote): void
  (event: 'unauthorized'): void
  (event: 'forbidden'): void
}

export function useGamePurchaseDialogLogic(
  props: Readonly<GamePurchaseDialogProps>,
  emit: GamePurchaseDialogEmits,
) {
  const uniquePrefix = useId()
  const titleElementId = `${uniquePrefix}-game-purchase-title`

  const closeButtonElement = useTemplateRef<HTMLButtonElement>('closeButtonElement')

  const activeQuote = ref<GameGiftQuote | null>(null)
  const detailStatus = ref<ListStatus>('idle')
  const detailErrorMessage = ref('')

  let loadSequence = 0
  let isDisposed = false

  onMounted(() => {
    if (props.open) {
      void loadGameDetail(false)
    }
  })

  onBeforeUnmount(() => {
    isDisposed = true
    loadSequence += 1
  })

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
    if (!q || !q.giftable) return ''
    const pkgCount = q.included_packages.length
    const currency = q.price?.currency ?? props.option?.price?.currency ?? 'CNY'
    if (q.deducted_cents && q.deducted_cents > 0 && q.list_price_cents) {
      const listText = formatCents(q.list_price_cents, currency)
      const deductedText = formatCents(q.deducted_cents, currency)
      const suffix = pkgCount > 0 ? ` · 本次补齐 ${pkgCount} 项` : ''
      return `原满价 ${listText}，已扣减 ${deductedText}${suffix}`
    }
    if (props.option?.item_type === 'bundle' && pkgCount > 0) {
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

  async function loadGameDetail(forceRefresh = false): Promise<void> {
    if (!props.token || !props.option) return

    const requestSequence = ++loadSequence
    detailErrorMessage.value = ''

    if (!props.option.is_giftable) {
      activeQuote.value = createBlockedQuote(props.option)
      detailStatus.value = 'ready'
      return
    }

    if (!forceRefresh && isQuoteFresh(props.quote)) {
      activeQuote.value = props.quote ?? null
      detailStatus.value = 'ready'
      return
    }

    activeQuote.value = null
    detailStatus.value = 'loading'
    try {
      const quoted = await quoteGameOption(props.token, {
        itemType: props.option.item_type,
        packageId: props.option.package_id,
        bundleId: props.option.bundle_id,
        appId:
          props.appId ??
          props.option.parent_app_id ??
          props.option.target_app_id ??
          props.game?.app_id ??
          0,
        targetAppId: props.option.target_app_id,
        optionName: props.option.name,
        listPriceCents: props.option.price?.final_cents ?? null,
        providerSteamId: props.providerId,
        refresh: forceRefresh,
      })
      if (isDisposed || requestSequence !== loadSequence) return
      activeQuote.value = quoted
      detailStatus.value = 'ready'
      emit('quote-updated', quoted)
    } catch (caught) {
      if (isDisposed || requestSequence !== loadSequence) return
      if (caught instanceof ApiError && caught.status === 401) {
        emit('unauthorized')
        return
      }
      if (caught instanceof ApiError && caught.status === 403) {
        emit('forbidden')
        return
      }
      detailErrorMessage.value =
        caught instanceof ApiError ? caught.message : '核验最终价格与资格失败，请稍后重试。'
      detailStatus.value = 'error'
    }
  }

  watch(
    () => props.open,
    (open) => {
      if (open) {
        void loadGameDetail(false)
      } else {
        loadSequence += 1
      }
    },
    { flush: 'post' },
  )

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
    void loadGameDetail(true)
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
    loadGameDetail,
    handleDialogOpened,
    handleRetryLoad,
    handleRequestClose,
    handleConfirmPurchase,
  }
}
