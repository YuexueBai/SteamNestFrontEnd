<script setup lang="ts">
import { usePasswordFieldLogic, type PasswordFieldProps } from './PasswordField'

const props = withDefaults(defineProps<PasswordFieldProps>(), {
  placeholder: '',
  autocomplete: 'current-password',
  name: undefined,
  disabled: false,
  invalid: false,
  describedBy: undefined,
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
  input: [event: Event]
}>()

const {
  isPasswordVisible,
  handlePasswordInput,
  togglePasswordVisibility,
  focus,
} = usePasswordFieldLogic({
  onUpdateModelValue: (value) => emit('update:modelValue', value),
  onInput: (event) => emit('input', event),
})

defineExpose({ focus })
</script>

<template>
  <div class="password-field">
    <label class="password-field__label" :for="props.id">{{ props.label }}</label>
    <div class="password-field__control">
      <input
        :id="props.id"
        ref="passwordInputRef"
        class="password-field__input sn-input"
        :class="{ 'sn-input--invalid': props.invalid }"
        :type="isPasswordVisible ? 'text' : 'password'"
        :value="props.modelValue"
        :name="props.name"
        :placeholder="props.placeholder"
        :autocomplete="props.autocomplete"
        :disabled="props.disabled"
        :aria-invalid="props.invalid || undefined"
        :aria-describedby="props.describedBy || undefined"
        @input="handlePasswordInput"
      />
      <button
        class="password-field__toggle-button sn-focus"
        type="button"
        :aria-label="isPasswordVisible ? '隐藏密码' : '显示密码'"
        :aria-pressed="isPasswordVisible"
        :disabled="props.disabled"
        @click="togglePasswordVisibility"
      >
        <svg
          v-if="isPasswordVisible"
          width="18"
          height="18"
          viewBox="0 0 18 18"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M1.5 9S4.2 4.2 9 4.2 16.5 9 16.5 9 13.8 13.8 9 13.8 1.5 9 1.5 9Z" />
          <circle cx="9" cy="9" r="2.1" />
          <path d="M3.2 3.2 14.8 14.8" />
        </svg>
        <svg
          v-else
          width="18"
          height="18"
          viewBox="0 0 18 18"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M1.5 9S4.2 4.2 9 4.2 16.5 9 16.5 9 13.8 13.8 9 13.8 1.5 9 1.5 9Z" />
          <circle cx="9" cy="9" r="2.1" />
        </svg>
      </button>
    </div>
  </div>
</template>

<style scoped src="./PasswordField.css"></style>
