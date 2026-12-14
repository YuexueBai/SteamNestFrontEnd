<script setup lang="ts">
import type { AuthSession, AuthTab } from '@/types/auth'

import PasswordField from '../PasswordField/PasswordField.vue'
import { useLoginCardLogic, type LoginCardProps } from './LoginCard'

const props = withDefaults(defineProps<LoginCardProps>(), {
  initialTab: 'login', allowRegister: true, flat: false, embedded: false, rememberDefault: true, autofocus: true,
})
const emit = defineEmits<{ success: [session: AuthSession]; registered: [username: string]; 'tab-change': [tab: AuthTab] }>()
const {
  authConfig, registerForm, rememberMe, isSubmitting, isSendingCode, isBusy, alertMessage,
  ids, loginFields, registerFields, emailFields, isRegisterMode, isEmailStep, stepTransitionName,
  trimmedRegisterUsername, cooldownRemaining, sendCodeButtonLabel, emailVerifyHint, submitButtonLabel,
  busyButtonLabel, hasAlertMessage, alertClasses, errorDescribedById, isFieldInvalid, clearAlert, selectTab,
  handleTabKeydown, backToRegisterCredentials, flushPendingFocus, submitLogin, submitRegisterCredentials,
  requestEmailCode, submitRegisterEmail, focus, reset, setFieldRef, credentialValue, updateCredentialField,
  handleCredentialInput,
} = useLoginCardLogic(props, {
  onSuccess: (session) => emit('success', session),
  onRegistered: (username) => emit('registered', username),
  onTabChange: (tab) => emit('tab-change', tab),
})
defineExpose({ focus, reset })
</script>

