import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import type { BundleIncludedItem, GameGiftQuote, GamePurchaseOption, GameStorePageOptions, ListStatus } from '@/types/games'
import type { GameOrder } from '@/types/orders'
import { formatCents } from '@/utils/awards'
import {
  blockingGameOrderTag, checkOptionLibraryBlock, findBlockingGameOrder, gameDiscountText,
  gameOriginalPriceText, gamePriceText, quoteBlockReasonText, safeImageUrl, type SteamLibrarySnapshot,
} from '@/utils/games'
import { safeExternalUrl } from '@/utils/url'

const DEFAULT_VISIBLE_DLC_COUNT = 6
const TINY_STEAM_CAPSULE_RE = /(?:capsule_sm_120|capsule_231x87|capsule_184x69)/i
const EMPTY_APP_IDS: ReadonlySet<number> = new Set()

export interface GameOptionsViewProps {
  page: GameStorePageOptions; preferredCoverUrl?: string | null; selectedOptionKey: string | null
  quote: GameGiftQuote | null; quoteStatus: ListStatus; quoteError: string
  orders?: readonly GameOrder[]; recipientSteamId?: string | null; ownedAppIds?: ReadonlySet<number> | null
  loading?: boolean; error?: string; hydrationError?: string
}
export interface GameOptionsViewEmits {
  (event: 'back'): void; (event: 'select-option', option: GamePurchaseOption): void; (event: 'retry-quote'): void
  (event: 'retry-page'): void; (event: 'retry-hydration'): void
}
type OwnershipState = 'pending' | 'owned' | 'missing' | 'unknown'

