import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  useId,
  useTemplateRef,
} from 'vue'

import { getAuthConfig, sendRegisterEmailCode } from '@/api/auth'
import { ApiError, apiErrorCode, apiErrorParams, validationFields } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import type { AuthSession, AuthTab, RegisterStep } from '@/types/auth'

export type AuthFieldName = 'username' | 'password' | 'confirm' | 'email' | 'verificationCode'
export type AuthAlertType = 'error' | 'success'
export type StepTransitionName = '' | 'login-card-step-forward' | 'login-card-step-back'

export interface PasswordFieldHandle {
  focus: () => void
}

export interface LoginCardProps {
  /** 初始 Tab，默认登录 */
  initialTab?: AuthTab
  /** 是否显示注册 Tab；只想要纯登录框时设 false */
  allowRegister?: boolean
  /** 嵌进大厅面板时去掉阴影和渐变，默认 false（浮起卡片） */
  flat?: boolean
  /** 直接内嵌进侧栏/工作台容器：去掉卡片外壳并收紧纵向间距，默认 false */
  embedded?: boolean
  /** 「记住我」默认值，默认 true */
  rememberDefault?: boolean
  /** 挂载后是否自动聚焦第一个字段，默认 true */
  autofocus?: boolean
}

export interface LoginCardCallbacks {
  onSuccess: (session: AuthSession) => void
  onRegistered: (username: string) => void
  onTabChange: (tab: AuthTab) => void
}

const USERNAME_PATTERN = /^[A-Za-z0-9_.-]+$/
const EMAIL_PATTERN =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/

function validateUsername(rawUsername: string): string | null {
  const trimmedUsername = rawUsername.trim()
  if (!trimmedUsername) return '请输入用户名。'
  if (
    trimmedUsername.length < 3 ||
    trimmedUsername.length > 32 ||
    !USERNAME_PATTERN.test(trimmedUsername)
  ) {
    return '用户名需为 3-32 位字母、数字、下划线、点或短横线。'
  }
  return null
}

function validatePassword(password: string): string | null {
  if (!password) return '请输入密码。'
  if (password.length < 8 || password.length > 128) return '密码长度需为 8-128 位。'
  return null
}

function validateEmail(rawEmail: string): string | null {
  const normalized = rawEmail.trim().toLowerCase()
  if (!normalized) return '请输入邮箱地址。'
  if (normalized.length > 255 || !EMAIL_PATTERN.test(normalized)) {
    return '请输入有效的邮箱地址。'
  }
  return null
}

function validateVerificationCode(rawCode: string, expectedLength: number): string | null {
  const trimmed = rawCode.trim()
  if (!trimmed) return '请输入邮箱验证码。'
  if (!/^\d+$/.test(trimmed) || trimmed.length !== expectedLength) {
    return `请输入 ${expectedLength} 位数字验证码。`
  }
  return null
}

function mapValidationField(fieldName: string): AuthFieldName | null {
  if (fieldName === 'username') return 'username'
  if (fieldName === 'password') return 'password'
  if (fieldName === 'confirm') return 'confirm'
  if (fieldName === 'email') return 'email'
  if (fieldName === 'verification_code') return 'verificationCode'
  return null
}

