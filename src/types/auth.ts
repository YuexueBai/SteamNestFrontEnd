export type AuthTab = 'login' | 'register'
export type RegisterStep = 'credentials' | 'email'

export interface AuthSession {
  accessToken: string
  username: string
  /** 后端返回的 ISO 8601 时间，原样保存 */
  expiresAt: string
}

export interface Credentials {
  username: string
  password: string
}
