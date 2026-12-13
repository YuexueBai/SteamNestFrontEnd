export type AuthTab = 'login' | 'register'
export type RegisterStep = 'credentials' | 'email'

export interface AuthSession {
  accessToken: string
  username: string
  /** 后端返回的 ISO 8601 时间，原样保存 */
  expiresAt: string
  /** 账号已验证邮箱（由 GET /auth/me 回填，存量老用户可能为 null） */
  email?: string | null
  emailVerifiedAt?: string | null
}
