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

import { ApiError, validationFields } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import type { AuthSession, AuthTab } from '@/types/auth'

export type AuthFieldName = 'username' | 'password' | 'confirm'
export type AuthAlertType = 'error' | 'success'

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

export function useLoginCardLogic(
  props: Readonly<Required<LoginCardProps>>,
  callbacks: LoginCardCallbacks,
) {
  const authStore = useAuthStore()

  const activeTab = ref<AuthTab>(props.allowRegister ? props.initialTab : 'login')
  const loginForm = reactive({ username: '', password: '' })
  const registerForm = reactive({ username: '', password: '', confirm: '' })
  const rememberMe = ref(props.rememberDefault)
  const isSubmitting = ref(false)
  const alertMessage = ref('')
  const alertType = ref<AuthAlertType>('error')
  const invalidFieldMap = ref<Partial<Record<AuthFieldName, boolean>>>({})

  const componentId = useId()
  const loginTabId = `${componentId}-tab-login`
  const registerTabId = `${componentId}-tab-register`
  const loginPanelId = `${componentId}-panel-login`
  const registerPanelId = `${componentId}-panel-register`
  const alertId = `${componentId}-alert`
  const loginUsernameId = `${componentId}-login-username`
  const loginPasswordId = `${componentId}-login-password`
  const registerUsernameId = `${componentId}-register-username`
  const registerPasswordId = `${componentId}-register-password`
  const registerConfirmId = `${componentId}-register-confirm`

  const loginTabButtonRef = useTemplateRef<HTMLButtonElement>('loginTabButtonRef')
  const registerTabButtonRef = useTemplateRef<HTMLButtonElement>('registerTabButtonRef')
  const loginUsernameInputRef = useTemplateRef<HTMLInputElement>('loginUsernameInputRef')
  const loginPasswordFieldRef = useTemplateRef<PasswordFieldHandle>('loginPasswordFieldRef')
  const registerUsernameInputRef = useTemplateRef<HTMLInputElement>('registerUsernameInputRef')
  const registerPasswordFieldRef = useTemplateRef<PasswordFieldHandle>('registerPasswordFieldRef')
  const registerConfirmFieldRef = useTemplateRef<PasswordFieldHandle>('registerConfirmFieldRef')

  const isRegisterMode = computed(() => activeTab.value === 'register')
  const submitButtonLabel = computed(() => (isRegisterMode.value ? '注册' : '登录'))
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
  onBeforeUnmount(() => {
    isDisposed = true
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

  function focusField(fieldName: AuthFieldName): void {
    if (activeTab.value === 'login') {
      if (fieldName === 'username') loginUsernameInputRef.value?.focus()
      else if (fieldName === 'password') loginPasswordFieldRef.value?.focus()
      return
    }
    if (fieldName === 'username') registerUsernameInputRef.value?.focus()
    else if (fieldName === 'password') registerPasswordFieldRef.value?.focus()
    else registerConfirmFieldRef.value?.focus()
  }

  async function focusFirstField(): Promise<void> {
    await nextTick()
    focusField('username')
  }

  function selectTab(targetTab: AuthTab, shouldMoveFocus = false): void {
    if (targetTab === 'register' && !props.allowRegister) return
    if (isSubmitting.value) return

    const hasTabChanged = activeTab.value !== targetTab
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

  function failValidation(message: string, fieldNames: AuthFieldName[]): void {
    setAlert(message, 'error')
    markInvalidFields(fieldNames)
    void nextTick(() => focusField(fieldNames[0] ?? 'username'))
  }

  function showRequestError(requestError: unknown, fallbackFields: AuthFieldName[] = []): void {
    if (requestError instanceof ApiError) {
      let matchedFields: AuthFieldName[] = []
      if (requestError.status === 422) {
        matchedFields = validationFields(requestError.payload).filter(
          (fieldName): fieldName is AuthFieldName =>
            fieldName === 'username' || fieldName === 'password' || fieldName === 'confirm',
        )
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
    if (isSubmitting.value) return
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

  async function submitRegister(): Promise<void> {
    if (isSubmitting.value) return
    clearAlert()

    const trimmedUsername = registerForm.username.trim()
    const usernameError = validateUsername(trimmedUsername)
    if (usernameError) {
      failValidation(usernameError, ['username'])
      return
    }

    const passwordError = validatePassword(registerForm.password)
    if (passwordError) {
      failValidation(passwordError, ['password'])
      return
    }

    if (registerForm.confirm !== registerForm.password) {
      failValidation('两次输入的密码不一致。', ['confirm'])
      return
    }

    isSubmitting.value = true
    try {
      await authStore.register(trimmedUsername, registerForm.password)
      if (isDisposed) return

      registerForm.password = ''
      registerForm.confirm = ''
      loginForm.username = trimmedUsername
      loginForm.password = ''
      activeTab.value = 'login'
      invalidFieldMap.value = {}
      setAlert(`账号「${trimmedUsername}」注册成功，请登录。`, 'success')
      callbacks.onRegistered(trimmedUsername)
      callbacks.onTabChange('login')

      await nextTick()
      if (!isDisposed) loginPasswordFieldRef.value?.focus()
    } catch (requestError) {
      if (isDisposed) return
      showRequestError(requestError, ['username'])
    } finally {
      if (!isDisposed) isSubmitting.value = false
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
    rememberMe.value = props.rememberDefault
    activeTab.value =
      props.allowRegister && props.initialTab === 'register' ? 'register' : 'login'
    clearAlert()
  }

  onMounted(() => {
    if (props.autofocus) {
      void focusFirstField()
    }
  })

  return {
    loginForm,
    registerForm,
    rememberMe,
    isSubmitting,
    alertMessage,
    loginTabId,
    registerTabId,
    loginPanelId,
    registerPanelId,
    alertId,
    loginUsernameId,
    loginPasswordId,
    registerUsernameId,
    registerPasswordId,
    registerConfirmId,
    isRegisterMode,
    submitButtonLabel,
    busyButtonLabel,
    hasAlertMessage,
    alertClasses,
    errorDescribedById,
    isFieldInvalid,
    clearAlert,
    selectTab,
    handleTabKeydown,
    submitLogin,
    submitRegister,
    focus,
    reset,
  }
}
