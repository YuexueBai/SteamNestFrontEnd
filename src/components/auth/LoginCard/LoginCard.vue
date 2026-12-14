<script setup lang="ts">
import type { AuthSession, AuthTab } from '@/types/auth'

import PasswordField from '../PasswordField/PasswordField.vue'
import { useLoginCardLogic, type LoginCardProps } from './LoginCard'

const props = withDefaults(defineProps<LoginCardProps>(), {
  initialTab: 'login',
  allowRegister: true,
  flat: false,
  embedded: false,
  rememberDefault: true,
  autofocus: true,
})

const emit = defineEmits<{
  success: [session: AuthSession]
  registered: [username: string]
  'tab-change': [tab: AuthTab]
}>()

const {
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
} = useLoginCardLogic(props, {
  onSuccess: (session) => emit('success', session),
  onRegistered: (username) => emit('registered', username),
  onTabChange: (tab) => emit('tab-change', tab),
})

defineExpose({ focus, reset })
</script>

<template>
  <section
    class="login-card sn-dialog-surface"
    :class="{
      'login-card--flat': props.flat,
      'login-card--embedded': props.embedded,
      'login-card--busy': isBusy,
      'login-card--email-step': isEmailStep,
    }"
    :aria-busy="isBusy"
  >
    <Transition name="login-card-back-fade">
      <button
        v-if="isEmailStep"
        class="login-card__back-button sn-icon-btn sn-focus"
        type="button"
        aria-label="返回上一步"
        title="返回上一步"
        :disabled="isBusy"
        @click="backToRegisterCredentials"
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M8.5 3.5 4 8l4.5 4.5" />
          <path d="M4.5 8h7.5" />
        </svg>
      </button>
    </Transition>

    <Transition :name="stepTransitionName" mode="out-in" @after-enter="flushPendingFocus">
      <div v-if="!isEmailStep" key="tabs-view" class="login-card__view">
        <div
          v-if="props.allowRegister"
          class="login-card__tabs"
          role="tablist"
          aria-label="登录或注册"
        >
          <button
            :id="loginTabId"
            ref="loginTabButtonRef"
            class="login-card__tab sn-focus"
            :class="{ 'login-card__tab--active': !isRegisterMode }"
            type="button"
            role="tab"
            :aria-selected="!isRegisterMode"
            :aria-controls="loginPanelId"
            :tabindex="isRegisterMode ? -1 : 0"
            :disabled="isBusy"
            @click="selectTab('login')"
            @keydown="handleTabKeydown"
          >
            登录
          </button>
          <button
            :id="registerTabId"
            ref="registerTabButtonRef"
            class="login-card__tab sn-focus"
            :class="{ 'login-card__tab--active': isRegisterMode }"
            type="button"
            role="tab"
            :aria-selected="isRegisterMode"
            :aria-controls="registerPanelId"
            :tabindex="isRegisterMode ? 0 : -1"
            :disabled="isBusy"
            @click="selectTab('register')"
            @keydown="handleTabKeydown"
          >
            注册
          </button>
        </div>

        <div
          v-if="!isRegisterMode"
          :id="loginPanelId"
          class="login-card__panel"
          :role="props.allowRegister ? 'tabpanel' : undefined"
          :aria-labelledby="props.allowRegister ? loginTabId : undefined"
        >
          <form class="login-card__form" novalidate @submit.prevent="submitLogin">
            <div class="login-card__field">
              <label class="login-card__label" :for="loginUsernameId">用户名</label>
              <input
                :id="loginUsernameId"
                ref="loginUsernameInputRef"
                v-model="loginForm.username"
                class="login-card__input sn-input"
                :class="{ 'sn-input--invalid': isFieldInvalid('username') }"
                type="text"
                name="username"
                placeholder="输入用户名"
                autocomplete="username"
                :disabled="isBusy"
                :aria-invalid="isFieldInvalid('username') || undefined"
                :aria-describedby="errorDescribedById"
                @input="clearAlert"
              />
            </div>

            <PasswordField
              :id="loginPasswordId"
              ref="loginPasswordFieldRef"
              v-model="loginForm.password"
              label="密码"
              placeholder="输入密码"
              autocomplete="current-password"
              name="password"
              :disabled="isBusy"
              :invalid="isFieldInvalid('password')"
              :described-by="errorDescribedById"
              @input="clearAlert"
            />

            <label class="login-card__remember">
              <input v-model="rememberMe" class="sn-tick sn-focus" type="checkbox" :disabled="isBusy" />
              <span>记住我</span>
            </label>

            <output
              :id="alertId"
              class="login-card__alert"
              :class="alertClasses"
              role="alert"
              aria-live="polite"
            >
              <span
                v-if="hasAlertMessage"
                class="login-card__alert-indicator"
                aria-hidden="true"
              ></span>
              <span>{{ alertMessage }}</span>
            </output>

            <button class="login-card__submit sn-btn sn-btn--paper sn-focus sn-focus--3" type="submit" :disabled="isBusy">
              <svg
                v-if="isSubmitting"
                class="login-card__spinner"
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  cx="8"
                  cy="8"
                  r="6.2"
                  stroke="currentColor"
                  stroke-opacity=".35"
                  stroke-width="2"
                />
                <path
                  d="M14.2 8a6.2 6.2 0 0 0-6.2-6.2"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                />
              </svg>
              <span>{{ isSubmitting ? busyButtonLabel : submitButtonLabel }}</span>
            </button>

            <p class="login-card__legal">登录即表示同意《用户协议》与《隐私政策》</p>
          </form>
        </div>

        <div
          v-else
          :id="registerPanelId"
          class="login-card__panel"
          role="tabpanel"
          :aria-labelledby="registerTabId"
        >
          <form class="login-card__form" novalidate @submit.prevent="submitRegisterCredentials">
            <div class="login-card__field">
              <label class="login-card__label" :for="registerUsernameId">用户名</label>
              <input
                :id="registerUsernameId"
                ref="registerUsernameInputRef"
                v-model="registerForm.username"
                class="login-card__input sn-input"
                :class="{ 'sn-input--invalid': isFieldInvalid('username') }"
                type="text"
                name="username"
                placeholder="3-32 位字母、数字、_ . -"
                autocomplete="username"
                :disabled="isBusy"
                :aria-invalid="isFieldInvalid('username') || undefined"
                :aria-describedby="errorDescribedById"
                @input="clearAlert"
              />
            </div>

            <PasswordField
              :id="registerPasswordId"
              ref="registerPasswordFieldRef"
              v-model="registerForm.password"
              label="密码"
              placeholder="至少 8 位"
              autocomplete="new-password"
              name="password"
              :disabled="isBusy"
              :invalid="isFieldInvalid('password')"
              :described-by="errorDescribedById"
              @input="clearAlert"
            />

            <PasswordField
              :id="registerConfirmId"
              ref="registerConfirmFieldRef"
              v-model="registerForm.confirm"
              label="确认密码"
              placeholder="再输入一次"
              autocomplete="new-password"
              name="confirm"
              :disabled="isBusy"
              :invalid="isFieldInvalid('confirm')"
              :described-by="errorDescribedById"
              @input="clearAlert"
            />

            <output
              :id="alertId"
              class="login-card__alert"
              :class="alertClasses"
              role="alert"
              aria-live="polite"
            >
              <span
                v-if="hasAlertMessage"
                class="login-card__alert-indicator"
                aria-hidden="true"
              ></span>
              <span>{{ alertMessage }}</span>
            </output>

            <button class="login-card__submit sn-btn sn-btn--paper sn-focus sn-focus--3" type="submit" :disabled="isBusy">
              <svg
                v-if="isSubmitting"
                class="login-card__spinner"
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  cx="8"
                  cy="8"
                  r="6.2"
                  stroke="currentColor"
                  stroke-opacity=".35"
                  stroke-width="2"
                />
                <path
                  d="M14.2 8a6.2 6.2 0 0 0-6.2-6.2"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                />
              </svg>
              <span>{{ isSubmitting ? busyButtonLabel : submitButtonLabel }}</span>
            </button>

            <p class="login-card__legal">注册即表示同意《用户协议》与《隐私政策》</p>
          </form>
        </div>
      </div>

      <div
        v-else
        key="email-step-view"
        class="login-card__view"
        role="region"
        :aria-labelledby="registerEmailTitleId"
      >
        <header class="login-card__step-header">
          <h2 :id="registerEmailTitleId" class="login-card__step-title">邮箱验证</h2>
          <p class="login-card__step-subtitle">
            为账号「<span class="login-card__step-username">{{ trimmedRegisterUsername }}</span>」绑定邮箱
          </p>
        </header>

        <div class="login-card__panel">
          <form class="login-card__form" novalidate @submit.prevent="submitRegisterEmail">
            <div class="login-card__field">
              <label class="login-card__label" :for="registerEmailId">邮箱</label>
              <input
                :id="registerEmailId"
                ref="registerEmailInputRef"
                v-model="registerForm.email"
                class="login-card__input sn-input"
                :class="{ 'sn-input--invalid': isFieldInvalid('email') }"
                type="email"
                name="email"
                inputmode="email"
                placeholder="输入常用邮箱"
                autocomplete="email"
                :disabled="isBusy"
                :aria-invalid="isFieldInvalid('email') || undefined"
                :aria-describedby="errorDescribedById"
                @input="clearAlert"
              />
            </div>

            <div class="login-card__field">
              <label class="login-card__label" :for="registerCodeId">验证码</label>
              <div class="login-card__code-row">
                <input
                  :id="registerCodeId"
                  ref="registerCodeInputRef"
                  v-model="registerForm.verificationCode"
                  class="login-card__input login-card__code-input sn-input"
                  :class="{ 'sn-input--invalid': isFieldInvalid('verificationCode') }"
                  type="text"
                  name="verification_code"
                  inputmode="numeric"
                  :maxlength="authConfig.codeLength"
                  :placeholder="`${authConfig.codeLength} 位数字验证码`"
                  autocomplete="one-time-code"
                  :disabled="isBusy"
                  :aria-invalid="isFieldInvalid('verificationCode') || undefined"
                  :aria-describedby="errorDescribedById"
                  @input="clearAlert"
                />
                <button
                  class="login-card__code-button sn-btn sn-btn--secondary sn-focus"
                  type="button"
                  :disabled="isBusy || cooldownRemaining > 0"
                  @click="requestEmailCode"
                >
                  <svg
                    v-if="isSendingCode"
                    class="login-card__spinner"
                    width="14"
                    height="14"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                  >
                    <circle
                      cx="8"
                      cy="8"
                      r="6.2"
                      stroke="currentColor"
                      stroke-opacity=".35"
                      stroke-width="2"
                    />
                    <path
                      d="M14.2 8a6.2 6.2 0 0 0-6.2-6.2"
                      stroke="currentColor"
                      stroke-width="2"
                      stroke-linecap="round"
                    />
                  </svg>
                  <span>{{ sendCodeButtonLabel }}</span>
                </button>
              </div>
            </div>

            <p class="login-card__verify-hint">{{ emailVerifyHint }}</p>

            <output
              :id="alertId"
              class="login-card__alert"
              :class="alertClasses"
              role="alert"
              aria-live="polite"
            >
              <span
                v-if="hasAlertMessage"
                class="login-card__alert-indicator"
                aria-hidden="true"
              ></span>
              <span>{{ alertMessage }}</span>
            </output>

            <button class="login-card__submit sn-btn sn-btn--paper sn-focus sn-focus--3" type="submit" :disabled="isBusy">
              <svg
                v-if="isSubmitting"
                class="login-card__spinner"
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  cx="8"
                  cy="8"
                  r="6.2"
                  stroke="currentColor"
                  stroke-opacity=".35"
                  stroke-width="2"
                />
                <path
                  d="M14.2 8a6.2 6.2 0 0 0-6.2-6.2"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                />
              </svg>
              <span>{{ isSubmitting ? busyButtonLabel : submitButtonLabel }}</span>
            </button>

            <p class="login-card__legal">注册即表示同意《用户协议》与《隐私政策》</p>
          </form>
        </div>
      </div>
    </Transition>
  </section>
</template>

<style scoped src="./LoginCard.css"></style>
