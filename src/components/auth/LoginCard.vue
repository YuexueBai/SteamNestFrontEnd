<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, useId } from 'vue'

import { ApiError, validationFields } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import type { AuthSession, AuthTab } from '@/types/auth'

import PasswordField from './PasswordField.vue'

type FieldName = 'username' | 'password' | 'confirm'
type AlertType = 'error' | 'success'

const props = withDefaults(
  defineProps<{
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
  }>(),
  {
    initialTab: 'login',
    allowRegister: true,
    flat: false,
    rememberDefault: true,
    autofocus: true,
  },
)

const emit = defineEmits<{
  success: [session: AuthSession]
  registered: [username: string]
  'tab-change': [tab: AuthTab]
}>()

const auth = useAuthStore()

const activeTab = ref<AuthTab>(props.allowRegister ? props.initialTab : 'login')
const loginForm = reactive({ username: '', password: '' })
const registerForm = reactive({ username: '', password: '', confirm: '' })
const remember = ref(props.rememberDefault)
const submitting = ref(false)
const alertMessage = ref('')
const alertType = ref<AlertType>('error')
const invalidFields = ref<Partial<Record<FieldName, boolean>>>({})

const uid = useId()
const loginTabId = `${uid}-tab-login`
const registerTabId = `${uid}-tab-register`
const loginPanelId = `${uid}-panel-login`
const registerPanelId = `${uid}-panel-register`
const alertId = `${uid}-alert`
const loginUsernameId = `${uid}-login-username`
const loginPasswordId = `${uid}-login-password`
const registerUsernameId = `${uid}-register-username`
const registerPasswordId = `${uid}-register-password`
const registerConfirmId = `${uid}-register-confirm`

const loginTabRef = ref<HTMLButtonElement | null>(null)
const registerTabRef = ref<HTMLButtonElement | null>(null)
const loginUsernameRef = ref<HTMLInputElement | null>(null)
const loginPasswordRef = ref<InstanceType<typeof PasswordField> | null>(null)
const registerUsernameRef = ref<HTMLInputElement | null>(null)
const registerPasswordRef = ref<InstanceType<typeof PasswordField> | null>(null)
const registerConfirmRef = ref<InstanceType<typeof PasswordField> | null>(null)

const isRegister = computed(() => activeTab.value === 'register')
const title = computed(() => (isRegister.value ? '注册' : '登录'))
const subtitle = computed(() =>
  isRegister.value ? '创建站点账号，登录后再绑定 Steam' : '管理 Steam 绑定、好友与赠礼',
)
const submitLabel = computed(() => (isRegister.value ? '注册' : '登录'))
const busyLabel = computed(() => (isRegister.value ? '注册中' : '登录中'))
const alertVisible = computed(() => alertMessage.value.length > 0)
const alertClass = computed(() => ({
  'is-empty': !alertVisible.value,
  'is-error': alertVisible.value && alertType.value === 'error',
  'is-success': alertVisible.value && alertType.value === 'success',
}))
const errorDescribedBy = computed(() =>
  alertVisible.value && alertType.value === 'error' ? alertId : undefined,
)

let disposed = false
onBeforeUnmount(() => {
  disposed = true
})

function isInvalid(field: FieldName): boolean {
  return Boolean(invalidFields.value[field])
}

function clearAlert(): void {
  alertMessage.value = ''
  invalidFields.value = {}
}

function setAlert(message: string, type: AlertType): void {
  alertMessage.value = message
  alertType.value = type
}

function markInvalid(fields: FieldName[]): void {
  const next: Partial<Record<FieldName, boolean>> = {}
  for (const field of fields) {
    next[field] = true
  }
  invalidFields.value = next
}

function focusField(field: FieldName): void {
  if (activeTab.value === 'login') {
    if (field === 'username') loginUsernameRef.value?.focus()
    else if (field === 'password') loginPasswordRef.value?.focus()
    return
  }
  if (field === 'username') registerUsernameRef.value?.focus()
  else if (field === 'password') registerPasswordRef.value?.focus()
  else registerConfirmRef.value?.focus()
}

async function focusFirstField(): Promise<void> {
  await nextTick()
  focusField('username')
}

function selectTab(tab: AuthTab, moveFocus = false): void {
  if (tab === 'register' && !props.allowRegister) return
  if (submitting.value) return

  const changed = activeTab.value !== tab
  activeTab.value = tab
  if (changed) {
    clearAlert()
    emit('tab-change', tab)
  }

  if (moveFocus) {
    void nextTick(() => {
      const target = tab === 'login' ? loginTabRef.value : registerTabRef.value
      target?.focus()
    })
  }
}

