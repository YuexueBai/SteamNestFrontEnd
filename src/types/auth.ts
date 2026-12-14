export type AuthTab = 'login' | 'register'
export type RegisterStep = 'credentials' | 'email'
export interface AuthSession {
  accessToken: string; username: string; expiresAt: string
  email?: string | null; emailVerifiedAt?: string | null
}