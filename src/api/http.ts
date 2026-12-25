import { FIELD_MESSAGES, formatStructuredError, NETWORK_MESSAGE, translatePersistedError } from './errorMessages'

/**
 * 统一 fetch 封装：API base、认证头、结构化错误归一化与全局 401 钩子。
 * 开发由 Vite proxy 转发 /auth、/steam、/features，生产同源部署，默认 API_BASE 为空。
 */
const API_BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/+$/, '')
export class ApiError extends Error {
  readonly status: number
  readonly payload: unknown
  readonly code: string | null
  readonly params: Record<string, unknown> | null
  constructor(message: string, status: number, payload: unknown = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.payload = payload
    this.code = apiErrorCode(payload)
    this.params = apiErrorParams(payload)
  }
}
/** 判断未知异常是否为 401 未鉴权 ApiError。 */
export function isUnauthorizedError(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status === 401
}
function readDetail(payload: unknown): unknown {
  return payload && typeof payload === 'object' && 'detail' in payload
    ? (payload as { detail?: unknown }).detail
    : undefined
}
/** 提取后端响应中的字符串 detail 字段；非字符串返回空串。 */
export function readErrorDetail(payload: unknown): string {
  const detail = readDetail(payload)
  return typeof detail === 'string' ? detail : ''
}
/** 读取后端 AppError 返回的结构化错误码。 */
export function apiErrorCode(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object' || !('code' in payload)) return null
  const code = (payload as { code?: unknown }).code
  return typeof code === 'string' && code.length > 0 ? code : null
}
/** 读取后端 AppError 返回的结构化错误参数。 */
export function apiErrorParams(payload: unknown): Record<string, unknown> | null {
  if (!payload || typeof payload !== 'object' || !('params' in payload)) return null
  const params = (payload as { params?: unknown }).params
  return params && typeof params === 'object' && !Array.isArray(params) ? (params as Record<string, unknown>) : null
}
function detailLocation(item: unknown): string {
  if (!item || typeof item !== 'object') return ''
  const loc = (item as { loc?: unknown }).loc
  return Array.isArray(loc) && loc.length > 0 ? String(loc[loc.length - 1]) : ''
}
/** 从 422 响应里提取出错的字段名，供组件标红。 */
export function validationFields(payload: unknown): string[] {
  const detail = readDetail(payload)
  if (!Array.isArray(detail)) return []
  return [...new Set(detail.map(detailLocation).filter((field) => field.length > 0))]
}
function describeError(payload: unknown, status: number): string {
  const structured = formatStructuredError(apiErrorCode(payload), apiErrorParams(payload))
  if (structured) return structured
  const detail = readDetail(payload)
  if (typeof detail === 'string') {
    const persisted = translatePersistedError(detail)
    if (persisted) return persisted
  }
  // Vite dev proxy / Nginx 在上游不可达时返回 502/503/504（非 JSON），按网络不可达处理。
  if ((status === 502 || status === 503 || status === 504) && payload === null) return NETWORK_MESSAGE
  if (status === 401) return '登录状态已失效，请重新登录。'
  if (status === 429) return '操作过于频繁，请稍后再试。'
  if (status >= 500) return '服务器暂时不可用，请稍后重试。'
  if (Array.isArray(detail)) {
    const messages = [...new Set(detail.map(detailLocation))].map((field) => FIELD_MESSAGES[field] ?? null)
      .filter((message): message is string => message !== null)
    if (messages.length > 0) return messages.join(' ')
  }
  return `请求失败（HTTP ${status}）。`
}
/** 把历史落库订单的英文 error 文案翻成中文；未知英文 detail 返回 null。 */
export function backendMessage(detail: string): string | null {
  return translatePersistedError(detail)
}
let tokenProvider: (() => string | null) | null = null
let unauthorizedHandler: ((token: string) => void) | null = null
/** 配置全局 Token 读取器与 401 统一失效钩子；显式传入 options.token 时仍优先使用参数值。 */
export function configureHttp(config: { getToken?: () => string | null; onUnauthorized?: (token: string) => void }): void {
  if ('getToken' in config) tokenProvider = config.getToken ?? null
  if ('onUnauthorized' in config) unauthorizedHandler = config.onUnauthorized ?? null
}
interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  token?: string | null
  signal?: AbortSignal
}
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  const authToken = options.token !== undefined ? options.token : (tokenProvider?.() ?? null)
  if (authToken) headers.Authorization = `Bearer ${authToken}`
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError(NETWORK_MESSAGE, 0)
  }
  if (response.status === 204) return undefined as T
  const contentType = response.headers.get('content-type') ?? ''
  const payload: unknown = contentType.includes('application/json') ? await response.json().catch(() => null) : null
  if (!response.ok) {
    if (response.status === 401 && authToken) unauthorizedHandler?.(authToken)
    throw new ApiError(describeError(payload, response.status), response.status, payload)
  }
  return payload as T
}