function onTabKeydown(event: KeyboardEvent): void {
  if (!props.allowRegister) return
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  event.preventDefault()
  selectTab(activeTab.value === 'login' ? 'register' : 'login', true)
}

const USERNAME_PATTERN = /^[A-Za-z0-9_.-]+$/

function validateUsername(raw: string): string | null {
  const username = raw.trim()
  if (!username) return '请输入用户名。'
  if (username.length < 3 || username.length > 32 || !USERNAME_PATTERN.test(username)) {
    return '用户名需为 3-32 位字母、数字、下划线、点或短横线。'
  }
  return null
}

function validatePassword(password: string): string | null {
  if (!password) return '请输入密码。'
  if (password.length < 8 || password.length > 128) return '密码长度需为 8-128 位。'
  return null
}

function failValidation(message: string, fields: FieldName[]): void {
  setAlert(message, 'error')
  markInvalid(fields)
  void nextTick(() => focusField(fields[0] ?? 'username'))
}

function showRequestError(error: unknown, fallbackFields: FieldName[] = []): void {
  if (error instanceof ApiError) {
    let fields: FieldName[] = []
    if (error.status === 422) {
      fields = validationFields(error.payload).filter(
        (field): field is FieldName =>
          field === 'username' || field === 'password' || field === 'confirm',
      )
    } else if (error.status === 401 || error.status === 409) {
      fields = fallbackFields
    }
    setAlert(error.message, 'error')
    markInvalid(fields)
    if (fields.length > 0) {
      void nextTick(() => focusField(fields[0] ?? 'username'))
    }
    return
  }

  setAlert('请求失败，请稍后重试。', 'error')
}

async function submitLogin(): Promise<void> {
  if (submitting.value) return
  clearAlert()

  const username = loginForm.username.trim()
  const usernameError = validateUsername(username)
  if (usernameError) {
    failValidation(usernameError, ['username'])
    return
  }

  const passwordError = validatePassword(loginForm.password)
  if (passwordError) {
    failValidation(passwordError, ['password'])
    return
  }

  submitting.value = true
  try {
    const session = await auth.login(username, loginForm.password, remember.value)
    if (disposed) return
    emit('success', session)
  } catch (error) {
    if (disposed) return
    // 401 不区分「用户不存在」与「密码错误」，两个字段一起染危险浅底。
    showRequestError(error, ['username', 'password'])
  } finally {
    if (!disposed) submitting.value = false
  }
}

