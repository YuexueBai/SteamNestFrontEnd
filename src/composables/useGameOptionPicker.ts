import { computed, onBeforeUnmount, ref } from 'vue'

import { fetchGameOptions, quoteGameOption, resolveStoreInput } from '@/api/games'
import { ApiError } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import type { GameGiftQuote, GamePurchaseOption, GameStorePageOptions, GameSummary, ListStatus } from '@/types/games'
import { createBlockedQuote, isQuoteFresh, optionRequiresLiveQuote, resolveOptionBlockMessage, safeImageUrl } from '@/utils/games'

export interface UseGameOptionPickerOptions {
  providerId: () => string | null
  canQuote: () => boolean
  onUnauthorized: () => void
  onForbidden?: () => void
}
/** 商店页多购买项发现、URL 解析直达与按收礼人库实时试算状态管理。 */
export function useGameOptionPicker(options: UseGameOptionPickerOptions) {
  const auth = useAuthStore()
  const activeStorePage = ref<GameStorePageOptions | null>(null)
  const activeCoverUrl = ref<string | null>(null)
  const storePageStatus = ref<ListStatus>('idle')
  const storePageError = ref('')
  const inspectingAppId = ref<number | null>(null)
  const resolvedFromUrl = ref(false)
  const lastResolvedInput = ref<string | null>(null)
  const selectedOptionKey = ref<string | null>(null)
  const rawQuote = ref<GameGiftQuote | null>(null)
  const quoteKey = ref<string | null>(null)
  const quoteStatus = ref<ListStatus>('idle')
  const quoteError = ref('')
  let pageSequence = 0
  let quoteSequence = 0
  let disposed = false
  function buildQuoteKey(providerId: string | null, optionKey: string | null): string | null {
    return optionKey ? `${providerId ?? ''}:${optionKey}` : null
  }
  const expectedQuoteKey = computed(() => buildQuoteKey(options.providerId(), selectedOptionKey.value))
  const quote = computed(() => rawQuote.value && expectedQuoteKey.value && quoteKey.value === expectedQuoteKey.value ? rawQuote.value : null)
  const allOptions = computed<GamePurchaseOption[]>(() => {
    const page = activeStorePage.value
    return page ? [...page.groups.editions, ...page.groups.bundles, ...page.groups.dlcs] : []
  })
  const selectedOption = computed(() => selectedOptionKey.value ? (allOptions.value.find((item) => item.option_key === selectedOptionKey.value) ?? null) : null)
  const isInOptionsView = computed(() => Boolean(activeStorePage.value))
  const effectivePrice = computed(() => quote.value?.giftable && quote.value.price ? quote.value.price : (selectedOption.value?.price ?? null))
  const optionBlockMessage = computed(() => resolveOptionBlockMessage(selectedOption.value, quote.value))
  const isOptionBlocked = computed(() => Boolean(optionBlockMessage.value))
  onBeforeUnmount(() => {
    disposed = true
    pageSequence += 1
    quoteSequence += 1
  })
  function clearQuote(): void {
    quoteSequence += 1
    rawQuote.value = null
    quoteKey.value = null
    quoteStatus.value = 'idle'
    quoteError.value = ''
  }
  function applyQuote(result: GameGiftQuote, targetKey: string): GameGiftQuote {
    rawQuote.value = result
    quoteKey.value = targetKey
    quoteStatus.value = 'ready'
    quoteError.value = ''
    return result
  }
  function isStale(sequence: number, kind: 'quote' | 'page'): boolean { return disposed || (kind === 'quote' ? sequence !== quoteSequence : sequence !== pageSequence) }
  function authError(caught: unknown): boolean {
    if (!(caught instanceof ApiError) || (caught.status !== 401 && caught.status !== 403)) return false
    if (caught.status === 401) options.onUnauthorized()
    else options.onForbidden?.()
    return true
  }
  async function runQuote(targetOption?: GamePurchaseOption | null, refresh = false): Promise<GameGiftQuote | null> {
    const option = targetOption ?? selectedOption.value
    const token = auth.session?.accessToken
    if (!option || !token) return null
    const providerSteamId = options.providerId()
    const targetKey = `${providerSteamId ?? ''}:${option.option_key}`
    if (!option.is_giftable) return applyQuote(createBlockedQuote(option), targetKey)
    const mySequence = ++quoteSequence
    quoteStatus.value = 'loading'
    quoteError.value = ''
    try {
      const result = await quoteGameOption(token, {
        itemType: option.item_type, packageId: option.package_id, bundleId: option.bundle_id,
        appId: activeStorePage.value?.app_id ?? option.parent_app_id ?? option.target_app_id,
        targetAppId: option.target_app_id, optionName: option.name,
        listPriceCents: option.price?.final_cents ?? null, providerSteamId, refresh,
      })
      if (isStale(mySequence, 'quote')) return null
      return applyQuote(result, targetKey)
    } catch (caught) {
      if (isStale(mySequence, 'quote')) return null
      if (authError(caught)) {
        quoteStatus.value = 'idle'
        return null
      }
      quoteError.value = caught instanceof ApiError ? caught.message : '核算实时价格失败，请稍后重试。'
      quoteStatus.value = 'error'
      return null
    }
  }
  function ensureFreshQuote(forceRefresh = false): Promise<GameGiftQuote | null> {
    const option = selectedOption.value
    if (!option) return Promise.resolve(null)
    if (!forceRefresh && quoteStatus.value === 'ready' && isQuoteFresh(quote.value)) return Promise.resolve(quote.value)
    return runQuote(option, forceRefresh)
  }
  function pickDefaultOption(page: GameStorePageOptions, preferredKey?: string | null): GamePurchaseOption | null {
    const list = [...page.groups.editions, ...page.groups.bundles, ...page.groups.dlcs]
    const find = (key: string | null | undefined) => (key ? (list.find((item) => item.option_key === key) ?? null) : null)
    return find(preferredKey) ?? find(page.preselected_option_key || page.default_option_key) ?? list[0] ?? null
  }
  function applyLoadedPage(page: GameStorePageOptions, config: { fromUrl: boolean; preserveKey?: string | null; coverUrl?: string | null }): void {
    resolvedFromUrl.value = config.fromUrl
    activeStorePage.value = page
    if (config.coverUrl !== undefined) activeCoverUrl.value = safeImageUrl(config.coverUrl) || null
    storePageStatus.value = 'ready'
    storePageError.value = ''
    const chosen = pickDefaultOption(page, config.preserveKey)
    selectedOptionKey.value = chosen?.option_key ?? null
    clearQuote()
    if (chosen && optionRequiresLiveQuote(chosen) && options.canQuote()) void runQuote(chosen, false)
  }
  async function loadStorePage(
    loader: (token: string | null) => Promise<GameStorePageOptions>,
    config: { fromUrl: boolean; coverUrl?: string | null; fallback: string },
    prepare: () => void,
  ): Promise<GameStorePageOptions | null> {
    const token = auth.session?.accessToken ?? null
    const mySequence = ++pageSequence
    prepare()
    storePageStatus.value = 'loading'
    storePageError.value = ''
    try {
      const page = await loader(token)
      if (isStale(mySequence, 'page')) return null
      inspectingAppId.value = null
      applyLoadedPage(page, config)
      return page
    } catch (caught) {
      if (isStale(mySequence, 'page')) return null
      inspectingAppId.value = null
      if (authError(caught)) {
        storePageStatus.value = 'idle'
        return null
      }
      storePageError.value = caught instanceof ApiError ? caught.message : config.fallback
      storePageStatus.value = 'error'
      return null
    }
  }
  function inspectGame(game: GameSummary): Promise<GameStorePageOptions | null> {
    return loadStorePage(
      (token) => fetchGameOptions(token, game.app_id, options.providerId()),
      { fromUrl: false, coverUrl: game.image_url ?? null, fallback: '读取游戏购买选项失败，请稍后重试。' },
      () => {
        inspectingAppId.value = game.app_id
        lastResolvedInput.value = null
      },
    )
  }
  function resolveUrl(input: string): Promise<GameStorePageOptions | null> {
    const trimmed = input.trim()
    if (!trimmed) return Promise.resolve(null)
    return loadStorePage(
      (token) => resolveStoreInput(token, trimmed, options.providerId()),
      { fromUrl: true, coverUrl: null, fallback: '解析商店链接失败，请检查链接格式。' },
      () => {
        inspectingAppId.value = null
        lastResolvedInput.value = trimmed
      },
    )
  }
  function selectOption(option: GamePurchaseOption): void {
    if (selectedOptionKey.value === option.option_key) {
      if (optionRequiresLiveQuote(option) && options.canQuote() && quoteStatus.value === 'error') void runQuote(option, true)
      return
    }
    selectedOptionKey.value = option.option_key
    clearQuote()
    if (optionRequiresLiveQuote(option) && options.canQuote()) void runQuote(option, false)
  }
  async function refreshForProvider(): Promise<void> {
    const current = activeStorePage.value
    const token = auth.session?.accessToken ?? null
    clearQuote()
    if (!current) return
    const keepKey = selectedOptionKey.value
    const wasFromUrl = resolvedFromUrl.value
    const resolvedInput = lastResolvedInput.value
    const mySequence = ++pageSequence
    try {
      const updated = wasFromUrl && resolvedInput
        ? await resolveStoreInput(token, resolvedInput, options.providerId())
        : current.app_id > 0 ? await fetchGameOptions(token, current.app_id, options.providerId()) : null
      if (!updated || isStale(mySequence, 'page')) return
      applyLoadedPage(updated, { fromUrl: wasFromUrl, preserveKey: keepKey })
    } catch (caught) {
      if (!isStale(mySequence, 'page') && caught instanceof ApiError && caught.status === 401) options.onUnauthorized()
    }
  }
  function exitOptionsView(): void {
    pageSequence += 1
    inspectingAppId.value = null
    activeStorePage.value = null
    activeCoverUrl.value = null
    storePageStatus.value = 'idle'
    storePageError.value = ''
    resolvedFromUrl.value = false
    lastResolvedInput.value = null
    selectedOptionKey.value = null
    clearQuote()
  }
  return {
    activeStorePage, activeCoverUrl, storePageStatus, storePageError, inspectingAppId, isInOptionsView, selectedOptionKey,
    selectedOption, quote, quoteStatus, quoteError, effectivePrice, optionBlockMessage, isOptionBlocked, inspectGame,
    resolveUrl, selectOption, runQuote, ensureFreshQuote, clearQuote, refreshForProvider, exitOptionsView,
  }
}