import { computed, onBeforeUnmount, ref } from 'vue'

import { fetchGameOptions, quoteGameOption, resolveStoreInput } from '@/api/games'
import { ApiError } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import type {
  GameGiftQuote,
  GamePrice,
  GamePurchaseOption,
  GameStorePageOptions,
  GameSummary,
  ListStatus,
} from '@/types/games'
import {
  createBlockedQuote,
  isQuoteFresh,
  optionRequiresLiveQuote,
  resolveOptionBlockMessage,
  safeImageUrl,
} from '@/utils/games'

export interface UseGameOptionPickerOptions {
  providerId: () => string | null
  canQuote: () => boolean
  onUnauthorized: () => void
  onForbidden?: () => void
}

/**
 * 商店页多购买项发现、URL 解析直达与按收礼人库实时试算状态管理。
 */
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
    if (!optionKey) return null
    return `${providerId ?? ''}:${optionKey}`
  }

  const expectedQuoteKey = computed(() =>
    buildQuoteKey(options.providerId(), selectedOptionKey.value),
  )

  /** 仅返回与当前服务账号 + 选中购买项精确匹配的报价，避免切换后串台。 */
  const quote = computed<GameGiftQuote | null>(() => {
    if (!rawQuote.value || !expectedQuoteKey.value) return null
    return quoteKey.value === expectedQuoteKey.value ? rawQuote.value : null
  })

  onBeforeUnmount(() => {
    disposed = true
    pageSequence += 1
    quoteSequence += 1
  })

  const allOptions = computed<GamePurchaseOption[]>(() => {
    const page = activeStorePage.value
    if (!page) return []
    return [
      ...page.groups.editions,
      ...page.groups.bundles,
      ...page.groups.dlcs,
    ]
  })

  const selectedOption = computed<GamePurchaseOption | null>(() => {
    if (!selectedOptionKey.value) return null
    return (
      allOptions.value.find((item) => item.option_key === selectedOptionKey.value) ?? null
    )
  })

  const isInOptionsView = computed(() => Boolean(activeStorePage.value))

  /** 当前有效展示价：若已有针对当前选项的有效试算价，优先用试算价。 */
  const effectivePrice = computed<GamePrice | null>(() => {
    if (quote.value?.giftable && quote.value.price) {
      return quote.value.price
    }
    return selectedOption.value?.price ?? null
  })

  /** 当前选中项的综合余额/可赠阻断原因（空串表示可继续）。 */
  const optionBlockMessage = computed(() =>
    resolveOptionBlockMessage(selectedOption.value, quote.value),
  )

  const isOptionBlocked = computed(() => Boolean(optionBlockMessage.value))

  function clearQuote(): void {
    quoteSequence += 1
    rawQuote.value = null
    quoteKey.value = null
    quoteStatus.value = 'idle'
    quoteError.value = ''
  }

  function pickDefaultOption(
    page: GameStorePageOptions,
    preferredKey?: string | null,
  ): GamePurchaseOption | null {
    const list = [
      ...page.groups.editions,
      ...page.groups.bundles,
      ...page.groups.dlcs,
    ]
    if (preferredKey) {
      const matched = list.find((item) => item.option_key === preferredKey)
      if (matched) return matched
    }
    const presetKey = page.preselected_option_key || page.default_option_key
    if (presetKey) {
      const matched = list.find((item) => item.option_key === presetKey)
      if (matched) return matched
    }
    return list[0] ?? null
  }

  async function runQuote(
    targetOption?: GamePurchaseOption | null,
    refresh = false,
  ): Promise<GameGiftQuote | null> {
    const option = targetOption ?? selectedOption.value
    const token = auth.session?.accessToken
    if (!option || !token) return null
    const providerSteamId = options.providerId()
    const targetKey = buildQuoteKey(providerSteamId, option.option_key)
    if (!option.is_giftable) {
      const blocked = createBlockedQuote(option)
      rawQuote.value = blocked
      quoteKey.value = targetKey
      quoteStatus.value = 'ready'
      quoteError.value = ''
      return blocked
    }

    const mySequence = ++quoteSequence
    quoteStatus.value = 'loading'
    quoteError.value = ''

    try {
      const result = await quoteGameOption(token, {
        itemType: option.item_type,
        packageId: option.package_id,
        bundleId: option.bundle_id,
        appId: activeStorePage.value?.app_id ?? option.parent_app_id ?? option.target_app_id,
        targetAppId: option.target_app_id,
        optionName: option.name,
        listPriceCents: option.price?.final_cents ?? null,
        providerSteamId,
        refresh,
      })
      if (disposed || mySequence !== quoteSequence) return null
      rawQuote.value = result
      quoteKey.value = targetKey
      quoteStatus.value = 'ready'
      return result
    } catch (caught) {
      if (disposed || mySequence !== quoteSequence) return null
      if (caught instanceof ApiError && caught.status === 401) {
        quoteStatus.value = 'idle'
        options.onUnauthorized()
        return null
      }
      if (caught instanceof ApiError && caught.status === 403) {
        quoteStatus.value = 'idle'
        options.onForbidden?.()
        return null
      }
      quoteError.value =
        caught instanceof ApiError ? caught.message : '核算实时价格失败，请稍后重试。'
      quoteStatus.value = 'error'
      return null
    }
  }

  /** 确保当前选中项具备未过期且与当前服务账号匹配的权威报价（单一报价事实来源）。 */
  function ensureFreshQuote(forceRefresh = false): Promise<GameGiftQuote | null> {
    const option = selectedOption.value
    if (!option) return Promise.resolve(null)
    if (!forceRefresh && quoteStatus.value === 'ready' && isQuoteFresh(quote.value)) {
      return Promise.resolve(quote.value)
    }
    return runQuote(option, forceRefresh)
  }

  function applyLoadedPage(
    page: GameStorePageOptions,
    {
      fromUrl,
      preserveKey,
      coverUrl,
    }: { fromUrl: boolean; preserveKey?: string | null; coverUrl?: string | null },
  ): void {
    resolvedFromUrl.value = fromUrl
    activeStorePage.value = page
    if (coverUrl !== undefined) {
      activeCoverUrl.value = safeImageUrl(coverUrl) || null
    }
    storePageStatus.value = 'ready'
    storePageError.value = ''

    const chosen = pickDefaultOption(page, preserveKey)
    selectedOptionKey.value = chosen?.option_key ?? null
    clearQuote()

    if (chosen && optionRequiresLiveQuote(chosen) && options.canQuote()) {
      void runQuote(chosen, false)
    }
  }

  async function inspectGame(game: GameSummary): Promise<GameStorePageOptions | null> {
    const token = auth.session?.accessToken ?? null

    const mySequence = ++pageSequence
    inspectingAppId.value = game.app_id
    storePageStatus.value = 'loading'
    storePageError.value = ''
    lastResolvedInput.value = null

    try {
      const page = await fetchGameOptions(token, game.app_id, options.providerId())
      if (disposed || mySequence !== pageSequence) return null
      inspectingAppId.value = null
      applyLoadedPage(page, { fromUrl: false, coverUrl: game.image_url ?? null })
      return page
    } catch (caught) {
      if (disposed || mySequence !== pageSequence) return null
      inspectingAppId.value = null
      if (caught instanceof ApiError && caught.status === 401) {
        storePageStatus.value = 'idle'
        options.onUnauthorized()
        return null
      }
      if (caught instanceof ApiError && caught.status === 403) {
        storePageStatus.value = 'idle'
        options.onForbidden?.()
        return null
      }
      storePageError.value =
        caught instanceof ApiError ? caught.message : '读取游戏购买选项失败，请稍后重试。'
      storePageStatus.value = 'error'
      return null
    }
  }

  async function resolveUrl(input: string): Promise<GameStorePageOptions | null> {
    const token = auth.session?.accessToken ?? null
    const trimmed = input.trim()
    if (!trimmed) return null

    const mySequence = ++pageSequence
    inspectingAppId.value = null
    storePageStatus.value = 'loading'
    storePageError.value = ''
    lastResolvedInput.value = trimmed

    try {
      const page = await resolveStoreInput(token, trimmed, options.providerId())
      if (disposed || mySequence !== pageSequence) return null
      applyLoadedPage(page, { fromUrl: true, coverUrl: null })
      return page
    } catch (caught) {
      if (disposed || mySequence !== pageSequence) return null
      if (caught instanceof ApiError && caught.status === 401) {
        storePageStatus.value = 'idle'
        options.onUnauthorized()
        return null
      }
      if (caught instanceof ApiError && caught.status === 403) {
        storePageStatus.value = 'idle'
        options.onForbidden?.()
        return null
      }
      storePageError.value =
        caught instanceof ApiError ? caught.message : '解析商店链接失败，请检查链接格式。'
      storePageStatus.value = 'error'
      return null
    }
  }

  function selectOption(option: GamePurchaseOption): void {
    if (selectedOptionKey.value === option.option_key) {
      if (optionRequiresLiveQuote(option) && options.canQuote() && quoteStatus.value === 'error') {
        void runQuote(option, true)
      }
      return
    }
    selectedOptionKey.value = option.option_key
    clearQuote()
    if (optionRequiresLiveQuote(option) && options.canQuote()) {
      void runQuote(option, false)
    }
  }

  /** 服务账号变更时，立即作废旧账号报价，静默刷新当前商店页各选项的余额状态，并重算绑定试算。 */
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
      const updated =
        wasFromUrl && resolvedInput
          ? await resolveStoreInput(token, resolvedInput, options.providerId())
          : current.app_id > 0
            ? await fetchGameOptions(token, current.app_id, options.providerId())
            : null
      if (!updated || disposed || mySequence !== pageSequence) return
      applyLoadedPage(updated, { fromUrl: wasFromUrl, preserveKey: keepKey })
    } catch (caught) {
      if (disposed || mySequence !== pageSequence) return
      if (caught instanceof ApiError && caught.status === 401) {
        options.onUnauthorized()
      }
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

  function reset(): void {
    exitOptionsView()
  }

  return {
    activeStorePage,
    activeCoverUrl,
    storePageStatus,
    storePageError,
    inspectingAppId,
    isInOptionsView,
    allOptions,
    selectedOptionKey,
    selectedOption,
    quote,
    quoteStatus,
    quoteError,
    effectivePrice,
    optionBlockMessage,
    isOptionBlocked,
    inspectGame,
    resolveUrl,
    selectOption,
    runQuote,
    ensureFreshQuote,
    clearQuote,
    refreshForProvider,
    exitOptionsView,
    reset,
  }
}
