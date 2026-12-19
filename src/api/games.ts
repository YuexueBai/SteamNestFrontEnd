import { apiRequest } from './http'

import type { GameGiftQuote, GameList, GamePricing, GameStorePageOptions, GameSummary, PurchaseItemType } from '@/types/games'
import type { GiftEligibility, GiftProvider } from '@/types/gifts'

interface RawGameList {
  games?: GameSummary[]
  total?: number
  source?: string
}
function normalizeList(data: RawGameList): GameList {
  const games = Array.isArray(data.games) ? data.games : []
  return { games, total: Number(data.total ?? games.length) || 0, source: 'steam' }
}
export function buildProviderQuery(providerId?: string | null): URLSearchParams {
  const params = new URLSearchParams()
  if (providerId) params.set('provider_steam_id', providerId)
  return params
}
export interface GameOptionTargetPayload {
  itemType?: PurchaseItemType
  packageId?: number | null
  bundleId?: number | null
  appId?: number | null
  targetAppId?: number | null
  optionName?: string | null
  providerSteamId?: string | null
  ownedSnapshotId?: string | null
}
/** 统一把前端 camelCase 购买项参数转为后端 snake_case 请求体。 */
export function toGameOptionBody(
  payload: GameOptionTargetPayload,
  options: { requireNonNegativeAppId?: boolean } = {},
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    item_type: payload.itemType ?? (payload.bundleId ? 'bundle' : 'package'),
  }
  if (payload.appId != null && (!options.requireNonNegativeAppId || payload.appId >= 0)) body.app_id = payload.appId
  if (payload.packageId) body.package_id = payload.packageId
  if (payload.bundleId) body.bundle_id = payload.bundleId
  if (payload.targetAppId) body.target_app_id = payload.targetAppId
  if (payload.optionName) body.option_name = payload.optionName
  if (payload.providerSteamId) body.provider_steam_id = payload.providerSteamId
  if (payload.ownedSnapshotId) body.owned_snapshot_id = payload.ownedSnapshotId
  return body
}
export function fetchGamePricing(): Promise<GamePricing> {
  return apiRequest<GamePricing>('/steam/games/pricing')
}
export async function fetchFeaturedGames(token?: string | null, providerId?: string | null): Promise<GameList> {
  const params = buildProviderQuery(providerId)
  const suffix = params.toString() ? `?${params.toString()}` : ''
  return normalizeList(await apiRequest<RawGameList>(`/steam/games/featured${suffix}`, { token: token ?? null }))
}
export async function searchGames(
  token: string | null | undefined,
  params: { query: string; providerId?: string | null },
): Promise<GameList> {
  const search = buildProviderQuery(params.providerId)
  const query = params.query.trim()
  if (query) search.set('query', query)
  return normalizeList(await apiRequest<RawGameList>(`/steam/games?${search.toString()}`, { token: token ?? null }))
}
export interface FetchGameOptionsConfig { progressive?: boolean; retry?: boolean; signal?: AbortSignal }
/** 读取单个 Steam 商店页的全部可购项（游戏版本 / 捆绑包 / DLC）。 */
export function fetchGameOptions(
  token: string | null | undefined, appId: number, providerId?: string | null, config: FetchGameOptionsConfig = {},
): Promise<GameStorePageOptions> {
  const params = buildProviderQuery(providerId)
  if (config.progressive) params.set('progressive', '1')
  if (config.retry) params.set('retry', '1')
  const suffix = params.toString() ? `?${params.toString()}` : ''
  return apiRequest<GameStorePageOptions>(`/steam/games/${appId}/options${suffix}`, {
    token: token ?? null,
    signal: config.signal,
  })
}
/** 解析 Steam 商店链接（/app/、/sub/、/bundle/）并返回该页可购项。 */
export function resolveStoreInput(
  token: string | null | undefined, input: string, providerId?: string | null, config: FetchGameOptionsConfig = {},
): Promise<GameStorePageOptions> {
  return apiRequest<GameStorePageOptions>('/steam/games/resolve', {
    method: 'POST',
    token: token ?? null,
    body: {
      input: input.trim(),
      ...(providerId ? { provider_steam_id: providerId } : {}),
      ...(config.progressive ? { progressive: true } : {}),
    },
    signal: config.signal,
  })
}
export interface QuoteGameOptionPayload {
  itemType: PurchaseItemType
  packageId?: number | null
  bundleId?: number | null
  appId?: number | null
  targetAppId?: number | null
  optionName?: string | null
  listPriceCents?: number | null
  providerSteamId?: string | null
  refresh?: boolean
  ownedSnapshotId?: string | null
}
/** 按收礼账号实时试算权威价格（CTS 按库扣减）并预检本体/拥有状态。 */
export function quoteGameOption(token: string, payload: QuoteGameOptionPayload): Promise<GameGiftQuote> {
  const body = toGameOptionBody(payload)
  if (payload.listPriceCents != null) body.list_price_cents = payload.listPriceCents
  body.refresh = Boolean(payload.refresh)
  return apiRequest<GameGiftQuote>('/steam/games/quote', { method: 'POST', token, body })
}
/** 可选的赠送服务账号及余额（已登录且已绑定时附带好友资格，未登录时不查好友）。 */
export function fetchGiftProviders(token?: string | null): Promise<GiftProvider[]> {
  return apiRequest<GiftProvider[]>('/steam/gift-providers', { token: token ?? null })
}
/** 赠送资格：refresh=true 时忽略后端缓存重新检查；providerId 指定服务账号。 */
export function fetchGiftEligibility(token: string, refresh = false, providerId?: string | null): Promise<GiftEligibility> {
  const params = buildProviderQuery(providerId)
  params.set('refresh', refresh ? 'true' : 'false')
  return apiRequest<GiftEligibility>(`/steam/gift-eligibility?${params.toString()}`, { token })
}