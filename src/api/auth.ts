import { apiRequest } from './http'

export interface LoginResponse {
  access_token: string
  token_type: 'bearer'
  expires_at: string
}

export interface UserResponse {
  id: number
  username: string
}

export function login(username: string, password: string): Promise<LoginResponse> {
  return apiRequest<LoginResponse>('/auth/login', {
    method: 'POST',
    body: { username, password },
  })
}

export function register(username: string, password: string): Promise<UserResponse> {
  return apiRequest<UserResponse>('/auth/register', {
    method: 'POST',
    body: { username, password },
  })
}

export function me(token: string): Promise<UserResponse> {
  return apiRequest<UserResponse>('/auth/me', { token })
}

export function logout(token: string): Promise<void> {
  return apiRequest<void>('/auth/logout', { method: 'POST', token })
}
