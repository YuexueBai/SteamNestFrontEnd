import { computed, onBeforeUnmount, ref } from 'vue'

import { fetchGameOptions, quoteGameOption, resolveStoreInput } from '@/api/games'
import { ApiError } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import type { GameGiftQuote, GamePurchaseOption, GameStorePageOptions, GameSummary, ListStatus } from '@/types/games'
import {
  createBlockedQuote, gameNameOf, isQuoteFresh, resolveOptionBlockMessage, safeImageUrl, type OptionLibraryBlockReason,
} from '@/utils/games'

const PAGE_CACHE_TTL_MS = 60_000
const PAGE_CACHE_MAX_ENTRIES = 24
const SHELL_HYDRATION = { bundles: 'pending', dlcs: 'pending' } as const

export interface UseGameOptionPickerOptions {
  providerId: () => string | null
  canQuote: () => boolean
  ownedSnapshotId?: () => string | null
  shouldAutoQuote?: (option: GamePurchaseOption, page: GameStorePageOptions | null) => boolean
  libraryBlockReason?: (option: GamePurchaseOption | null, page: GameStorePageOptions | null) => OptionLibraryBlockReason | null
  onUnauthorized: () => void
  onForbidden?: () => void
}
function isAbortError(caught: unknown): boolean {
  return caught instanceof DOMException && caught.name === 'AbortError'
}
function needsHydration(page: GameStorePageOptions): boolean {
  return page.hydration?.bundles === 'pending' || page.hydration?.dlcs === 'pending'
}
function isFullyReadyPage(page: GameStorePageOptions): boolean {
  return !needsHydration(page) && page.hydration?.bundles !== 'error' && page.hydration?.dlcs !== 'error'
}
function buildShellPage(game: GameSummary): GameStorePageOptions {
  return {
    app_id: game.app_id, name: gameNameOf(game), header_image: game.image_url ?? null, short_description: null,
    store_url: `https://store.steampowered.com/app/${game.app_id}/`,
    is_multi_option: false, default_option_key: null, preselected_option_key: null,
    hydration: { ...SHELL_HYDRATION },
    groups: { editions: [], bundles: [], dlcs: [] },
  }
}
/** 商店页多购买项发现、URL 解析直达与按收礼人库实时试算状态管理。 */
export function useGameOptionPicker(options: UseGameOptionPickerOptions) {
  const auth = useAuthStore()
  const activeStorePage = ref<GameStorePageOptions | null>(null)
  const activeCoverUrl = ref<string | null>(null)
  const storePageStatus = ref<ListStatus>('idle')
  const storePageError = ref('')
  const hydrationError = ref('')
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
  let lastInspectedGame: GameSummary | null = null
  let pageAbort: AbortController | null = null
  const pageCache = new Map<string, { page: GameStorePageOptions; expiresAt: number }>()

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
  const optionBlockMessage = computed(() =>
    resolveOptionBlockMessage(selectedOption.value, quote.value, options.libraryBlockReason?.(selectedOption.value, activeStorePage.value)),
  )
  const isOptionBlocked = computed(() => Boolean(optionBlockMessage.value))

  function cancelPageRequest(): void {
    if (!pageAbort) return
    pageAbort.abort()
    pageAbort = null
  }
  function cacheKey(appId: number): string {
    return `${options.providerId() ?? ''}:${appId}`
  }
  function readCachedPage(appId: number): GameStorePageOptions | null {
    const key = cacheKey(appId)
    const hit = pageCache.get(key)
    if (!hit) return null
    if (hit.expiresAt <= Date.now()) {
      pageCache.delete(key)
      return null
    }
    return hit.page
  }
  function cachePage(page: GameStorePageOptions): void {
    if (!isFullyReadyPage(page)) return
    const key = cacheKey(page.app_id)
    pageCache.delete(key)
    pageCache.set(key, { page, expiresAt: Date.now() + PAGE_CACHE_TTL_MS })
    while (pageCache.size > PAGE_CACHE_MAX_ENTRIES) {
      const oldest = pageCache.keys().next().value
      if (oldest === undefined) break
      pageCache.delete(oldest)
    }
  }
  function clearStorePageCache(): void {
    pageCache.clear()
  }

  onBeforeUnmount(() => {
    disposed = true
    pageSequence += 1
    quoteSequence += 1
    cancelPageRequest()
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
    const token = auth.validatedSession?.accessToken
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
        ownedSnapshotId: options.ownedSnapshotId?.() ?? null,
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
    hydrationError.value = ''
    const chosen = pickDefaultOption(page, config.preserveKey)
    selectedOptionKey.value = chosen?.option_key ?? null
    clearQuote()
    if (chosen && options.shouldAutoQuote?.(chosen, page) && options.canQuote()) void runQuote(chosen, false)
  }
  function patchHydrationError(): void {
    const page = activeStorePage.value
    if (!page) return
    const hydration = page.hydration ?? SHELL_HYDRATION
    activeStorePage.value = {
      ...page,
      hydration: {
        bundles: hydration.bundles === 'pending' ? 'error' : hydration.bundles,
        dlcs: hydration.dlcs === 'pending' ? 'error' : hydration.dlcs,
      },
    }
  }
  function handleHydrationError(caught: unknown): void {
    patchHydrationError()
    storePageStatus.value = 'ready'
    hydrationError.value = caught instanceof ApiError ? caught.message : '读取可下载内容失败，请重试。'
    authError(caught)
  }
  function mergeHydratedPage(page: GameStorePageOptions, mySequence: number): void {
    if (isStale(mySequence, 'page')) return
    const previousKey = selectedOptionKey.value
    activeStorePage.value = page
    storePageStatus.value = 'ready'
    storePageError.value = ''
    hydrationError.value = ''
    const list = [...page.groups.editions, ...page.groups.bundles, ...page.groups.dlcs]
    const preserved = previousKey ? list.find((item) => item.option_key === previousKey) ?? null : null
    let chosen: GamePurchaseOption | null = preserved
    if (preserved) {
      selectedOptionKey.value = preserved.option_key
    } else {
      chosen = pickDefaultOption(page, null)
      selectedOptionKey.value = chosen?.option_key ?? null
      clearQuote()
    }
    if (isFullyReadyPage(page)) cachePage(page)
    if (chosen && options.shouldAutoQuote?.(chosen, page) && quoteStatus.value === 'idle' && options.canQuote()) {
      void runQuote(chosen, false)
    }
  }
  async function runStage2(
    mySequence: number, page: GameStorePageOptions, token: string | null, signal: AbortSignal, retry: boolean,
  ): Promise<void> {
    if (!needsHydration(page) || page.app_id <= 0) {
      if (isFullyReadyPage(page)) cachePage(page)
      return
    }
    try {
      const hydrated = await fetchGameOptions(token, page.app_id, options.providerId(), { progressive: false, retry, signal })
      if (isStale(mySequence, 'page')) return
      mergeHydratedPage(hydrated, mySequence)
    } catch (caught) {
      if (isStale(mySequence, 'page') || isAbortError(caught)) return
      handleHydrationError(caught)
    }
  }
  function handleStage1Error(caught: unknown, fallback: string, keepShell: boolean): void {
    if (authError(caught)) {
      storePageStatus.value = 'idle'
      storePageError.value = ''
      if (keepShell) {
        activeStorePage.value = null
        activeCoverUrl.value = null
        selectedOptionKey.value = null
      }
      return
    }
    storePageError.value = caught instanceof ApiError ? caught.message : fallback
    storePageStatus.value = 'error'
  }
  async function inspectPage(game: GameSummary, bypassCache: boolean): Promise<GameStorePageOptions | null> {
    const mySequence = ++pageSequence
    cancelPageRequest()
    lastInspectedGame = game
    lastResolvedInput.value = null
    resolvedFromUrl.value = false
    if (!bypassCache) {
      const cached = readCachedPage(game.app_id)
      if (cached) {
        applyLoadedPage(cached, { fromUrl: false, coverUrl: game.image_url ?? null })
        return cached
      }
    }
    const token = auth.validatedSession?.accessToken ?? null
    const controller = new AbortController()
    pageAbort = controller
    activeStorePage.value = buildShellPage(game)
    activeCoverUrl.value = safeImageUrl(game.image_url) || null
    storePageStatus.value = 'loading'
    storePageError.value = ''
    hydrationError.value = ''
    selectedOptionKey.value = null
    clearQuote()
    try {
      const page = await fetchGameOptions(token, game.app_id, options.providerId(), {
        progressive: true, signal: controller.signal,
      })
      if (isStale(mySequence, 'page')) return null
      applyLoadedPage(page, { fromUrl: false, coverUrl: game.image_url ?? null })
      if (needsHydration(page)) void runStage2(mySequence, page, token, controller.signal, false)
      else if (isFullyReadyPage(page)) cachePage(page)
      return page
    } catch (caught) {
      if (isStale(mySequence, 'page') || isAbortError(caught)) return null
      handleStage1Error(caught, '读取游戏购买选项失败，请稍后重试。', true)
      return null
    }
  }
  function inspectGame(game: GameSummary): Promise<GameStorePageOptions | null> {
    return inspectPage(game, false)
  }
  async function resolveUrl(input: string): Promise<GameStorePageOptions | null> {
    const trimmed = input.trim()
    if (!trimmed) return Promise.resolve(null)
    const mySequence = ++pageSequence
    cancelPageRequest()
    lastInspectedGame = null
    resolvedFromUrl.value = true
    lastResolvedInput.value = trimmed
    const token = auth.validatedSession?.accessToken ?? null
    const controller = new AbortController()
    pageAbort = controller
    activeStorePage.value = null
    activeCoverUrl.value = null
    storePageStatus.value = 'loading'
    storePageError.value = ''
    hydrationError.value = ''
    selectedOptionKey.value = null
    clearQuote()
    try {
      const page = await resolveStoreInput(token, trimmed, options.providerId(), {
        progressive: true, signal: controller.signal,
      })
      if (isStale(mySequence, 'page')) return null
      applyLoadedPage(page, { fromUrl: true, coverUrl: null })
      if (needsHydration(page)) void runStage2(mySequence, page, token, controller.signal, false)
      else if (isFullyReadyPage(page)) cachePage(page)
      return page
    } catch (caught) {
      if (isStale(mySequence, 'page') || isAbortError(caught)) return null
      handleStage1Error(caught, '解析商店链接失败，请检查链接格式。', false)
      return null
    }
  }
  function selectOption(option: GamePurchaseOption): void {
    const autoQuote = Boolean(options.shouldAutoQuote?.(option, activeStorePage.value))
    if (selectedOptionKey.value === option.option_key) {
      if (autoQuote && options.canQuote() && quoteStatus.value === 'error') void runQuote(option, true)
      return
    }
    selectedOptionKey.value = option.option_key
    clearQuote()
    if (autoQuote && options.canQuote()) void runQuote(option, false)
  }
  async function refreshForProvider(): Promise<void> {
    const current = activeStorePage.value
    const token = auth.validatedSession?.accessToken ?? null
    cancelPageRequest()
    clearQuote()
    if (!current) return
    const keepKey = selectedOptionKey.value
    const wasFromUrl = resolvedFromUrl.value
    const resolvedInput = lastResolvedInput.value
    const mySequence = ++pageSequence
    const controller = new AbortController()
    pageAbort = controller
    try {
      const updated = wasFromUrl && resolvedInput
        ? await resolveStoreInput(token, resolvedInput, options.providerId(), { signal: controller.signal })
        : current.app_id > 0 ? await fetchGameOptions(token, current.app_id, options.providerId(), { signal: controller.signal }) : null
      if (!updated || isStale(mySequence, 'page')) return
      applyLoadedPage(updated, { fromUrl: wasFromUrl, preserveKey: keepKey })
      if (needsHydration(updated) && updated.app_id > 0) {
        void runStage2(mySequence, updated, token, controller.signal, false)
      } else if (isFullyReadyPage(updated)) {
        cachePage(updated)
      }
    } catch (caught) {
      if (isAbortError(caught) || isStale(mySequence, 'page')) return
      if (caught instanceof ApiError && caught.status === 401) options.onUnauthorized()
    }
  }
  async function retryHydration(): Promise<void> {
    const page = activeStorePage.value
    if (!page || page.app_id <= 0) return
    const token = auth.validatedSession?.accessToken ?? null
    cancelPageRequest()
    const controller = new AbortController()
    pageAbort = controller
    const mySequence = ++pageSequence
    const hydration = page.hydration ?? SHELL_HYDRATION
    activeStorePage.value = {
      ...page,
      hydration: {
        bundles: hydration.bundles === 'error' ? 'pending' : hydration.bundles,
        dlcs: hydration.dlcs === 'error' ? 'pending' : hydration.dlcs,
      },
    }
    hydrationError.value = ''
    await runStage2(mySequence, activeStorePage.value, token, controller.signal, true)
  }
  function retryStorePage(): Promise<GameStorePageOptions | null> {
    if (resolvedFromUrl.value && lastResolvedInput.value) return resolveUrl(lastResolvedInput.value)
    if (lastInspectedGame) return inspectPage(lastInspectedGame, true)
    return Promise.resolve(null)
  }
  function exitOptionsView(): void {
    cancelPageRequest()
    pageSequence += 1
    lastInspectedGame = null
    activeStorePage.value = null
    activeCoverUrl.value = null
    storePageStatus.value = 'idle'
    storePageError.value = ''
    hydrationError.value = ''
    resolvedFromUrl.value = false
    lastResolvedInput.value = null
    selectedOptionKey.value = null
    clearQuote()
  }
  return {
    activeStorePage, activeCoverUrl, storePageStatus, storePageError, hydrationError, isInOptionsView,
    selectedOptionKey, selectedOption, quote, quoteStatus, quoteError, effectivePrice, optionBlockMessage,
    isOptionBlocked, inspectGame, resolveUrl, selectOption, runQuote, ensureFreshQuote, clearQuote,
    refreshForProvider, exitOptionsView, retryStorePage, retryHydration, clearStorePageCache,
  }
}
