import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import type {
  BundleIncludedItem,
  GameGiftQuote,
  GamePurchaseOption,
  GameStorePageOptions,
  ListStatus,
} from '@/types/games'
import type { GameOrder } from '@/types/orders'
import { formatCents } from '@/utils/awards'
import {
  blockingGameOrderTag,
  findBlockingGameOrder,
  gameDiscountText,
  gameOriginalPriceText,
  gamePriceText,
  quoteBlockReasonText,
  safeImageUrl,
} from '@/utils/games'
import { safeExternalUrl } from '@/utils/url'

const DEFAULT_VISIBLE_DLC_COUNT = 6
const TINY_STEAM_CAPSULE_RE = /(?:capsule_sm_120|capsule_231x87|capsule_184x69)/i

export interface GameOptionsViewProps {
  page: GameStorePageOptions
  /** 优先复用列表卡片已加载的封面图，避免切入详情后重复请求不同尺寸封面。 */
  preferredCoverUrl?: string | null
  selectedOptionKey: string | null
  quote: GameGiftQuote | null
  quoteStatus: ListStatus
  quoteError: string
  orders?: readonly GameOrder[]
  recipientSteamId?: string | null
}

export interface GameOptionsViewEmits {
  (event: 'back'): void
  (event: 'select-option', option: GamePurchaseOption): void
  (event: 'retry-quote'): void
}

