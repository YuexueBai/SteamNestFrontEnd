import { apiRequest } from './http'

import type { GameDetail, GameList, GameSummary } from '@/types/games'
import type { GiftEligibility, GiftProvider } from '@/types/gifts'

interface RawGameList {
  games?: GameSummary[]
  total?: number
  source?: string
}

function normalizeList(data: RawGameList): GameList {
  const games = Array.isArray(data.games) ? data.games : []
  return {
    games,
    total: Number(data.total ?? games.length) || 0,
    source: 'steam',
  }
}

function providerParams(providerId?: string | null): URLSearchParams {
  const params = new URLSearchParams()
  if (providerId) params.set('provider_steam_id', providerId)
  return params
}

export async function fetchFeaturedGames(
  token: string,
  providerId?: string | null,
): Promise<GameList> {
  const params = providerParams(providerId)
  const suffix = params.toString() ? `?${params.toString()}` : ''
  const data = await apiRequest<RawGameList>(`/steam/games/featured${suffix}`, { token })
  return normalizeList(data)
}

export async function searchGames(
  token: string,
  params: { query: string; providerId?: string | null },
): Promise<GameList> {
  const search = providerParams(params.providerId)
  const query = params.query.trim()
  if (query) search.set('query', query)

  const data = await apiRequest<RawGameList>(`/steam/games?${search.toString()}`, { token })
  return normalizeList(data)
}

export function fetchGameDetail(
  token: string,
  appId: number,
  providerId?: string | null,
): Promise<GameDetail> {
  const params = providerParams(providerId)
  const suffix = params.toString() ? `?${params.toString()}` : ''
  return apiRequest<GameDetail>(`/steam/games/${appId}${suffix}`, { token })
}

/** 可选的赠送服务账号及各自的资格（缓存优先）。 */
export function fetchGiftProviders(token: string): Promise<GiftProvider[]> {
  return apiRequest<GiftProvider[]>('/steam/gift-providers', { token })
}

/** 赠送资格：refresh=true 时忽略后端缓存重新检查；providerId 指定服务账号。 */
export function fetchGiftEligibility(
  token: string,
  refresh = false,
  providerId?: string | null,
): Promise<GiftEligibility> {
  const params = new URLSearchParams({ refresh: refresh ? 'true' : 'false' })
  if (providerId) params.set('provider_steam_id', providerId)
  return apiRequest<GiftEligibility>(`/steam/gift-eligibility?${params.toString()}`, {
    token,
  })
}