async function submitRegister(): Promise<void> {
  if (submitting.value) return
  clearAlert()

  const username = registerForm.username.trim()
  const usernameError = validateUsername(username)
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

  submitting.value = true
  try {
    await auth.register(username, registerForm.password)
    if (disposed) return

    registerForm.password = ''
    registerForm.confirm = ''
    loginForm.username = username
    loginForm.password = ''
    activeTab.value = 'login'
    invalidFields.value = {}
    setAlert(`账号「${username}」注册成功，请登录。`, 'success')
    emit('registered', username)
    emit('tab-change', 'login')

    await nextTick()
    if (!disposed) loginPasswordRef.value?.focus()
  } catch (error) {
    if (disposed) return
    showRequestError(error, ['username'])
  } finally {
    if (!disposed) submitting.value = false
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
  remember.value = props.rememberDefault
  activeTab.value = props.allowRegister && props.initialTab === 'register' ? 'register' : 'login'
  clearAlert()
}

defineExpose({ focus, reset })

onMounted(() => {
  if (props.autofocus) {
    void focusFirstField()
  }
})
</script>

<template>
  <section
    class="sn-login-card"
    :class="{ 'is-flat': props.flat, 'is-busy': submitting }"
    :aria-busy="submitting"
  >
    <h2 class="sn-title">{{ title }}</h2>
    <p class="sn-subtitle">{{ subtitle }}</p>

    <div v-if="props.allowRegister" class="sn-tabs" role="tablist" aria-label="登录或注册">
      <button
        :id="loginTabId"
        ref="loginTabRef"
        class="sn-tab"
        :class="{ 'is-on': !isRegister }"
        type="button"
        role="tab"
        :aria-selected="!isRegister"
        :aria-controls="loginPanelId"
        :tabindex="isRegister ? -1 : 0"
        :disabled="submitting"
        @click="selectTab('login')"
        @keydown="onTabKeydown"
      >
        登录
      </button>
      <button
        :id="registerTabId"
        ref="registerTabRef"
        class="sn-tab"
        :class="{ 'is-on': isRegister }"
        type="button"
        role="tab"
        :aria-selected="isRegister"
        :aria-controls="registerPanelId"
        :tabindex="isRegister ? 0 : -1"
        :disabled="submitting"
        @click="selectTab('register')"
        @keydown="onTabKeydown"
      >
        注册
      </button>
    </div>

    <div
      v-if="!isRegister"
      :id="loginPanelId"
      :role="props.allowRegister ? 'tabpanel' : undefined"
      :aria-labelledby="props.allowRegister ? loginTabId : undefined"
    >
      <form class="sn-form" novalidate @submit.prevent="submitLogin">
        <div class="sn-field">
          <label class="sn-label" :for="loginUsernameId">用户名</label>
          <input
            :id="loginUsernameId"
            ref="loginUsernameRef"
            v-model="loginForm.username"
            class="sn-input"
            :class="{ 'is-invalid': isInvalid('username') }"
            type="text"
            name="username"
            placeholder="输入用户名"
            autocomplete="username"
            :disabled="submitting"
            :aria-invalid="isInvalid('username') || undefined"
            :aria-describedby="errorDescribedBy"
            @input="clearAlert"
          />
        </div>

        <PasswordField
          :id="loginPasswordId"
          ref="loginPasswordRef"
          v-model="loginForm.password"
          label="密码"
          placeholder="输入密码"
          autocomplete="current-password"
          name="password"
          :disabled="submitting"
          :invalid="isInvalid('password')"
          :described-by="errorDescribedBy"
          @input="clearAlert"
        />

        <label class="sn-check">
          <input v-model="remember" type="checkbox" :disabled="submitting" />
          <span>记住我</span>
        </label>

        <div :id="alertId" class="sn-alert" :class="alertClass" role="alert" aria-live="polite">
          <span v-if="alertVisible" class="sn-alert-mark" aria-hidden="true"></span>
          <span>{{ alertMessage }}</span>
        </div>

        <button class="sn-submit" type="submit" :disabled="submitting">
          <svg
            v-if="submitting"
            class="sn-spinner"
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="8" cy="8" r="6.2" stroke="currentColor" stroke-opacity=".35" stroke-width="2" />
            <path
              d="M14.2 8a6.2 6.2 0 0 0-6.2-6.2"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
            />
          </svg>
          <span>{{ submitting ? busyLabel : submitLabel }}</span>
        </button>

        <p v-if="props.allowRegister" class="sn-switch">
          还没有账号？
          <button class="sn-link" type="button" :disabled="submitting" @click="selectTab('register')">
            注册
          </button>
        </p>
        <p class="sn-legal">登录即表示同意《用户协议》与《隐私政策》</p>
      </form>
    </div>

    <div
      v-else
      :id="registerPanelId"
      role="tabpanel"
      :aria-labelledby="registerTabId"
    >
      <form class="sn-form" novalidate @submit.prevent="submitRegister">
        <div class="sn-field">
          <label class="sn-label" :for="registerUsernameId">用户名</label>
          <input
            :id="registerUsernameId"
            ref="registerUsernameRef"
            v-model="registerForm.username"
            class="sn-input"
            :class="{ 'is-invalid': isInvalid('username') }"
            type="text"
            name="username"
            placeholder="3-32 位字母、数字、_ . -"
            autocomplete="username"
            :disabled="submitting"
            :aria-invalid="isInvalid('username') || undefined"
            :aria-describedby="errorDescribedBy"
            @input="clearAlert"
          />
        </div>

        <PasswordField
          :id="registerPasswordId"
          ref="registerPasswordRef"
          v-model="registerForm.password"
          label="密码"
          placeholder="至少 8 位"
          autocomplete="new-password"
          name="password"
          :disabled="submitting"
          :invalid="isInvalid('password')"
          :described-by="errorDescribedBy"
          @input="clearAlert"
        />

        <PasswordField
          :id="registerConfirmId"
          ref="registerConfirmRef"
          v-model="registerForm.confirm"
          label="确认密码"
          placeholder="再输入一次"
          autocomplete="new-password"
          name="confirm"
          :disabled="submitting"
          :invalid="isInvalid('confirm')"
          :described-by="errorDescribedBy"
          @input="clearAlert"
        />

        <p class="sn-hint">用户名不支持中文和空格，注册后不可修改</p>

        <div :id="alertId" class="sn-alert" :class="alertClass" role="alert" aria-live="polite">
          <span v-if="alertVisible" class="sn-alert-mark" aria-hidden="true"></span>
          <span>{{ alertMessage }}</span>
        </div>

        <button class="sn-submit" type="submit" :disabled="submitting">
          <svg
            v-if="submitting"
            class="sn-spinner"
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="8" cy="8" r="6.2" stroke="currentColor" stroke-opacity=".35" stroke-width="2" />
            <path
              d="M14.2 8a6.2 6.2 0 0 0-6.2-6.2"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
            />
          </svg>
          <span>{{ submitting ? busyLabel : submitLabel }}</span>
        </button>

        <p class="sn-switch">
          已有账号？
          <button class="sn-link" type="button" :disabled="submitting" @click="selectTab('login')">
            登录
          </button>
        </p>
        <p class="sn-legal">注册即表示同意《用户协议》与《隐私政策》</p>
      </form>
    </div>
  </section>
</template>

<style scoped>
.sn-login-card {
  box-sizing: border-box;
  width: 100%;
  max-width: 440px;
  padding: 40px;
  border-radius: var(--sn-r-card, 14px);
  background: linear-gradient(
    180deg,
    var(--sn-surface-top, #1c1c1e) 0%,
    var(--sn-surface, #19191b) 100%
  );
  box-shadow: var(--sn-shadow-card, 0 22px 56px rgba(0, 0, 0, 0.42));
  color: var(--sn-text, #ededed);
  color-scheme: dark;
  font-family: var(--sn-font, "Inter", "Segoe UI Variable Text", "Segoe UI", "PingFang SC",
    "HarmonyOS Sans SC", "Microsoft YaHei", system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
  animation: sn-card-fade-in 320ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)) both;
}

.sn-login-card.is-flat {
  background: var(--sn-surface, #19191b);
  box-shadow: none;
}

.sn-login-card,
.sn-login-card * {
  box-sizing: border-box;
}

.sn-title {
  margin: 0 0 6px;
  font-size: 19px;
  line-height: 1.35;
  font-weight: var(--sn-w-medium, 460);
  letter-spacing: -0.005em;
  color: var(--sn-text, #ededed);
}

.sn-subtitle {
  margin: 0 0 24px;
  font-size: 12.5px;
  line-height: 1.6;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-text-3, #85858b);
}

.sn-tabs {
  display: flex;
  gap: 4px;
  padding: 4px;
  border-radius: 10px;
  background: var(--sn-step-1, #0f0f10);
  margin-bottom: 24px;
}

.sn-tab {
  position: relative;
  flex: 1;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: var(--sn-r-tab, 7px);
  background: none;
  color: var(--sn-text-3, #85858b);
  font: inherit;
  font-size: 13.5px;
  font-weight: var(--sn-w-medium, 460);
  cursor: pointer;
  transition:
    background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-tab:hover:not(:disabled) {
  color: var(--sn-text-2, #a1a1a6);
}

.sn-tab.is-on {
  color: var(--sn-text, #ededed);
  background: var(--sn-step-2, #232325);
}

.sn-tab.is-on::after {
  content: "";
  position: absolute;
  left: 50%;
  bottom: 5px;
  width: 16px;
  height: 2px;
  border-radius: 1px;
  background: var(--sn-accent, #e2603c);
  transform: translateX(-50%);
}

.sn-tab:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

.sn-tab:disabled {
  cursor: default;
}

.sn-form {
  margin: 0;
}

.sn-field {
  display: block;
  margin: 0 0 18px;
}

.sn-label {
  display: block;
  margin-bottom: 8px;
  font-size: 12px;
  font-weight: var(--sn-w-medium, 460);
  color: var(--sn-text-2, #a1a1a6);
}

.sn-input {
  width: 100%;
  height: 44px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--sn-r-ctl, 8px);
  background: var(--sn-step-1, #0f0f10);
  color: var(--sn-text, #ededed);
  font: inherit;
  font-size: 14px;
  font-weight: var(--sn-w-body, 380);
  transition:
    background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    box-shadow 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-input::placeholder {
  color: var(--sn-text-3, #85858b);
}

.sn-input:hover:not(:disabled) {
  background: #1d1d1f;
}

.sn-input:focus {
  outline: none;
  background: #1f1f22;
  box-shadow:
    0 0 0 2px rgba(226, 96, 60, 0.62),
    0 0 0 6px rgba(226, 96, 60, 0.14);
}

.sn-input:disabled {
  cursor: default;
}

.sn-input.is-invalid,
.sn-input.is-invalid:hover:not(:disabled) {
  background: var(--sn-danger-soft, rgba(229, 72, 77, 0.14));
}

.sn-check {
  display: flex;
  align-items: center;
  gap: 9px;
  margin: -2px 0 18px;
  font-size: 12.5px;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-text-2, #a1a1a6);
  cursor: pointer;
  user-select: none;
}

.sn-check input {
  appearance: none;
  -webkit-appearance: none;
  position: relative;
  flex: none;
  width: 16px;
  height: 16px;
  margin: 0;
  border: 0;
  border-radius: var(--sn-r-check, 4px);
  background: var(--sn-step-3, #2a2a2d);
  cursor: pointer;
  transition: background-color 160ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-check input:hover:not(:disabled) {
  background: var(--sn-step-4, #333336);
}

.sn-check input:checked {
  background: var(--sn-accent, #e2603c);
}

.sn-check input:checked::after {
  content: "";
  position: absolute;
  left: 4.5px;
  top: 1px;
  width: 4px;
  height: 8px;
  border-right: 2px solid var(--sn-accent-ink, #1b1009);
  border-bottom: 2px solid var(--sn-accent-ink, #1b1009);
  transform: rotate(42deg);
  animation: sn-tick 300ms var(--sn-ease-like, cubic-bezier(0.34, 1.56, 0.64, 1)) both;
}

.sn-check input:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

.sn-check input:disabled {
  cursor: default;
}

.sn-alert {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 44px;
  margin-bottom: 16px;
  padding: 0 12px;
  border-radius: var(--sn-r-ctl, 8px);
  font-size: 12px;
  font-weight: var(--sn-w-body, 380);
  line-height: 1.4;
  visibility: hidden;
}

.sn-alert.is-error {
  visibility: visible;
  background: var(--sn-danger-soft, rgba(229, 72, 77, 0.14));
  color: var(--sn-danger-text, #f0a3a6);
}

.sn-alert.is-success {
  visibility: visible;
  background: var(--sn-success-soft, rgba(76, 195, 138, 0.12));
  color: var(--sn-success, #4cc38a);
}

.sn-alert-mark {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.sn-submit {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  height: 48px;
  border: 0;
  border-radius: var(--sn-r-ctl, 8px);
  background: var(--sn-paper, #ededed);
  color: var(--sn-paper-ink, #101011);
  font: inherit;
  font-size: 15px;
  font-weight: var(--sn-w-medium, 460);
  letter-spacing: 0.02em;
  cursor: pointer;
  transition:
    background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    transform 140ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-submit:hover:not(:disabled) {
  background: var(--sn-paper-hover, #f7f7f7);
}

.sn-submit:active:not(:disabled) {
  transform: translateY(1px);
}

.sn-submit:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 3px;
}

.sn-submit:disabled {
  background: #2e2e31;
  color: #8e8e93;
  cursor: progress;
}

.sn-spinner {
  flex: none;
  animation: sn-spin 700ms linear infinite;
}

.sn-switch {
  margin: 18px 0 0;
  text-align: center;
  font-size: 12.5px;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-text-3, #85858b);
}

.sn-link {
  display: inline;
  padding: 0;
  border: 0;
  border-radius: 2px;
  background: none;
  color: var(--sn-text, #ededed);
  font: inherit;
  font-weight: var(--sn-w-medium, 460);
  cursor: pointer;
  transition: color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-link:hover:not(:disabled) {
  color: #fff;
}

.sn-link:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 3px;
}

.sn-link:disabled {
  cursor: default;
}

.sn-legal {
  margin: 14px 0 0;
  text-align: center;
  font-size: 11px;
  line-height: 1.6;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-text-3, #85858b);
}

.sn-hint {
  margin: -4px 0 14px;
  font-size: 11px;
  line-height: 1.55;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-text-3, #85858b);
}

.sn-login-card.is-busy :deep(.sn-input) {
  opacity: 0.5;
}

.sn-login-card.is-busy .sn-check {
  opacity: 0.5;
}

@keyframes sn-card-fade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes sn-spin {
  to {
    transform: rotate(360deg);
  }
}

@keyframes sn-tick {
  from {
    transform: rotate(42deg) scale(0.45);
    opacity: 0.35;
  }
  to {
    transform: rotate(42deg) scale(1);
    opacity: 1;
  }
}

@media (max-width: 480px) {
  .sn-login-card {
    padding: 24px;
  }

  .sn-tab {
    height: 40px;
  }

  .sn-input {
    height: 46px;
  }

  .sn-submit {
    height: 50px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sn-login-card,
  .sn-check input:checked::after,
  .sn-spinner {
    animation: none;
  }

  .sn-submit {
    transition: none;
  }
}
</style>