export function useGameOptionsViewLogic(
  props: Readonly<GameOptionsViewProps>,
  emit: GameOptionsViewEmits,
) {
  const dlcFilter = ref('')
  const showAllDlcs = ref(false)
  const expandedBundleKeys = ref<Record<string, boolean>>({})

  const coverCandidates = computed<string[]>(() => {
    const candidates: string[] = []
    const preferred = safeImageUrl(props.preferredCoverUrl)
    const header = safeImageUrl(props.page.header_image)
    // 搜索结果多为低清小缩略图（如 capsule_231x87），全宽 Hero 优先用商店页高清 header_image；
    // 推荐列表大图（如 capsule_616x353）则优先复用浏览器缓存避免闪烁。
    const ordered =
      preferred && !TINY_STEAM_CAPSULE_RE.test(preferred)
        ? [preferred, header]
        : [header, preferred]
    for (const url of ordered) {
      if (url && !candidates.includes(url)) candidates.push(url)
    }
    return candidates
  })

  function handleWindowKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const active = document.activeElement
    if (
      active instanceof HTMLElement &&
      (active.tagName === 'INPUT' ||
        active.tagName === 'TEXTAREA' ||
        active.tagName === 'SELECT' ||
        active.isContentEditable)
    ) {
      return
    }
    if (document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]')) {
      return
    }
    handleBack()
  }

  onMounted(() => {
    window.addEventListener('keydown', handleWindowKeydown)
  })

  onBeforeUnmount(() => {
    window.removeEventListener('keydown', handleWindowKeydown)
  })

  watch(
    () => [props.page.app_id, props.page.store_url] as const,
    () => {
      dlcFilter.value = ''
      showAllDlcs.value = false
      expandedBundleKeys.value = {}
    },
  )

  const storeHref = computed(() => safeExternalUrl(props.page.store_url))

  const editions = computed(() => props.page.groups.editions)
  const bundles = computed(() => props.page.groups.bundles)
  const allDlcs = computed(() => props.page.groups.dlcs)

  const shouldShowDlcFilter = computed(() => allDlcs.value.length > 5)

  const filteredDlcs = computed(() => {
    const keyword = dlcFilter.value.trim().toLowerCase()
    if (!keyword) return allDlcs.value
    return allDlcs.value.filter((item) => item.name.toLowerCase().includes(keyword))
  })

  const visibleDlcs = computed(() => {
    if (showAllDlcs.value || dlcFilter.value.trim()) {
      return filteredDlcs.value
    }
    return filteredDlcs.value.slice(0, DEFAULT_VISIBLE_DLC_COUNT)
  })

  const hasHiddenDlcs = computed(
    () => !showAllDlcs.value && !dlcFilter.value.trim() && filteredDlcs.value.length > DEFAULT_VISIBLE_DLC_COUNT,
  )

  const hasAnyOption = computed(
    () => editions.value.length + bundles.value.length + allDlcs.value.length > 0,
  )

  function isSelected(option: GamePurchaseOption): boolean {
    return option.option_key === props.selectedOptionKey
  }

  function optionPriceText(option: GamePurchaseOption): string {
    return gamePriceText(option.price)
  }

  function optionOriginalPriceText(option: GamePurchaseOption): string {
    return gameOriginalPriceText(option.price)
  }

  function optionDiscountText(option: GamePurchaseOption): string {
    return gameDiscountText(option.price)
  }

  function blockingOrderFor(option: GamePurchaseOption): GameOrder | null {
    return findBlockingGameOrder(props.orders ?? [], option, props.recipientSteamId)
  }

  function optionDisabledReason(option: GamePurchaseOption): string {
    const blockingOrder = blockingOrderFor(option)
    if (blockingOrder) return blockingGameOrderTag(blockingOrder)
    if (!option.is_giftable) return '不可赠送'
    if (option.purchasable === false) {
      return option.purchase_block_reason === 'insufficient_balance' ? '余额不足' : '暂不可购'
    }
    return ''
  }

  function isOptionMuted(option: GamePurchaseOption): boolean {
    return !option.is_giftable || option.purchasable === false || Boolean(blockingOrderFor(option))
  }

  function isBundleExpanded(optionKey: string): boolean {
    return Boolean(expandedBundleKeys.value[optionKey])
  }

  function toggleBundleExpanded(optionKey: string): void {
    expandedBundleKeys.value = {
      ...expandedBundleKeys.value,
      [optionKey]: !expandedBundleKeys.value[optionKey],
    }
  }

  /** 选中某个捆绑包后，展示实时按收礼人库核算后的明细文案。加载中的进度由底部按钮与清单圆点承担。 */
  function bundleQuoteSummary(option: GamePurchaseOption): {
    tone: 'error' | 'blocked' | 'deducted' | 'none'
    text: string
  } {
    if (!isSelected(option)) return { tone: 'none', text: '' }
    if (props.quoteStatus === 'loading') return { tone: 'none', text: '' }
    if (props.quoteStatus === 'error') {
      return { tone: 'error', text: props.quoteError || '核算价格失败，请重试。' }
    }
    const q = props.quote
    if (!q) return { tone: 'none', text: '' }
    if (!q.giftable) {
      return {
        tone: 'blocked',
        text: quoteBlockReasonText(q.block_reason, q.block_message),
      }
    }
    const currency = q.price?.currency ?? option.price?.currency ?? 'CNY'
    const finalText = q.price ? gamePriceText(q.price) : ''
    const pkgCount = q.included_packages.length
    const pkgSuffix = pkgCount > 0 ? `，本次补齐 ${pkgCount} 项` : ''
    if (q.deducted_cents && q.deducted_cents > 0 && q.list_price_cents) {
      const listText = formatCents(q.list_price_cents, currency)
      return {
        tone: 'deducted',
        text: `满价 ${listText} → 按你的库 Steam 价 ${finalText}（已扣减已拥有项${pkgSuffix}）`,
      }
    }
    // 无扣减的普通核验结果不再展示校验文案。
    return { tone: 'none', text: '' }
  }

  /** 选中的捆绑包正在实时核算时，由底部“包含内容”按钮承担加载态提示。 */
  function isQuoteLoadingFor(option: GamePurchaseOption): boolean {
    return isSelected(option) && props.quoteStatus === 'loading'
  }

  /**
   * 捆绑包内单项的拥有状态，对应清单里的圆点：
   * - pending：报价加载中，橙色呼吸；
   * - owned：报价已回，该项无需补齐（已有）→ 绿色；
   * - missing：报价已回，该项仍在本次购买清单里 → 橙色；
   * - unknown：未选中 / 报价不可用，灰色。
   */
  function bundleItemOwnership(
    option: GamePurchaseOption,
    item: BundleIncludedItem,
  ): 'pending' | 'owned' | 'missing' | 'unknown' {
    if (!isSelected(option)) return 'unknown'
    if (props.quoteStatus === 'loading') return 'pending'
    if (props.quoteStatus !== 'ready') return 'unknown'
    const q = props.quote
    if (!q || !q.giftable || item.package_id == null) return 'unknown'
    // included_packages 只包含本次仍需补齐的包；不在其中的包即收礼账号已拥有。
    const needsPurchase = q.included_packages.some(
      (pkg) => pkg.package_id === item.package_id,
    )
    return needsPurchase ? 'missing' : 'owned'
  }

  function bundleItemOwnershipText(
    state: 'pending' | 'owned' | 'missing' | 'unknown',
  ): string {
    switch (state) {
      case 'pending':
        return '正在核算是否已拥有'
      case 'owned':
        return '已拥有'
      case 'missing':
        return '未拥有，将补齐'
      default:
        return ''
    }
  }

  function handleBack(): void {
    emit('back')
  }

  function handleSelectOption(option: GamePurchaseOption): void {
    emit('select-option', option)
  }

  function handleRetryQuote(): void {
    emit('retry-quote')
  }

  function handleExpandDlcs(): void {
    showAllDlcs.value = true
  }

  return {
    dlcFilter,
    showAllDlcs,
    storeHref,
    coverCandidates,
    editions,
    bundles,
    allDlcs,
    shouldShowDlcFilter,
    filteredDlcs,
    visibleDlcs,
    hasHiddenDlcs,
    hasAnyOption,
    isSelected,
    optionPriceText,
    optionOriginalPriceText,
    optionDiscountText,
    optionDisabledReason,
    isOptionMuted,
    isBundleExpanded,
    toggleBundleExpanded,
    bundleQuoteSummary,
    isQuoteLoadingFor,
    bundleItemOwnership,
    bundleItemOwnershipText,
    handleBack,
    handleSelectOption,
    handleRetryQuote,
    handleExpandDlcs,
  }
}
