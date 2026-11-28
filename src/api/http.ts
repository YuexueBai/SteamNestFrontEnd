/**
 * 统一的 fetch 封装：API base、认证头、错误归一化。
 *
 * 开发环境由 Vite 的 server.proxy 把 /auth 代理到 127.0.0.1:8000，
 * 因此默认 API_BASE 为空，与生产同源部署保持一致。
 */
const API_BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/+$/, '')

export class ApiError extends Error {
  readonly status: number
  readonly payload: unknown

  constructor(message: string, status: number, payload: unknown = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.payload = payload
  }
}

/** 后端 detail 字符串 → 中文文案；未收录的英文 detail 不直接展示。 */
const BACKEND_MESSAGES: Record<string, string> = {
  'Username already exists': '用户名已存在，请更换一个。',
  'Incorrect username or password': '用户名或密码错误。',
  'Invalid or expired authentication token': '登录状态已失效，请重新登录。',

  // 社区荣誉（需求 10）
  'Bind a Steam account first': '请先绑定 Steam 账号。',
  'Steam profile must be public to receive community awards':
    '收礼的 Steam 资料必须设为公开，且 Steam 社区资料可见性为公开。',
  'Steam profile was not found': '未找到该 Steam 资料，请检查绑定账号是否正确。',
  'This Steam profile has already received all available community awards':
    '当前 Steam 账号已获得全部可赠送的社区奖励。',
  'Some selected community awards are no longer available':
    '部分所选社区奖励已不可赠送，请重新查询后再下单。',
  'You already have an unfinished community award order':
    '已有未完成的社区奖励订单，请先完成、取消或等待超时。',
  'Select at least one community award': '请至少选择一个社区奖励。',
  'Steam points are unavailable for all service accounts':
    '暂时无法读取任何服务账号的 Steam 点数，请检查 Cookie 或稍后重试。',
  'Steam points are unavailable for the selected service account':
    '暂时无法读取该服务账号的 Steam 点数。',
  'The selected service account does not have enough Steam points':
    '所选服务账号的可用 Steam 点数不足。',
  'The selected service account is not enabled': '所选服务账号不在启用列表中。',
  'The service account used by this order is no longer enabled':
    '该订单使用的服务账号已不在启用列表中，无法继续交付。',
  'The target Steam account cannot be its own service account':
    '收礼账号不能同时作为服务账号，请选择其它服务账号。',
  'Steam award provider accounts are not configured': '服务器未配置社区奖励服务账号。',
  'Unable to read community awards from the service accounts':
    '暂时无法从服务账号读取社区奖励配置，请稍后重试。',
  'The service account cookie is invalid or expired':
    '服务账号 Cookie 已失效，请更新服务器上的奖励账号配置。',
  'Steam service cookie is invalid or expired; update the award account config':
    '服务账号 Cookie 已失效，请更新服务器上的奖励账号配置。',
  'Steam loyalty store is unavailable; try again later':
    'Steam 点数商店暂时不可用，请稍后重试。',
  'Unable to obtain the Steam loyalty token for the service account':
    '无法获取服务账号的 Steam Loyalty token，请检查 Cookie 是否有效。',
  'Payment must be confirmed by the payment provider':
    '当前为外部支付模式，请通过支付系统完成付款确认。',
  'Payment callback is not configured': '服务器未配置支付回调。',
  'Invalid payment callback secret': '支付回调密钥无效。',
  'Order not found': '订单不存在。',
  'Order is not awaiting payment': '订单当前状态不可支付或取消。',
  'Order has expired': '订单已超时，请重新下单。',
  'Order is not in a deliverable state': '订单当前状态不可重试交付。',
  'Order is not ready for community award delivery': '订单当前状态不可交付社区奖励。',

  // Steam 绑定（404 的 'Steam profile was not found' 仍沿用上面的荣誉页译文；
  // 绑定场景在 api/steam.ts 内按需重映射，不覆盖全局 key）
  'Invalid SteamID64': 'SteamID64 格式不正确，请检查输入。',
  'This account already has a bound Steam account':
    '当前账号已绑定 Steam，请先在账号中心解绑。',
  'This Steam account is already bound to another account':
    '该 Steam 账号已绑定到其他站点账号。',
  'Steam account binding conflict': '绑定冲突，请刷新绑定状态后重试。',
  'Steam Web API is not configured; cannot verify the Steam account':
    '服务器未配置 Steam Web API，暂时无法校验账号。',
  'Steam Web API rejected the account lookup; check STEAM_API_KEY':
    'Steam Web API 拒绝了查询，请联系管理员检查 API Key。',
  'Unable to verify the Steam account with Steam right now; try again later':
    '暂时无法向 Steam 校验账号，请稍后重试。',

  // 游戏赠送：功能开关、资格、下单与库存礼物
  'Feature is disabled: game_shop': '游戏出售服务暂未开放。',
  'The service account has not added this Steam account as a friend':
    '服务账号尚未添加当前 Steam 账号为好友，请先通过好友请求建立好友关系。',
  'The service account friendship is too recent to send gifts (requires N days)':
    '服务账号与当前账号成为好友未满 N 天，暂时无法下单赠送。',
  'Unable to confirm when the service account became friends with this Steam account':
    '无法确认服务账号与当前 Steam 账号成为好友的时间，暂时无法赠送。',
  'Gift eligibility check failed': '赠送资格检查失败，请稍后重试。',
  'No gift copy of this game is available in the service account inventory':
    '服务账号库存中没有该游戏的礼物副本，暂时无法下单。',
  'The game is free or has no purchasable price in the configured store region':
    '该游戏免费或当前商店地区不可购买，无法下单。',
  'Only Steam games can be purchased with this flow': '该条目不是可购买的游戏，无法下单。',
  'Steam game details are not available for this app':
    '未获取到该游戏的信息，可能已下架或当前地区不可用。',
  'Steam service store session is not configured (STEAM_SERVICE_STORE_SESSION_ID / STEAM_SERVICE_STORE_LOGIN_SECURE or STEAM_SERVICE_COOKIE)':
    '服务器未配置服务账号的 Steam 商店会话，无法赠送游戏。',
  'Steam service store session is invalid or expired; update STEAM_SERVICE_STORE_SESSION_ID / STEAM_SERVICE_STORE_LOGIN_SECURE or STEAM_SERVICE_COOKIE':
    '服务账号的 Steam 商店会话已失效，请更新服务器配置。',
  'Steam service store session does not belong to the service account':
    '服务器上的 Steam 商店会话不属于服务账号。',
  'Order is not ready for gifting': '订单尚未支付，无法赠送。',
  'The bound Steam account changed; the gift cannot be delivered':
    '绑定账号已变更，无法继续赠送该订单，请联系管理员处理。',
  'Steam requires a longer friendship before this gift can be sent':
    'Steam 判定好友时长不足，暂时无法赠送；已支付订单会保留，可等待条件满足后重试或退款。',
  'Steam rejected the gift request': 'Steam 拒绝了本次赠送请求，请检查礼物 ID 与好友关系。',
  'Steam did not confirm the gift was sent': 'Steam 未确认赠送成功，请稍后到 Steam 库存中核对。',
  'Recipient is not in the Steam friend list': '收礼人不在该 Steam 账号的好友列表中。',
  'Cannot send a gift to yourself': '不能给自己赠送游戏。',
  'Steam inventory is not accessible; it may be private':
    '无法读取 Steam 礼物库存：请将 Steam 库存设为公开。',
  'Steam store session is not configured': '服务器未配置 Steam 商店会话，无法赠送游戏。',
  'Steam store session is not configured (STEAM_STORE_SESSION_ID / STEAM_STORE_LOGIN_SECURE)':
    '服务器未配置 Steam 商店会话，无法赠送游戏。',
  'Steam store session is invalid or expired; update STEAM_STORE_SESSION_ID / STEAM_STORE_LOGIN_SECURE':
    'Steam 商店会话已失效，请更新服务器配置。',
  'Steam store session does not belong to the bound Steam account':
    '服务器上的 Steam 商店会话不属于当前绑定账号。',
  'STEAM_API_KEY is not configured': '服务器未配置 Steam Web API Key，暂时无法获取好友列表。',
  'Steam friend list is not accessible; check STEAM_API_KEY or make the profile and friend list public':
    '无法获取 Steam 好友列表：请检查 API Key，并将个人资料与好友列表设为公开。',

  // 服务账号好友请求
  'Steam service account SteamID64 is not configured; set STEAM_SERVICE_STEAM_ID or include steamLoginSecure in the cookie':
    '服务器未配置服务账号 SteamID64，无法发送好友请求。',
  'Steam service cookie is missing sessionid; cannot send friend requests':
    '服务账号 Cookie 缺少 sessionid，无法发送好友请求。',
  'Steam service cookie is invalid or expired; update STEAM_SERVICE_COOKIE':
    '服务账号 Cookie 已失效，请更新 STEAM_SERVICE_COOKIE。',
  'Steam rate limited the friend request; try again later':
    '好友请求过于频繁，请稍后重试。',
  'Steam service account friend list is full': '服务账号好友位已满，暂时无法添加。',
  'Steam says this account is already a friend': '该账号已经是服务账号好友。',
  'No pending friend request': '没有待处理的好友请求。',
  'Unable to verify the service friend list; try again later':
    '暂时无法核对服务账号好友列表，请稍后重试。',
  'Unable to save the friend request state': '保存好友请求状态失败，请稍后重试。',
}