export function useLoginCardLogic(
  props: Readonly<Required<LoginCardProps>>,
  callbacks: LoginCardCallbacks,
) {
  const authStore = useAuthStore()

  const activeTab = ref<AuthTab>(props.allowRegister ? props.initialTab : 'login')
  const registerStep = ref<RegisterStep>('credentials')
  const stepTransitionName = ref<StepTransitionName>('')
  const authConfig = reactive({
    emailVerificationRequired: true,
    codeLength: 6,
    codeTtlSeconds: 600,
    cooldownSeconds: 60,
  })
  const loginForm = reactive({ username: '', password: '' })
  const registerForm = reactive({
    username: '',
    password: '',
    confirm: '',
    email: '',
    verificationCode: '',
  })
  const rememberMe = ref(props.rememberDefault)
  const isSubmitting = ref(false)
  const isSendingCode = ref(false)
  const alertMessage = ref('')
  const alertType = ref<AuthAlertType>('error')
  const invalidFieldMap = ref<Partial<Record<AuthFieldName, boolean>>>({})
  const lastSentEmail = ref('')
  const cooldownUntilByEmail = reactive<Record<string, number>>({})
  const nowMs = ref(Date.now())

  let cooldownTimerId: number | null = null
  let pendingFocusField: AuthFieldName | null = null
  let configAbortController: AbortController | null = null

  const componentId = useId()
  const loginTabId = `${componentId}-tab-login`
  const registerTabId = `${componentId}-tab-register`
  const loginPanelId = `${componentId}-panel-login`
  const registerPanelId = `${componentId}-panel-register`
  const registerEmailTitleId = `${componentId}-register-email-title`
  const alertId = `${componentId}-alert`
  const loginUsernameId = `${componentId}-login-username`
  const loginPasswordId = `${componentId}-login-password`
  const registerUsernameId = `${componentId}-register-username`
  const registerPasswordId = `${componentId}-register-password`
  const registerConfirmId = `${componentId}-register-confirm`
  const registerEmailId = `${componentId}-register-email`
  const registerCodeId = `${componentId}-register-code`

  const loginTabButtonRef = useTemplateRef<HTMLButtonElement>('loginTabButtonRef')
  const registerTabButtonRef = useTemplateRef<HTMLButtonElement>('registerTabButtonRef')
  const loginUsernameInputRef = useTemplateRef<HTMLInputElement>('loginUsernameInputRef')
  const loginPasswordFieldRef = useTemplateRef<PasswordFieldHandle>('loginPasswordFieldRef')
  const registerUsernameInputRef = useTemplateRef<HTMLInputElement>('registerUsernameInputRef')
  const registerPasswordFieldRef = useTemplateRef<PasswordFieldHandle>('registerPasswordFieldRef')
  const registerConfirmFieldRef = useTemplateRef<PasswordFieldHandle>('registerConfirmFieldRef')
  const registerEmailInputRef = useTemplateRef<HTMLInputElement>('registerEmailInputRef')
  const registerCodeInputRef = useTemplateRef<HTMLInputElement>('registerCodeInputRef')

  const isRegisterMode = computed(() => activeTab.value === 'register')
  const isEmailStep = computed(() => isRegisterMode.value && registerStep.value === 'email')
  const isBusy = computed(() => isSubmitting.value || isSendingCode.value)
  const trimmedRegisterUsername = computed(() => registerForm.username.trim())
  const normalizedRegisterEmail = computed(() => registerForm.email.trim().toLowerCase())
  const codeTtlMinutes = computed(() => Math.max(1, Math.ceil(authConfig.codeTtlSeconds / 60)))
  const hasSentToCurrentEmail = computed(
    () => Boolean(lastSentEmail.value) && lastSentEmail.value === normalizedRegisterEmail.value,
  )
  const cooldownRemaining = computed(() => {
    const until = cooldownUntilByEmail[normalizedRegisterEmail.value]
    if (!until) return 0
    return Math.max(0, Math.ceil((until - nowMs.value) / 1000))
  })
  const sendCodeButtonLabel = computed(() => {
    if (isSendingCode.value) return '发送中'
    if (cooldownRemaining.value > 0) return `${cooldownRemaining.value}s 后重发`
    return hasSentToCurrentEmail.value ? '重新发送' : '发送验证码'
  })
  const emailVerifyHint = computed(() => {
    if (hasSentToCurrentEmail.value) {
      return `验证码已发送至 ${lastSentEmail.value}，${codeTtlMinutes.value} 分钟内有效，如未收到请检查垃圾邮件。`
    }
    return `系统将向该邮箱发送 ${authConfig.codeLength} 位数字验证码，有效期 ${codeTtlMinutes.value} 分钟。`
  })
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
  const errorDescribedById = computed(() =>
    hasAlertMessage.value && alertType.value === 'error' ? alertId : undefined,
  )

  let isDisposed = false

  function stopCooldownTimer(): void {
    if (cooldownTimerId !== null) {
      window.clearInterval(cooldownTimerId)
      cooldownTimerId = null
    }
  }

  function clearAllCooldowns(): void {
    stopCooldownTimer()
    for (const key of Object.keys(cooldownUntilByEmail)) {
      delete cooldownUntilByEmail[key]
    }
  }

  function startEmailCooldown(normalizedEmail: string, seconds: number): void {
    if (!normalizedEmail || seconds <= 0) return
    const current = Date.now()
    nowMs.value = current
    cooldownUntilByEmail[normalizedEmail] = current + seconds * 1000

    if (cooldownTimerId !== null) return
    cooldownTimerId = window.setInterval(() => {
      const tick = Date.now()
      nowMs.value = tick
      let hasActive = false
      for (const [emailKey, until] of Object.entries(cooldownUntilByEmail)) {
        if (until <= tick) {
          delete cooldownUntilByEmail[emailKey]
        } else {
          hasActive = true
        }
      }
      if (!hasActive) {
        stopCooldownTimer()
      }
    }, 500)
  }

  onBeforeUnmount(() => {
    isDisposed = true
    stopCooldownTimer()
    configAbortController?.abort()
    configAbortController = null
  })

  function isFieldInvalid(fieldName: AuthFieldName): boolean {
    return Boolean(invalidFieldMap.value[fieldName])
  }

  function clearAlert(): void {
    alertMessage.value = ''
    invalidFieldMap.value = {}
  }

  function setAlert(message: string, type: AuthAlertType): void {
    alertMessage.value = message
    alertType.value = type
  }

  function markInvalidFields(fieldNames: AuthFieldName[]): void {
    const nextInvalidFields: Partial<Record<AuthFieldName, boolean>> = {}
    for (const fieldName of fieldNames) {
      nextInvalidFields[fieldName] = true
    }
    invalidFieldMap.value = nextInvalidFields
  }

  function focusField(fieldName: AuthFieldName): boolean {
    if (activeTab.value === 'login') {
      if (fieldName === 'username') {
        loginUsernameInputRef.value?.focus()
        return Boolean(loginUsernameInputRef.value)
      }
      if (fieldName === 'password') {
        loginPasswordFieldRef.value?.focus()
        return Boolean(loginPasswordFieldRef.value)
      }
      return false
    }

    if (registerStep.value === 'email') {
      if (fieldName === 'verificationCode') {
        registerCodeInputRef.value?.focus()
        return Boolean(registerCodeInputRef.value)
      }
      registerEmailInputRef.value?.focus()
      return Boolean(registerEmailInputRef.value)
    }

    if (fieldName === 'username') {
      registerUsernameInputRef.value?.focus()
      return Boolean(registerUsernameInputRef.value)
    }
    if (fieldName === 'password') {
      registerPasswordFieldRef.value?.focus()
      return Boolean(registerPasswordFieldRef.value)
    }
    registerConfirmFieldRef.value?.focus()
    return Boolean(registerConfirmFieldRef.value)
  }

  function flushPendingFocus(): void {
    if (isDisposed || !pendingFocusField) return
    const target = pendingFocusField
    if (focusField(target)) {
      pendingFocusField = null
    }
  }

  function scheduleFocus(fieldName: AuthFieldName, waitForStepTransition = false): void {
    pendingFocusField = fieldName
    if (!waitForStepTransition || stepTransitionName.value === '') {
      void nextTick(() => flushPendingFocus())
    }
  }

  async function focusFirstField(): Promise<void> {
    await nextTick()
    if (isEmailStep.value) {
      focusField('email')
      return
    }
    focusField('username')
  }

  function selectTab(targetTab: AuthTab, shouldMoveFocus = false): void {
    if (targetTab === 'register' && !props.allowRegister) return
    if (isBusy.value) return

    const hasTabChanged = activeTab.value !== targetTab
    stepTransitionName.value = ''
    registerStep.value = 'credentials'
    activeTab.value = targetTab
    if (hasTabChanged) {
      clearAlert()
      callbacks.onTabChange(targetTab)
    }

    if (shouldMoveFocus) {
      void nextTick(() => {
        const targetTabButton =
          targetTab === 'login' ? loginTabButtonRef.value : registerTabButtonRef.value
        targetTabButton?.focus()
      })
    }
  }

  function handleTabKeydown(event: KeyboardEvent): void {
    if (!props.allowRegister) return
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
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

  function failValidation(message: string, fieldNames: AuthFieldName[]): void {
    setAlert(message, 'error')
    markInvalidFields(fieldNames)
    void nextTick(() => focusField(fieldNames[0] ?? (isEmailStep.value ? 'email' : 'username')))
  }

  function showRequestError(requestError: unknown, fallbackFields: AuthFieldName[] = []): void {
    if (requestError instanceof ApiError) {
      const code = apiErrorCode(requestError.payload)
      let matchedFields: AuthFieldName[] = []
      if (requestError.status === 422) {
        matchedFields = validationFields(requestError.payload)
          .map(mapValidationField)
          .filter((fieldName): fieldName is AuthFieldName => fieldName !== null)
        if (matchedFields.length === 0 && code === 'invalid_email') {
          matchedFields = ['email']
        }
      } else if (requestError.status === 401 || requestError.status === 409) {
        matchedFields = fallbackFields
      }
      setAlert(requestError.message, 'error')
      markInvalidFields(matchedFields)
      if (matchedFields.length > 0) {
        void nextTick(() => focusField(matchedFields[0] ?? 'username'))
      }
      return
    }

    setAlert('请求失败，请稍后重试。', 'error')
  }

  async function submitLogin(): Promise<void> {
    if (isBusy.value) return
    clearAlert()

    const trimmedUsername = loginForm.username.trim()
    const usernameError = validateUsername(trimmedUsername)
    if (usernameError) {
      failValidation(usernameError, ['username'])
      return
    }

    const passwordError = validatePassword(loginForm.password)
    if (passwordError) {
      failValidation(passwordError, ['password'])
      return
    }

    isSubmitting.value = true
    try {
      const session = await authStore.login(
        trimmedUsername,
        loginForm.password,
        rememberMe.value,
      )
      if (isDisposed) return
      callbacks.onSuccess(session)
    } catch (requestError) {
      if (isDisposed) return
      // 401 不区分「用户不存在」与「密码错误」，两个字段一起染危险浅底。
      showRequestError(requestError, ['username', 'password'])
    } finally {
      if (!isDisposed) isSubmitting.value = false
    }
  }

  function validateRegisterCredentials(): string | null {
    const trimmedUsername = registerForm.username.trim()
    const usernameError = validateUsername(trimmedUsername)
    if (usernameError) {
      failValidation(usernameError, ['username'])
      return null
    }

    const passwordError = validatePassword(registerForm.password)
    if (passwordError) {
      failValidation(passwordError, ['password'])
      return null
    }

    if (registerForm.confirm !== registerForm.password) {
      failValidation('两次输入的密码不一致。', ['confirm'])
      return null
    }

    return trimmedUsername
  }

  async function executeRegister(
    trimmedUsername: string,
    password: string,
    emailOptions?: { email: string; verificationCode: string },
  ): Promise<void> {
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
      if (!isDisposed) loginPasswordFieldRef.value?.focus()
    } catch (requestError) {
      if (isDisposed) return
      handleRegisterRequestError(requestError)
    } finally {
      if (!isDisposed) isSubmitting.value = false
    }
  }

  function handleRegisterRequestError(requestError: unknown): void {
    if (!(requestError instanceof ApiError)) {
      setAlert('请求失败，请稍后重试。', 'error')
      return
    }

    const code = apiErrorCode(requestError.payload)
    const fields422 =
      requestError.status === 422
        ? validationFields(requestError.payload)
            .map(mapValidationField)
            .filter((fieldName): fieldName is AuthFieldName => fieldName !== null)
        : []

    // 用户名冲突或用户名/密码字段校验失败时，若当前在邮箱验证步，自动退回上一步并标红对应字段。
    const hasCredentialFieldError =
      code === 'username_already_exists' ||
      fields422.includes('username') ||
      fields422.includes('password')

    if (hasCredentialFieldError) {
      const invalidFields: AuthFieldName[] =
        fields422.length > 0 ? fields422 : ['username']
      const shouldStepBack = registerStep.value === 'email'
      if (shouldStepBack) {
        stepTransitionName.value = 'login-card-step-back'
        registerStep.value = 'credentials'
      }
      setAlert(requestError.message, 'error')
      markInvalidFields(invalidFields)
      scheduleFocus(invalidFields[0] ?? 'username', shouldStepBack)
      return
    }

    if (code === 'email_already_registered' || code === 'invalid_email') {
      setAlert(requestError.message, 'error')
      markInvalidFields(['email'])
      void nextTick(() => focusField('email'))
      return
    }

    if (
      code === 'email_code_invalid' ||
      code === 'email_code_invalid_or_expired' ||
      code === 'email_code_too_many_attempts'
    ) {
      setAlert(requestError.message, 'error')
      markInvalidFields(['verificationCode'])
      void nextTick(() => focusField('verificationCode'))
      return
    }

    if (code === 'email_verification_required') {
      authConfig.emailVerificationRequired = true
      if (registerStep.value === 'credentials') {
        stepTransitionName.value = 'login-card-step-forward'
        registerStep.value = 'email'
        setAlert(requestError.message, 'error')
        scheduleFocus('email', true)
        return
      }
      const missing: AuthFieldName[] = []
      if (!registerForm.email.trim()) missing.push('email')
      if (!registerForm.verificationCode.trim()) missing.push('verificationCode')
      const targetFields: AuthFieldName[] =
        missing.length > 0 ? missing : ['email', 'verificationCode']
      setAlert(requestError.message, 'error')
      markInvalidFields(targetFields)
      void nextTick(() => focusField(targetFields[0] ?? 'email'))
      return
    }

    if (fields422.length > 0) {
      setAlert(requestError.message, 'error')
      markInvalidFields(fields422)
      void nextTick(() => focusField(fields422[0] ?? 'email'))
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
    if (emailError) {
      failValidation(emailError, ['email'])
      return
    }

    isSendingCode.value = true
    try {
      const response = await sendRegisterEmailCode(normalizedEmail)
      if (isDisposed) return

      const sentEmail = response.email.trim().toLowerCase() || normalizedEmail
      lastSentEmail.value = sentEmail
      if (response.expires_in_seconds > 0) {
        authConfig.codeTtlSeconds = response.expires_in_seconds
      }
      const cooldown =
        response.cooldown_seconds > 0 ? response.cooldown_seconds : authConfig.cooldownSeconds
      startEmailCooldown(sentEmail, cooldown)
      setAlert('验证码已发送，请查收邮箱。', 'success')

      await nextTick()
      if (!isDisposed) registerCodeInputRef.value?.focus()
    } catch (requestError) {
      if (isDisposed) return
      if (requestError instanceof ApiError) {
        const code = apiErrorCode(requestError.payload)
        const params = apiErrorParams(requestError.payload)
        if (code === 'email_code_cooldown') {
          const retryAfter = Number(params?.retry_after_seconds)
          if (Number.isFinite(retryAfter) && retryAfter > 0) {
            startEmailCooldown(normalizedEmail, Math.ceil(retryAfter))
          }
        }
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
    if (
      validateUsername(trimmedUsername) ||
      validatePassword(registerForm.password) ||
      registerForm.confirm !== registerForm.password
    ) {
      stepTransitionName.value = 'login-card-step-back'
      registerStep.value = 'credentials'
      setAlert('请先完整填写用户名与密码。', 'error')
      scheduleFocus('username', true)
      return
    }

    const normalizedEmail = normalizedRegisterEmail.value
    const emailError = validateEmail(normalizedEmail)
    if (emailError) {
      failValidation(emailError, ['email'])
      return
    }

    const trimmedCode = registerForm.verificationCode.trim()
    const codeError = validateVerificationCode(trimmedCode, authConfig.codeLength)
    if (codeError) {
      failValidation(codeError, ['verificationCode'])
      return
    }

    await executeRegister(trimmedUsername, registerForm.password, {
      email: normalizedEmail,
      verificationCode: trimmedCode,
    })
  }

  async function loadAuthConfig(): Promise<void> {
    if (!props.allowRegister) return
    configAbortController?.abort()
    configAbortController = new AbortController()
    try {
      const remoteConfig = await getAuthConfig(configAbortController.signal)
      if (isDisposed) return
      authConfig.emailVerificationRequired = Boolean(remoteConfig.email_verification_required)
      if (Number.isInteger(remoteConfig.code_length) && remoteConfig.code_length > 0) {
        authConfig.codeLength = remoteConfig.code_length
      }
      if (Number.isInteger(remoteConfig.code_ttl_seconds) && remoteConfig.code_ttl_seconds > 0) {
        authConfig.codeTtlSeconds = remoteConfig.code_ttl_seconds
      }
      if (
        Number.isInteger(remoteConfig.cooldown_seconds) &&
        remoteConfig.cooldown_seconds >= 0
      ) {
        authConfig.cooldownSeconds = remoteConfig.cooldown_seconds
      }
    } catch {
      // 配置拉取失败时保留默认启用邮箱验证的安全配置。
    }
  }

  function focus(): void {
    void focusFirstField()
  }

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
    activeTab.value =
      props.allowRegister && props.initialTab === 'register' ? 'register' : 'login'
    clearAlert()
  }

  onMounted(() => {
    void loadAuthConfig()
    if (props.autofocus) {
      void focusFirstField()
    }
  })

  return {
    authConfig,
    loginForm,
    registerForm,
    rememberMe,
    isSubmitting,
    isSendingCode,
    isBusy,
    alertMessage,
    loginTabId,
    registerTabId,
    loginPanelId,
    registerPanelId,
    registerEmailTitleId,
    alertId,
    loginUsernameId,
    loginPasswordId,
    registerUsernameId,
    registerPasswordId,
    registerConfirmId,
    registerEmailId,
    registerCodeId,
    isRegisterMode,
    isEmailStep,
    stepTransitionName,
    trimmedRegisterUsername,
    cooldownRemaining,
    sendCodeButtonLabel,
    emailVerifyHint,
    submitButtonLabel,
    busyButtonLabel,
    hasAlertMessage,
    alertClasses,
    errorDescribedById,
    isFieldInvalid,
    clearAlert,
    selectTab,
    handleTabKeydown,
    backToRegisterCredentials,
    flushPendingFocus,
    submitLogin,
    submitRegisterCredentials,
    requestEmailCode,
    submitRegisterEmail,
    focus,
    reset,
  }
}
