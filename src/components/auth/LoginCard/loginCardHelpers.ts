import { reactive, ref } from 'vue'

import { validationFields } from '@/api/http'

export type AuthFieldName = 'username' | 'password' | 'confirm' | 'email' | 'verificationCode'
export interface AuthFieldConfig<K extends string = AuthFieldName> {
  key: K
  id: string
  label: string
  placeholder: string
  autocomplete: string
  name: string
  type?: 'text' | 'email'
  password?: boolean
}
const USERNAME_PATTERN = /^[A-Za-z0-9_.-]+$/
const EMAIL_PATTERN = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/
const VALIDATION_FIELD_MAP: Record<string, AuthFieldName> = {
  username: 'username', password: 'password', confirm: 'confirm', email: 'email', verification_code: 'verificationCode',
}
const ID_SUFFIXES = {
  loginTab: 'tab-login', registerTab: 'tab-register', loginPanel: 'panel-login', registerPanel: 'panel-register',
  registerEmailTitle: 'register-email-title', alert: 'alert', loginUsername: 'login-username',
  loginPassword: 'login-password', registerUsername: 'register-username', registerPassword: 'register-password',
  registerConfirm: 'register-confirm', registerEmail: 'register-email', registerCode: 'register-code',
} as const
export type LoginIds = Record<keyof typeof ID_SUFFIXES, string>
export function createLoginIds(componentId: string): LoginIds {
  return Object.fromEntries(Object.entries(ID_SUFFIXES).map(([key, suffix]) => [key, `${componentId}-${suffix}`])) as LoginIds
}
export function buildAuthFieldConfigs(ids: LoginIds) {
  const loginFields: AuthFieldConfig<'username' | 'password'>[] = [
    { key: 'username', id: ids.loginUsername, label: '用户名', placeholder: '输入用户名', autocomplete: 'username', name: 'username' },
    { key: 'password', id: ids.loginPassword, label: '密码', placeholder: '输入密码', autocomplete: 'current-password', name: 'password', password: true },
  ]
  const registerFields: AuthFieldConfig<'username' | 'password' | 'confirm'>[] = [
    { key: 'username', id: ids.registerUsername, label: '用户名', placeholder: '3-32 位字母、数字、_ . -', autocomplete: 'username', name: 'username' },
    { key: 'password', id: ids.registerPassword, label: '密码', placeholder: '至少 8 位', autocomplete: 'new-password', name: 'password', password: true },
    { key: 'confirm', id: ids.registerConfirm, label: '确认密码', placeholder: '再输入一次', autocomplete: 'new-password', name: 'confirm', password: true },
  ]
  const emailFields: AuthFieldConfig<'email' | 'verificationCode'>[] = [
    { key: 'email', id: ids.registerEmail, label: '邮箱', placeholder: '输入常用邮箱', autocomplete: 'email', name: 'email', type: 'email' },
    { key: 'verificationCode', id: ids.registerCode, label: '验证码', placeholder: '输入验证码', autocomplete: 'one-time-code', name: 'verification_code' },
  ]
  return { loginFields, registerFields, emailFields }
}
export function validateUsername(raw: string): string | null {
  const value = raw.trim()
  if (!value) return '请输入用户名。'
  return value.length < 3 || value.length > 32 || !USERNAME_PATTERN.test(value)
    ? '用户名需为 3-32 位字母、数字、下划线、点或短横线。' : null
}
export function validatePassword(password: string): string | null {
  if (!password) return '请输入密码。'
  return password.length < 8 || password.length > 128 ? '密码长度需为 8-128 位。' : null
}
export function validateEmail(rawEmail: string): string | null {
  const value = rawEmail.trim().toLowerCase()
  if (!value) return '请输入邮箱地址。'
  return value.length > 255 || !EMAIL_PATTERN.test(value) ? '请输入有效的邮箱地址。' : null
}
export function validateVerificationCode(rawCode: string, expectedLength: number): string | null {
  const value = rawCode.trim()
  if (!value) return '请输入邮箱验证码。'
  return !/^\d+$/.test(value) || value.length !== expectedLength ? `请输入 ${expectedLength} 位数字验证码。` : null
}
export function fieldsFrom422(payload: unknown): AuthFieldName[] {
  return validationFields(payload).map((field) => VALIDATION_FIELD_MAP[field])
    .filter((field): field is AuthFieldName => Boolean(field))
}
export function resolveFocusKey(activeTab: 'login' | 'register', registerStep: 'credentials' | 'email', fieldName: AuthFieldName): AuthFieldName | null {
  if (activeTab === 'login') return fieldName === 'username' || fieldName === 'password' ? fieldName : null
  if (registerStep === 'email') return fieldName === 'verificationCode' ? 'verificationCode' : 'email'
  return fieldName === 'username' ? 'username' : fieldName === 'password' ? 'password' : 'confirm'
}
export function useEmailCooldown() {
  const cooldownUntilByEmail = reactive<Record<string, number>>({})
  const nowMs = ref(Date.now())
  let timerId: number | null = null
  function stopCooldownTimer(): void {
    if (timerId !== null) window.clearInterval(timerId)
    timerId = null
  }
  function clearAllCooldowns(): void {
    stopCooldownTimer()
    for (const key of Object.keys(cooldownUntilByEmail)) delete cooldownUntilByEmail[key]
  }
  function startEmailCooldown(normalizedEmail: string, seconds: number): void {
    if (!normalizedEmail || seconds <= 0) return
    const current = Date.now()
    nowMs.value = current
    cooldownUntilByEmail[normalizedEmail] = current + seconds * 1000
    if (timerId !== null) return
    timerId = window.setInterval(() => {
      const tick = Date.now()
      nowMs.value = tick
      let hasActive = false
      for (const [emailKey, until] of Object.entries(cooldownUntilByEmail)) {
        if (until <= tick) delete cooldownUntilByEmail[emailKey]
        else hasActive = true
      }
      if (!hasActive) stopCooldownTimer()
    }, 500)
  }
  function cooldownRemaining(normalizedEmail: string): number {
    const until = cooldownUntilByEmail[normalizedEmail]
    return until ? Math.max(0, Math.ceil((until - nowMs.value) / 1000)) : 0
  }
  return { clearAllCooldowns, startEmailCooldown, cooldownRemaining, stopCooldownTimer, nowMs }
}