<template>
  <section class="login-card sn-dialog-surface" :class="{ 'login-card--flat': props.flat, 'login-card--embedded': props.embedded, 'login-card--busy': isBusy, 'login-card--email-step': isEmailStep }" :aria-busy="isBusy">
    <Transition name="login-card-back-fade">
      <button v-if="isEmailStep" class="login-card__back-button sn-icon-btn sn-focus" type="button" aria-label="返回上一步" title="返回上一步" :disabled="isBusy" @click="backToRegisterCredentials">
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M8.5 3.5 4 8l4.5 4.5" /><path d="M4.5 8h7.5" />
        </svg>
      </button>
    </Transition>
    <Transition :name="stepTransitionName" mode="out-in" @after-enter="flushPendingFocus">
      <div v-if="!isEmailStep" key="tabs-view" class="login-card__view">
        <div v-if="props.allowRegister" class="login-card__tabs" role="tablist" aria-label="登录或注册">
          <button :id="ids.loginTab" ref="loginTabButtonRef" class="login-card__tab sn-focus" :class="{ 'login-card__tab--active': !isRegisterMode }" type="button" role="tab" :aria-selected="!isRegisterMode"
            :aria-controls="ids.loginPanel" :tabindex="isRegisterMode ? -1 : 0" :disabled="isBusy" @click="selectTab('login')" @keydown="handleTabKeydown">登录</button>
          <button :id="ids.registerTab" ref="registerTabButtonRef" class="login-card__tab sn-focus" :class="{ 'login-card__tab--active': isRegisterMode }" type="button" role="tab" :aria-selected="isRegisterMode"
            :aria-controls="ids.registerPanel" :tabindex="isRegisterMode ? 0 : -1" :disabled="isBusy" @click="selectTab('register')" @keydown="handleTabKeydown">注册</button>
        </div>
        <div :id="isRegisterMode ? ids.registerPanel : ids.loginPanel" :key="isRegisterMode ? 'register-panel' : 'login-panel'" class="login-card__panel"
          :role="props.allowRegister ? 'tabpanel' : undefined" :aria-labelledby="props.allowRegister ? (isRegisterMode ? ids.registerTab : ids.loginTab) : undefined">
          <form class="login-card__form" novalidate @submit.prevent="isRegisterMode ? submitRegisterCredentials() : submitLogin()">
            <div v-for="field in (isRegisterMode ? registerFields : loginFields)" :key="field.key" class="login-card__field">
              <PasswordField v-if="field.password" :id="field.id" :ref="(el) => setFieldRef(field.key, el)" :model-value="credentialValue(field.key)"
                @update:model-value="(value) => updateCredentialField(field.key, value)" :label="field.label" :placeholder="field.placeholder"
                :autocomplete="field.autocomplete" :name="field.name" :disabled="isBusy" :invalid="isFieldInvalid(field.key)" :described-by="errorDescribedById" />
              <template v-else>
                <label class="login-card__label" :for="field.id">{{ field.label }}</label>
                <input :id="field.id" :ref="(el) => setFieldRef(field.key, el)" :value="credentialValue(field.key)" class="login-card__input sn-input" :class="{ 'sn-input--invalid': isFieldInvalid(field.key) }"
                  :type="field.type || 'text'" :name="field.name" :placeholder="field.placeholder" :autocomplete="field.autocomplete" :disabled="isBusy" :aria-invalid="isFieldInvalid(field.key) || undefined"
                  :aria-describedby="errorDescribedById" @input="handleCredentialInput(field.key, $event)" />
              </template>
            </div>
            <label v-if="!isRegisterMode" class="login-card__remember">
              <input v-model="rememberMe" class="sn-tick sn-focus" type="checkbox" :disabled="isBusy" /><span>记住我</span>
            </label>
            <output :id="ids.alert" class="login-card__alert" :class="alertClasses" role="alert" aria-live="polite">
              <span v-if="hasAlertMessage" class="login-card__alert-indicator" aria-hidden="true"></span>
              <span>{{ alertMessage }}</span>
            </output>
            <button class="login-card__submit sn-btn sn-btn--paper sn-focus sn-focus--3" type="submit" :disabled="isBusy">
              <svg v-if="isSubmitting" class="login-card__spinner" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <circle cx="8" cy="8" r="6.2" stroke="currentColor" stroke-opacity=".35" stroke-width="2" />
                <path d="M14.2 8a6.2 6.2 0 0 0-6.2-6.2" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
              </svg>
              <span>{{ isSubmitting ? busyButtonLabel : submitButtonLabel }}</span>
            </button>
            <p class="login-card__legal">{{ isRegisterMode ? '注册即表示同意《用户协议》与《隐私政策》' : '登录即表示同意《用户协议》与《隐私政策》' }}</p>
          </form>
        </div>
      </div>
      <div v-else key="email-step-view" class="login-card__view" role="region" :aria-labelledby="ids.registerEmailTitle">
        <header class="login-card__step-header">
          <h2 :id="ids.registerEmailTitle" class="login-card__step-title">邮箱验证</h2>
          <p class="login-card__step-subtitle">为账号「<span class="login-card__step-username">{{ trimmedRegisterUsername }}</span>」绑定邮箱</p>
        </header>
        <div class="login-card__panel">
          <form class="login-card__form" novalidate @submit.prevent="submitRegisterEmail">
            <div v-for="field in emailFields" :key="field.key" class="login-card__field">
              <label class="login-card__label" :for="field.id">{{ field.label }}</label>
              <div v-if="field.key === 'verificationCode'" class="login-card__code-row">
                <input :id="field.id" :ref="(el) => setFieldRef(field.key, el)" v-model="registerForm[field.key]" class="login-card__input login-card__code-input sn-input"
                  :class="{ 'sn-input--invalid': isFieldInvalid(field.key) }" type="text" :name="field.name" inputmode="numeric" :maxlength="authConfig.codeLength" :placeholder="`${authConfig.codeLength} 位数字验证码`"
                  :autocomplete="field.autocomplete" :disabled="isBusy" :aria-invalid="isFieldInvalid(field.key) || undefined" :aria-describedby="errorDescribedById" @input="clearAlert" />
                <button class="login-card__code-button sn-btn sn-btn--secondary sn-focus" type="button" :disabled="isBusy || cooldownRemaining > 0" @click="requestEmailCode">
                  <svg v-if="isSendingCode" class="login-card__spinner" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <circle cx="8" cy="8" r="6.2" stroke="currentColor" stroke-opacity=".35" stroke-width="2" />
                    <path d="M14.2 8a6.2 6.2 0 0 0-6.2-6.2" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
                  </svg>
                  <span>{{ sendCodeButtonLabel }}</span>
                </button>
              </div>
              <input v-else :id="field.id" :ref="(el) => setFieldRef(field.key, el)" v-model="registerForm[field.key]" class="login-card__input sn-input" :class="{ 'sn-input--invalid': isFieldInvalid(field.key) }"
                :type="field.type || 'text'" :name="field.name" inputmode="email" :placeholder="field.placeholder" :autocomplete="field.autocomplete" :disabled="isBusy"
                :aria-invalid="isFieldInvalid(field.key) || undefined" :aria-describedby="errorDescribedById" @input="clearAlert" />
            </div>
            <p class="login-card__verify-hint">{{ emailVerifyHint }}</p>
            <output :id="ids.alert" class="login-card__alert" :class="alertClasses" role="alert" aria-live="polite">
              <span v-if="hasAlertMessage" class="login-card__alert-indicator" aria-hidden="true"></span>
              <span>{{ alertMessage }}</span>
            </output>
            <button class="login-card__submit sn-btn sn-btn--paper sn-focus sn-focus--3" type="submit" :disabled="isBusy">
              <svg v-if="isSubmitting" class="login-card__spinner" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <circle cx="8" cy="8" r="6.2" stroke="currentColor" stroke-opacity=".35" stroke-width="2" />
                <path d="M14.2 8a6.2 6.2 0 0 0-6.2-6.2" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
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
