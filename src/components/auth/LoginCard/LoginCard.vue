<script setup lang="ts">
import type { AuthSession, AuthTab } from '@/types/auth'

import PasswordField from '../PasswordField/PasswordField.vue'
import { useLoginCardLogic, type LoginCardProps } from './LoginCard'

const props = withDefaults(defineProps<LoginCardProps>(), {
  initialTab: 'login',
  allowRegister: true,
  flat: false,
  rememberDefault: true,
  autofocus: true,
})

const emit = defineEmits<{
  success: [session: AuthSession]
  registered: [username: string]
  'tab-change': [tab: AuthTab]
}>()

const {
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
} = useLoginCardLogic(props, {
  onSuccess: (session) => emit('success', session),
  onRegistered: (username) => emit('registered', username),
  onTabChange: (tab) => emit('tab-change', tab),
})

defineExpose({ focus, reset })
</script>

<template>
  <section
    class="login-card"
    :class="{ 'login-card--flat': props.flat, 'login-card--busy': isSubmitting }"
    :aria-busy="isSubmitting"
  >
    <div v-if="props.allowRegister" class="login-card__tabs" role="tablist" aria-label="登录或注册">
      <button
        :id="loginTabId"
        ref="loginTabButtonRef"
        class="login-card__tab"
        :class="{ 'login-card__tab--active': !isRegisterMode }"
        type="button"
        role="tab"
        :aria-selected="!isRegisterMode"
        :aria-controls="loginPanelId"
        :tabindex="isRegisterMode ? -1 : 0"
        :disabled="isSubmitting"
        @click="selectTab('login')"
        @keydown="handleTabKeydown"
      >
        登录
      </button>
      <button
        :id="registerTabId"
        ref="registerTabButtonRef"
        class="login-card__tab"
        :class="{ 'login-card__tab--active': isRegisterMode }"
        type="button"
        role="tab"
        :aria-selected="isRegisterMode"
        :aria-controls="registerPanelId"
        :tabindex="isRegisterMode ? 0 : -1"
        :disabled="isSubmitting"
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
            class="login-card__input"
            :class="{ 'login-card__input--invalid': isFieldInvalid('username') }"
            type="text"
            name="username"
            placeholder="输入用户名"
            autocomplete="username"
            :disabled="isSubmitting"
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
          :disabled="isSubmitting"
          :invalid="isFieldInvalid('password')"
          :described-by="errorDescribedById"
          @input="clearAlert"
        />

        <label class="login-card__remember">
          <input v-model="rememberMe" class="sn-tick" type="checkbox" :disabled="isSubmitting" />
          <span>记住我</span>
        </label>

        <output :id="alertId" class="login-card__alert" :class="alertClasses" role="alert" aria-live="polite">
          <span v-if="hasAlertMessage" class="login-card__alert-indicator" aria-hidden="true"></span>
          <span>{{ alertMessage }}</span>
        </output>

        <button class="login-card__submit" type="submit" :disabled="isSubmitting">
          <svg
            v-if="isSubmitting"
            class="login-card__spinner"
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
      <form class="login-card__form" novalidate @submit.prevent="submitRegister">
        <div class="login-card__field">
          <label class="login-card__label" :for="registerUsernameId">用户名</label>
          <input
            :id="registerUsernameId"
            ref="registerUsernameInputRef"
            v-model="registerForm.username"
            class="login-card__input"
            :class="{ 'login-card__input--invalid': isFieldInvalid('username') }"
            type="text"
            name="username"
            placeholder="3-32 位字母、数字、_ . -"
            autocomplete="username"
            :disabled="isSubmitting"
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
          :disabled="isSubmitting"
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
          :disabled="isSubmitting"
          :invalid="isFieldInvalid('confirm')"
          :described-by="errorDescribedById"
          @input="clearAlert"
        />

        <output :id="alertId" class="login-card__alert" :class="alertClasses" role="alert" aria-live="polite">
          <span v-if="hasAlertMessage" class="login-card__alert-indicator" aria-hidden="true"></span>
          <span>{{ alertMessage }}</span>
        </output>

        <button class="login-card__submit" type="submit" :disabled="isSubmitting">
          <svg
            v-if="isSubmitting"
            class="login-card__spinner"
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
          <span>{{ isSubmitting ? busyButtonLabel : submitButtonLabel }}</span>
        </button>

        <p class="login-card__legal">注册即表示同意《用户协议》与《隐私政策》</p>
      </form>
    </div>
  </section>
</template>

<style scoped src="./LoginCard.css"></style>
