import type { SteamAccount } from '@/types/steam'

import { apiRequest } from './http'

export interface LoginResponse {
  access_token: string
  token_type: 'bearer'
  expires_at: string
}

export interface AuthConfigResponse {
  email_verification_required: boolean
  code_length: number
  code_ttl_seconds: number
  cooldown_seconds: number
}

export interface EmailCodeResponse {
  email: string
  expires_in_seconds: number
  cooldown_seconds: number
}

export interface RegisterPayload {
  username: string
  password: string
  email?: string
  verification_code?: string
}

export interface UserResponse {
  id: number
  username: string
  email?: string | null
  email_verified_at?: string | null
  /** 后端 /auth/me 顺带返回已绑定的 Steam 账号，避免冷启动再串行查一次 /steam/binding。 */
  steam_account?: SteamAccount | null
}

const AUTH_CONFIG_TTL_MS = 60_000
let cachedAuthConfig: { value: AuthConfigResponse; expiresAt: number } | null = null
let inflightAuthConfig: Promise<AuthConfigResponse> | null = null

export function getAuthConfig(): Promise<AuthConfigResponse> {
  if (cachedAuthConfig && Date.now() < cachedAuthConfig.expiresAt) {
    return Promise.resolve(cachedAuthConfig.value)
  }
  if (inflightAuthConfig) {
    return inflightAuthConfig
  }
  const task = apiRequest<AuthConfigResponse>('/auth/config')
    .then((data) => {
      cachedAuthConfig = { value: data, expiresAt: Date.now() + AUTH_CONFIG_TTL_MS }
      return data
    })
    .finally(() => {
      if (inflightAuthConfig === task) inflightAuthConfig = null
    })
  inflightAuthConfig = task
  return task
}

export function sendRegisterEmailCode(email: string): Promise<EmailCodeResponse> {
  return apiRequest<EmailCodeResponse>('/auth/register/email-code', {
    method: 'POST',
    body: { email },
  })
}

export function login(username: string, password: string): Promise<LoginResponse> {
  return apiRequest<LoginResponse>('/auth/login', {
    method: 'POST',
    body: { username, password },
  })
}

export function register(payload: RegisterPayload): Promise<UserResponse> {
  const body: RegisterPayload = {
    username: payload.username,
    password: payload.password,
  }
  if (payload.email !== undefined) {
    body.email = payload.email
  }
  if (payload.verification_code !== undefined) {
    body.verification_code = payload.verification_code
  }
  return apiRequest<UserResponse>('/auth/register', {
    method: 'POST',
    body,
  })
}

export function me(token: string): Promise<UserResponse> {
  return apiRequest<UserResponse>('/auth/me', { token })
}

export function logout(token: string): Promise<void> {
  return apiRequest<void>('/auth/logout', { method: 'POST', token })
}