export function useGameOptionsViewLogic(props: Readonly<GameOptionsViewProps>, emit: GameOptionsViewEmits) {
  const dlcFilter = ref('')
  const showAllDlcs = ref(false)
  const expandedBundleKeys = ref<Record<string, boolean>>({})
  const coverCandidates = computed<string[]>(() => {
    const preferred = safeImageUrl(props.preferredCoverUrl)
    const header = safeImageUrl(props.page.header_image)
    // 搜索结果多为低清小缩略图，全宽 Hero 优先用商店页高清 header_image；推荐大图则优先复用缓存。
    const ordered = preferred && !TINY_STEAM_CAPSULE_RE.test(preferred) ? [preferred, header] : [header, preferred]
    return [...new Set(ordered.filter(Boolean))]
  })
  const storeHref = computed(() => safeExternalUrl(props.page.store_url))
  const editions = computed(() => props.page.groups.editions)
  const bundles = computed(() => props.page.groups.bundles)
  const allDlcs = computed(() => props.page.groups.dlcs)
  const shouldShowDlcFilter = computed(() => allDlcs.value.length > 5)
  const filteredDlcs = computed(() => {
    const keyword = dlcFilter.value.trim().toLowerCase()
    return keyword ? allDlcs.value.filter((item) => item.name.toLowerCase().includes(keyword)) : allDlcs.value
  })
  const visibleDlcs = computed(() => (showAllDlcs.value || dlcFilter.value.trim() ? filteredDlcs.value : filteredDlcs.value.slice(0, DEFAULT_VISIBLE_DLC_COUNT)))
  const hasHiddenDlcs = computed(() => !showAllDlcs.value && !dlcFilter.value.trim() && filteredDlcs.value.length > DEFAULT_VISIBLE_DLC_COUNT)
  const hasAnyOption = computed(() => editions.value.length + bundles.value.length + allDlcs.value.length > 0)
  const isInitialLoading = computed(() => Boolean(props.loading))
  const isInitialError = computed(() => !props.loading && Boolean(props.error))
  const isBundleContentPending = computed(() => props.page.hydration?.bundles === 'pending')
  const isBundleContentError = computed(() => props.page.hydration?.bundles === 'error')
  const isDlcPending = computed(() => props.page.hydration?.dlcs === 'pending')
  const isDlcError = computed(() => props.page.hydration?.dlcs === 'error')
  const shouldShowEmpty = computed(() =>
    !isInitialLoading.value && !isInitialError.value && !hasAnyOption.value && !isDlcPending.value && !isDlcError.value,
  )
  function handleWindowKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
    const active = document.activeElement
    if (active instanceof HTMLElement && (['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName) || active.isContentEditable)) return
    if (document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]')) return
    emit('back')
  }
  onMounted(() => window.addEventListener('keydown', handleWindowKeydown))
  onBeforeUnmount(() => window.removeEventListener('keydown', handleWindowKeydown))
  watch(() => [props.page.app_id, props.page.store_url] as const, () => {
    dlcFilter.value = ''
    showAllDlcs.value = false
    expandedBundleKeys.value = {}
  })
  const isSelected = (option: GamePurchaseOption): boolean => option.option_key === props.selectedOptionKey
  const optionPriceText = (option: GamePurchaseOption): string => gamePriceText(option.price)
  const optionOriginalPriceText = (option: GamePurchaseOption): string => gameOriginalPriceText(option.price)
  const optionDiscountText = (option: GamePurchaseOption): string => gameDiscountText(option.price)
  const blockingOrderFor = (option: GamePurchaseOption): GameOrder | null => findBlockingGameOrder(props.orders ?? [], option, props.recipientSteamId)
  const librarySnapshot = computed<SteamLibrarySnapshot>(() => ({
    isPublic: props.ownedAppIds != null,
    ownedAppIds: props.ownedAppIds ?? EMPTY_APP_IDS,
  }))
  function optionDisabledReason(option: GamePurchaseOption): string {
    const blockingOrder = blockingOrderFor(option)
    if (blockingOrder) return blockingGameOrderTag(blockingOrder)
    if (!option.is_giftable) return '不可赠送'
    const libraryBlock = checkOptionLibraryBlock(option, props.page, librarySnapshot.value)
    if (libraryBlock === 'recipient_already_owns') return '已拥有'
    if (libraryBlock === 'missing_base_game') return '缺少主游戏本体'
    if (option.purchasable === false) return option.purchase_block_reason === 'insufficient_balance' ? '余额不足' : '暂不可购'
    return ''
  }
  const isOptionMuted = (option: GamePurchaseOption): boolean =>
    !option.is_giftable || option.purchasable === false || Boolean(blockingOrderFor(option))
    || checkOptionLibraryBlock(option, props.page, librarySnapshot.value) !== null
  const isBundleExpanded = (optionKey: string): boolean => Boolean(expandedBundleKeys.value[optionKey])
  function toggleBundleExpanded(optionKey: string): void {
    expandedBundleKeys.value = { ...expandedBundleKeys.value, [optionKey]: !expandedBundleKeys.value[optionKey] }
  }
  /** 选中某个捆绑包后，展示实时按收礼人库核算后的明细文案。 */
  function bundleQuoteSummary(option: GamePurchaseOption): { tone: 'error' | 'blocked' | 'deducted' | 'none'; text: string } {
    if (!isSelected(option) || props.quoteStatus === 'loading') return { tone: 'none', text: '' }
    if (props.quoteStatus === 'error') return { tone: 'error', text: props.quoteError || '核算价格失败，请重试。' }
    const libraryBlock = checkOptionLibraryBlock(option, props.page, librarySnapshot.value)
    if (libraryBlock) return { tone: 'blocked', text: quoteBlockReasonText(libraryBlock) }
    const q = props.quote
    if (!q) return { tone: 'none', text: '' }
    if (!q.giftable) return { tone: 'blocked', text: quoteBlockReasonText(q.block_reason, q.block_message) }
    const currency = q.price?.currency ?? option.price?.currency ?? 'CNY'
    const finalText = q.price ? gamePriceText(q.price) : ''
    const pkgCount = q.included_packages.length
    const pkgSuffix = pkgCount > 0 ? `，本次补齐 ${pkgCount} 项` : ''
    if (q.deducted_cents && q.deducted_cents > 0 && q.list_price_cents) {
      return { tone: 'deducted', text: `满价 ${formatCents(q.list_price_cents, currency)} → 按你的库 Steam 价 ${finalText}（已扣减已拥有项${pkgSuffix}）` }
    }
    // 无扣减的普通核验结果不再展示校验文案。
    return { tone: 'none', text: '' }
  }
  const isQuoteLoadingFor = (option: GamePurchaseOption): boolean => isSelected(option) && props.quoteStatus === 'loading'
  /** 捆绑包内单项拥有状态：pending / owned（无需补齐）/ missing（仍在本次购买清单）/ unknown。 */
  function bundleItemOwnership(option: GamePurchaseOption, item: BundleIncludedItem): OwnershipState {
    if (isSelected(option)) {
      if (props.quoteStatus === 'loading') return 'pending'
      if (props.quoteStatus === 'ready' && props.quote?.giftable && item.package_id != null) {
        return props.quote.included_packages.some((pkg) => pkg.package_id === item.package_id) ? 'missing' : 'owned'
      }
    }
    if (librarySnapshot.value.isPublic && item.app_id != null && item.app_id > 0) {
      return librarySnapshot.value.ownedAppIds.has(item.app_id) ? 'owned' : 'missing'
    }
    return 'unknown'
  }
  function bundleItemOwnershipText(state: OwnershipState): string {
    if (state === 'pending') return '正在核算是否已拥有'
    if (state === 'owned') return '已拥有'
    if (state === 'missing') return '未拥有，将补齐'
    return ''
  }
  return {
    dlcFilter, showAllDlcs, storeHref, coverCandidates, editions, bundles, allDlcs, shouldShowDlcFilter,
    filteredDlcs, visibleDlcs, hasHiddenDlcs, hasAnyOption, isInitialLoading, isInitialError,
    isBundleContentPending, isBundleContentError, isDlcPending, isDlcError, shouldShowEmpty, isSelected, optionPriceText,
    optionOriginalPriceText, optionDiscountText, optionDisabledReason, isOptionMuted, isBundleExpanded,
    toggleBundleExpanded, bundleQuoteSummary, isQuoteLoadingFor, bundleItemOwnership, bundleItemOwnershipText,
    handleSelectOption: (option: GamePurchaseOption) => emit('select-option', option),
    handleRetryQuote: () => emit('retry-quote'), handleExpandDlcs: () => { showAllDlcs.value = true },
    handleRetryPage: () => emit('retry-page'), handleRetryHydration: () => emit('retry-hydration'),
  }
}