/** 422 detail[].loc → 中文文案。 */
const FIELD_MESSAGES: Record<string, string> = {
  username: '用户名需为 3-32 位字母、数字、下划线、点或短横线。',
  password: '密码长度需为 8-128 位。',
}

function readDetail(payload: unknown): unknown {
  if (payload && typeof payload === 'object' && 'detail' in payload) {
    return (payload as { detail?: unknown }).detail
  }
  return undefined
}

function detailLocation(item: unknown): string {
  if (!item || typeof item !== 'object') return ''
  const loc = (item as { loc?: unknown }).loc
  if (!Array.isArray(loc) || loc.length === 0) return ''
  return String(loc[loc.length - 1])
}

function describeValidationItem(item: unknown): string | null {
  const field = detailLocation(item)
  return FIELD_MESSAGES[field] ?? null
}

/** 从 422 响应里提取出错的字段名，供组件标红。 */
export function validationFields(payload: unknown): string[] {
  const detail = readDetail(payload)
  if (!Array.isArray(detail)) return []
  const fields = detail
    .map(detailLocation)
    .filter((field) => field.length > 0)
  return [...new Set(fields)]
}

const NETWORK_MESSAGE = '无法连接到服务器，请确认后端服务已启动。'

function describeError(payload: unknown, status: number): string {
  const detail = readDetail(payload)

  // 已收录的后端 detail 优先，包括 503 这类有明确原因的失败。
  if (typeof detail === 'string') {
    const mapped = BACKEND_MESSAGES[detail]
    if (mapped) return mapped
  }

  // Vite dev proxy / Nginx 在上游不可达时返回 502/503/504（非 JSON），按网络不可达处理。
  if ((status === 502 || status === 503 || status === 504) && payload === null) {
    return NETWORK_MESSAGE
  }

  if (status >= 500) {
    return '服务器暂时不可用，请稍后重试。'
  }

  if (typeof detail === 'string') {
    return `请求失败（HTTP ${status}）。`
  }

  if (Array.isArray(detail)) {
    const messages = [...new Set(detail.map(describeValidationItem))]
      .filter((message): message is string => message !== null)
    if (messages.length > 0) {
      return messages.join(' ')
    }
  }

  return `请求失败（HTTP ${status}）。`
}

/** 把后端 detail 字符串翻成中文；未知英文 detail 返回 null，由调用方兜底。 */
export function backendMessage(detail: string): string | null {
  return BACKEND_MESSAGES[detail] ?? null
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  token?: string | null
  signal?: AbortSignal
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`
  }

  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error
    }
    throw new ApiError(NETWORK_MESSAGE, 0)
  }

  if (response.status === 204) {
    return undefined as T
  }

  const contentType = response.headers.get('content-type') ?? ''
  const payload: unknown = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : null

  if (!response.ok) {
    throw new ApiError(describeError(payload, response.status), response.status, payload)
  }

  return payload as T
}
