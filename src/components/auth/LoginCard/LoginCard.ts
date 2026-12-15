import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, useId, useTemplateRef } from 'vue'

import { getAuthConfig, sendRegisterEmailCode } from '@/api/auth'
import { ApiError, apiErrorCode, apiErrorParams } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import type { AuthSession, AuthTab, RegisterStep } from '@/types/auth'

import { buildAuthFieldConfigs, createLoginIds, fieldsFrom422, resolveFocusKey, useEmailCooldown, validateEmail, validatePassword, validateUsername, validateVerificationCode, type AuthFieldName } from './loginCardHelpers'

export type { AuthFieldName } from './loginCardHelpers'
export type AuthAlertType = 'error' | 'success'
export type StepTransitionName = '' | 'login-card-step-forward' | 'login-card-step-back'
export interface PasswordFieldHandle { focus: () => void }
export interface LoginCardProps {
  initialTab?: AuthTab
  allowRegister?: boolean
  flat?: boolean
  embedded?: boolean
  rememberDefault?: boolean
  autofocus?: boolean
}
export interface LoginCardCallbacks {
  onSuccess: (session: AuthSession) => void
  onRegistered: (username: string) => void
  onTabChange: (tab: AuthTab) => void
}
export function useLoginCardLogic(props: Readonly<Required<LoginCardProps>>, callbacks: LoginCardCallbacks) {
  const authStore = useAuthStore()
  const activeTab = ref<AuthTab>(props.allowRegister ? props.initialTab : 'login')
  const registerStep = ref<RegisterStep>('credentials')
  const stepTransitionName = ref<StepTransitionName>('')
  const authConfig = reactive({ emailVerificationRequired: true, codeLength: 6, codeTtlSeconds: 600, cooldownSeconds: 60 })
  const loginForm = reactive({ username: '', password: '' })
  const registerForm = reactive({ username: '', password: '', confirm: '', email: '', verificationCode: '' })
  const rememberMe = ref(props.rememberDefault)
  const isSubmitting = ref(false)
  const isSendingCode = ref(false)
  const alertMessage = ref('')
  const alertType = ref<AuthAlertType>('error')
  const invalidFieldMap = ref<Partial<Record<AuthFieldName, boolean>>>({})
  const lastSentEmail = ref('')
  let pendingFocusField: AuthFieldName | null = null
  let isDisposed = false
  const ids = createLoginIds(useId())
  const { loginFields, registerFields, emailFields } = buildAuthFieldConfigs(ids)
  const { clearAllCooldowns, startEmailCooldown, cooldownRemaining: emailCooldownRemaining, stopCooldownTimer } = useEmailCooldown()
  const loginTabButtonRef = useTemplateRef<HTMLButtonElement>('loginTabButtonRef')
  const registerTabButtonRef = useTemplateRef<HTMLButtonElement>('registerTabButtonRef')
  const fieldRefs: Partial<Record<AuthFieldName, HTMLElement | PasswordFieldHandle | null>> = {}
  const isRegisterMode = computed(() => activeTab.value === 'register')
  const isEmailStep = computed(() => isRegisterMode.value && registerStep.value === 'email')
  const isBusy = computed(() => isSubmitting.value || isSendingCode.value)
  const trimmedRegisterUsername = computed(() => registerForm.username.trim())
  const normalizedRegisterEmail = computed(() => registerForm.email.trim().toLowerCase())
  const codeTtlMinutes = computed(() => Math.max(1, Math.ceil(authConfig.codeTtlSeconds / 60)))
  const hasSentToCurrentEmail = computed(
    () => Boolean(lastSentEmail.value) && lastSentEmail.value === normalizedRegisterEmail.value,
  )
  const cooldownRemaining = computed(() => emailCooldownRemaining(normalizedRegisterEmail.value))
  const sendCodeButtonLabel = computed(() => {
    if (isSendingCode.value) return '发送中'
    if (cooldownRemaining.value > 0) return `${cooldownRemaining.value}s 后重发`
    return hasSentToCurrentEmail.value ? '重新发送' : '发送验证码'
  })
  const emailVerifyHint = computed(() =>
    hasSentToCurrentEmail.value
      ? `验证码已发送至 ${lastSentEmail.value}，${codeTtlMinutes.value} 分钟内有效，如未收到请检查垃圾邮件。`
      : `系统将向该邮箱发送 ${authConfig.codeLength} 位数字验证码，有效期 ${codeTtlMinutes.value} 分钟。`,
  )
  const submitButtonLabel = computed(() => {
    if (!isRegisterMode.value) return '登录'
    if (isEmailStep.value) return '完成注册'
    return authConfig.emailVerificationRequired ? '下一步' : '注册'
  })
  const busyButtonLabel = computed(() => (isRegisterMode.value ? '注册中' : '登录中'))
  const hasAlertMessage = computed(() => alertMessage.value.length > 0)
  const alertClasses = computed(() => ({
    'login-card__alert--empty': !hasAlertMessage.value,
    'login-card__alert--error': hasAlertMessage.value && alertType.value === 'error',
    'login-card__alert--success': hasAlertMessage.value && alertType.value === 'success',
  }))
  const errorDescribedById = computed(() => hasAlertMessage.value && alertType.value === 'error' ? ids.alert : undefined)
  onBeforeUnmount(() => {
    isDisposed = true
    stopCooldownTimer()
  })
  function setFieldRef(key: AuthFieldName, target: unknown): void {
    fieldRefs[key] = target && (target instanceof HTMLElement || typeof (target as PasswordFieldHandle).focus === 'function')
      ? (target as HTMLElement | PasswordFieldHandle) : null
  }
  function isFieldInvalid(fieldName: AuthFieldName): boolean { return Boolean(invalidFieldMap.value[fieldName]) }
  function clearAlert(): void {
    alertMessage.value = ''
    invalidFieldMap.value = {}
  }
  function setAlert(message: string, type: AuthAlertType): void {
    alertMessage.value = message
    alertType.value = type
  }
  function markInvalidFields(fieldNames: AuthFieldName[]): void {
    const next: Partial<Record<AuthFieldName, boolean>> = {}
    for (const fieldName of fieldNames) next[fieldName] = true
    invalidFieldMap.value = next
  }
  function focusField(fieldName: AuthFieldName): boolean {
    const key = resolveFocusKey(activeTab.value, registerStep.value, fieldName)
    const target = key ? fieldRefs[key] : null
    if (!target) return false
    target.focus()
    return true
  }
  function flushPendingFocus(): void {
    if (isDisposed || !pendingFocusField) return
    const target = pendingFocusField
    if (focusField(target)) pendingFocusField = null
  }
  function scheduleFocus(fieldName: AuthFieldName, waitForStepTransition = false): void {
    pendingFocusField = fieldName
    if (!waitForStepTransition || stepTransitionName.value === '') void nextTick().then(() => flushPendingFocus())
  }
  async function focusFirstField(): Promise<void> {
    await nextTick()
    focusField(isEmailStep.value ? 'email' : 'username')
  }
  function selectTab(targetTab: AuthTab, shouldMoveFocus = false): void {
    if ((targetTab === 'register' && !props.allowRegister) || isBusy.value) return
    const hasTabChanged = activeTab.value !== targetTab
    stepTransitionName.value = ''
    registerStep.value = 'credentials'
    activeTab.value = targetTab
    if (hasTabChanged) {
      clearAlert()
      callbacks.onTabChange(targetTab)
    }
    if (shouldMoveFocus) void nextTick().then(() => (targetTab === 'login' ? loginTabButtonRef.value : registerTabButtonRef.value)?.focus())
  }
  function handleTabKeydown(event: KeyboardEvent): void {
    if (!props.allowRegister || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
    event.preventDefault()
    selectTab(activeTab.value === 'login' ? 'register' : 'login', true)
  }
  function backToRegisterCredentials(): void {
    if (isBusy.value || !isEmailStep.value) return
    clearAlert()
    stepTransitionName.value = 'login-card-step-back'
    registerStep.value = 'credentials'
    scheduleFocus('username', true)
  }
  function applyFieldError(message: string, fields: AuthFieldName[], options: { waitForStepTransition?: boolean; fallback?: AuthFieldName } = {}): void {
    setAlert(message, 'error')
    markInvalidFields(fields)
    const target = fields[0] ?? options.fallback ?? (isEmailStep.value ? 'email' : 'username')
    if (options.waitForStepTransition) scheduleFocus(target, true)
    else void nextTick().then(() => focusField(target))
  }
  function failValidation(message: string, fieldNames: AuthFieldName[]): void {
    applyFieldError(message, fieldNames)
  }
  function showRequestError(requestError: unknown, fallbackFields: AuthFieldName[] = []): void {
    if (requestError instanceof ApiError) {
      const code = apiErrorCode(requestError.payload)
      let matchedFields: AuthFieldName[] = []
      if (requestError.status === 422) {
        matchedFields = fieldsFrom422(requestError.payload)
        if (matchedFields.length === 0 && code === 'invalid_email') matchedFields = ['email']
      } else if (requestError.status === 401 || requestError.status === 409) matchedFields = fallbackFields
      setAlert(requestError.message, 'error')
      markInvalidFields(matchedFields)
      if (matchedFields.length > 0) void nextTick().then(() => focusField(matchedFields[0] ?? 'username'))
      return
    }
    setAlert('请求失败，请稍后重试。', 'error')
  }
  async function submitLogin(): Promise<void> {
    if (isBusy.value) return
    clearAlert()
    const usernameError = validateUsername(loginForm.username)
    if (usernameError) return void (failValidation(usernameError, ['username']))
    const passwordError = validatePassword(loginForm.password)
    if (passwordError) return void (failValidation(passwordError, ['password']))
    isSubmitting.value = true
    try {
      const session = await authStore.login(loginForm.username.trim(), loginForm.password, rememberMe.value)
      if (!isDisposed) callbacks.onSuccess(session)
    } catch (requestError) {
      // 401 不区分「用户不存在」与「密码错误」，两个字段一起染危险浅底。
      if (!isDisposed) showRequestError(requestError, ['username', 'password'])
    } finally {
      if (!isDisposed) isSubmitting.value = false
    }
  }
  function validateRegisterCredentials(): string | null {
    const trimmedUsername = registerForm.username.trim()
    const checks: Array<[AuthFieldName, string | null]> = [
      ['username', validateUsername(trimmedUsername)],
      ['password', validatePassword(registerForm.password)],
      ['confirm', registerForm.confirm !== registerForm.password ? '两次输入的密码不一致。' : null],
    ]
    const failed = checks.find((entry): entry is [AuthFieldName, string] => Boolean(entry[1]))
    if (failed) {
      failValidation(failed[1], [failed[0]])
      return null
    }
    return trimmedUsername
  }
  async function executeRegister(trimmedUsername: string, password: string, emailOptions?: { email: string; verificationCode: string }): Promise<void> {
    isSubmitting.value = true
    try {
      await authStore.register(trimmedUsername, password, emailOptions)
      if (isDisposed) return
      registerForm.password = ''
      registerForm.confirm = ''
      registerForm.email = ''
      registerForm.verificationCode = ''
      lastSentEmail.value = ''
      clearAllCooldowns()
      loginForm.username = trimmedUsername
      loginForm.password = ''
      stepTransitionName.value = ''
      registerStep.value = 'credentials'
      activeTab.value = 'login'
      invalidFieldMap.value = {}
      setAlert(`账号「${trimmedUsername}」注册成功，请登录。`, 'success')
      callbacks.onRegistered(trimmedUsername)
      callbacks.onTabChange('login')
      await nextTick()
      if (!isDisposed) fieldRefs.password?.focus()
    } catch (requestError) {
      if (!isDisposed) handleRegisterRequestError(requestError)
    } finally {
      if (!isDisposed) isSubmitting.value = false
    }
  }
  function handleRegisterRequestError(requestError: unknown): void {
    if (!(requestError instanceof ApiError)) return void (setAlert('请求失败，请稍后重试。', 'error'))
    const code = apiErrorCode(requestError.payload)
    const fields422 = requestError.status === 422 ? fieldsFrom422(requestError.payload) : []
    // 用户名冲突或用户名/密码字段校验失败时，若当前在邮箱验证步，自动退回上一步并标红对应字段。
    if (code === 'username_already_exists' || fields422.includes('username') || fields422.includes('password')) {
      const invalidFields: AuthFieldName[] = fields422.length > 0 ? fields422 : ['username']
      const shouldStepBack = registerStep.value === 'email'
      if (shouldStepBack) {
        stepTransitionName.value = 'login-card-step-back'
        registerStep.value = 'credentials'
      }
      applyFieldError(requestError.message, invalidFields, { waitForStepTransition: shouldStepBack, fallback: 'username' })
      return
    }
    if (code === 'email_already_registered' || code === 'invalid_email') {
      applyFieldError(requestError.message, ['email'], { fallback: 'email' })
      return
    }
    if (code === 'email_code_invalid' || code === 'email_code_invalid_or_expired' || code === 'email_code_too_many_attempts') {
      applyFieldError(requestError.message, ['verificationCode'], { fallback: 'verificationCode' })
      return
    }
    if (code === 'email_verification_required') {
      authConfig.emailVerificationRequired = true
      if (registerStep.value === 'credentials') {
        stepTransitionName.value = 'login-card-step-forward'
        registerStep.value = 'email'
        applyFieldError(requestError.message, [], { waitForStepTransition: true, fallback: 'email' })
        return
      }
      const missing: AuthFieldName[] = []
      if (!registerForm.email.trim()) missing.push('email')
      if (!registerForm.verificationCode.trim()) missing.push('verificationCode')
      applyFieldError(requestError.message, missing.length > 0 ? missing : ['email', 'verificationCode'], { fallback: 'email' })
      return
    }
    if (fields422.length > 0) {
      applyFieldError(requestError.message, fields422, { fallback: 'email' })
      return
    }
    showRequestError(requestError, isEmailStep.value ? ['email'] : ['username'])
  }
  async function submitRegisterCredentials(): Promise<void> {
    if (isBusy.value) return
    clearAlert()
    const trimmedUsername = validateRegisterCredentials()
    if (!trimmedUsername) return
    if (authConfig.emailVerificationRequired) {
      stepTransitionName.value = 'login-card-step-forward'
      registerStep.value = 'email'
      scheduleFocus('email', true)
      return
    }
    await executeRegister(trimmedUsername, registerForm.password)
  }
  async function requestEmailCode(): Promise<void> {
    if (isBusy.value || cooldownRemaining.value > 0) return
    clearAlert()
    const normalizedEmail = normalizedRegisterEmail.value
    const emailError = validateEmail(normalizedEmail)
    if (emailError) return void (failValidation(emailError, ['email']))
    isSendingCode.value = true
    try {
      const response = await sendRegisterEmailCode(normalizedEmail)
      if (isDisposed) return
      const sentEmail = response.email.trim().toLowerCase() || normalizedEmail
      lastSentEmail.value = sentEmail
      if (response.expires_in_seconds > 0) authConfig.codeTtlSeconds = response.expires_in_seconds
      const cooldown = response.cooldown_seconds > 0 ? response.cooldown_seconds : authConfig.cooldownSeconds
      startEmailCooldown(sentEmail, cooldown)
      setAlert('验证码已发送，请查收邮箱。', 'success')
      await nextTick()
      if (!isDisposed) focusField('verificationCode')
    } catch (requestError) {
      if (isDisposed) return
      if (requestError instanceof ApiError && apiErrorCode(requestError.payload) === 'email_code_cooldown') {
        const retryAfter = Number(apiErrorParams(requestError.payload)?.retry_after_seconds)
        if (Number.isFinite(retryAfter) && retryAfter > 0) startEmailCooldown(normalizedEmail, Math.ceil(retryAfter))
      }
      showRequestError(requestError, ['email'])
    } finally {
      if (!isDisposed) isSendingCode.value = false
    }
  }
  async function submitRegisterEmail(): Promise<void> {
    if (isBusy.value) return
    clearAlert()
    const trimmedUsername = registerForm.username.trim()
    if (validateUsername(trimmedUsername) || validatePassword(registerForm.password) || registerForm.confirm !== registerForm.password) {
      stepTransitionName.value = 'login-card-step-back'
      registerStep.value = 'credentials'
      setAlert('请先完整填写用户名与密码。', 'error')
      scheduleFocus('username', true)
      return
    }
    const normalizedEmail = normalizedRegisterEmail.value
    const emailError = validateEmail(normalizedEmail)
    if (emailError) return void (failValidation(emailError, ['email']))
    const trimmedCode = registerForm.verificationCode.trim()
    const codeError = validateVerificationCode(trimmedCode, authConfig.codeLength)
    if (codeError) return void (failValidation(codeError, ['verificationCode']))
    await executeRegister(trimmedUsername, registerForm.password, { email: normalizedEmail, verificationCode: trimmedCode })
  }
  async function loadAuthConfig(): Promise<void> {
    if (!props.allowRegister) return
    try {
      const remoteConfig = await getAuthConfig()
      if (isDisposed) return
      authConfig.emailVerificationRequired = Boolean(remoteConfig.email_verification_required)
      if (Number.isInteger(remoteConfig.code_length) && remoteConfig.code_length > 0) authConfig.codeLength = remoteConfig.code_length
      if (Number.isInteger(remoteConfig.code_ttl_seconds) && remoteConfig.code_ttl_seconds > 0) authConfig.codeTtlSeconds = remoteConfig.code_ttl_seconds
      if (Number.isInteger(remoteConfig.cooldown_seconds) && remoteConfig.cooldown_seconds >= 0) authConfig.cooldownSeconds = remoteConfig.cooldown_seconds
    } catch {
      // 配置拉取失败时保留默认启用邮箱验证的安全配置。
    }
  }
  function credentialValue(key: AuthFieldName): string {
    const source: Record<string, string> = isRegisterMode.value ? registerForm : loginForm
    return source[key] ?? ''
  }
  function updateCredentialField(key: AuthFieldName, value: string): void {
    const target: Record<string, string> = isRegisterMode.value ? registerForm : loginForm
    if (key in target) target[key] = value
    clearAlert()
  }
  function handleCredentialInput(key: AuthFieldName, event: Event): void {
    updateCredentialField(key, (event.target as HTMLInputElement).value)
  }
  function focus(): void { void focusFirstField() }
  function reset(): void {
    loginForm.username = ''
    loginForm.password = ''
    registerForm.username = ''
    registerForm.password = ''
    registerForm.confirm = ''
    registerForm.email = ''
    registerForm.verificationCode = ''
    lastSentEmail.value = ''
    clearAllCooldowns()
    rememberMe.value = props.rememberDefault
    stepTransitionName.value = ''
    registerStep.value = 'credentials'
    activeTab.value = props.allowRegister && props.initialTab === 'register' ? 'register' : 'login'
    clearAlert()
  }
  onMounted(() => {
    void loadAuthConfig()
    if (props.autofocus) void focusFirstField()
  })
  return {
    authConfig, loginForm, registerForm, rememberMe, isSubmitting, isSendingCode, isBusy, alertMessage,
    ids, loginFields, registerFields, emailFields, isRegisterMode, isEmailStep, stepTransitionName,
    trimmedRegisterUsername, cooldownRemaining, sendCodeButtonLabel, emailVerifyHint, submitButtonLabel,
    busyButtonLabel, hasAlertMessage, alertClasses, errorDescribedById, isFieldInvalid, clearAlert, selectTab,
    handleTabKeydown, backToRegisterCredentials, flushPendingFocus, submitLogin, submitRegisterCredentials,
    requestEmailCode, submitRegisterEmail, focus, reset, setFieldRef, credentialValue, updateCredentialField,
    handleCredentialInput,
  }
}