import { apiRequest } from './http'

import type { GameDetail, GameList, GameSummary } from '@/types/games'
import type { GiftEligibility } from '@/types/gifts'

interface RawGameList {
  games?: GameSummary[]
  total?: number
  page?: number
  page_size?: number
  source?: string
}

/** 推荐接口可能不带分页字段；统一补齐，组件不必区分两个来源。 */
function normalizeList(data: RawGameList, page: number, pageSize: number): GameList {
  const games = Array.isArray(data.games) ? data.games : []
  return {
    games,
    total: Number(data.total ?? games.length) || 0,
    page: Number(data.page ?? page) || page,
    page_size: Number(data.page_size ?? pageSize) || pageSize,
    source: data.source === 'catalog' ? 'catalog' : 'steam',
  }
}

export async function fetchFeaturedGames(token: string): Promise<GameList> {
  const data = await apiRequest<RawGameList>('/steam/games/featured', { token })
  return normalizeList(data, 1, data.page_size ?? 20)
}

export async function fetchGameList(
  token: string,
  params: { query?: string; page: number; pageSize: number },
): Promise<GameList> {
  const search = new URLSearchParams()
  const query = params.query?.trim() ?? ''
  if (query) search.set('query', query)
  search.set('page', String(params.page))
  search.set('page_size', String(params.pageSize))

  const data = await apiRequest<RawGameList>(`/steam/games?${search.toString()}`, { token })
  return normalizeList(data, params.page, params.pageSize)
}

export function fetchGameDetail(token: string, appId: number): Promise<GameDetail> {
  return apiRequest<GameDetail>(`/steam/games/${appId}`, { token })
}

/** 赠送资格：refresh=true 时忽略后端缓存重新检查。 */
export function fetchGiftEligibility(
  token: string,
  refresh = false,
): Promise<GiftEligibility> {
  return apiRequest<GiftEligibility>(
    `/steam/gift-eligibility?refresh=${refresh ? 'true' : 'false'}`,
    { token },
  )
}
