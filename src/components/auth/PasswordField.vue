<script setup lang="ts">
import { nextTick, ref } from 'vue'

const props = withDefaults(
  defineProps<{
    id: string
    label: string
    modelValue: string
    placeholder?: string
    autocomplete?: string
    name?: string
    disabled?: boolean
    invalid?: boolean
    describedBy?: string
  }>(),
  {
    placeholder: '',
    autocomplete: 'current-password',
    name: undefined,
    disabled: false,
    invalid: false,
    describedBy: undefined,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  input: [event: Event]
}>()

const visible = ref(false)
const inputEl = ref<HTMLInputElement | null>(null)

function onInput(event: Event): void {
  const target = event.target as HTMLInputElement
  emit('update:modelValue', target.value)
  emit('input', event)
}

/** 切换可见性时保留光标位置，不丢焦点。 */
async function toggleVisibility(): Promise<void> {
  const el = inputEl.value
  const start = el?.selectionStart ?? null
  const end = el?.selectionEnd ?? null

  visible.value = !visible.value
  await nextTick()

  if (!el) return
  el.focus()
  if (start !== null && end !== null) {
    try {
      el.setSelectionRange(start, end)
    } catch {
      // 某些浏览器在 type 切换瞬间不允许设置选区，忽略即可。
    }
  }
}

function focus(): void {
  inputEl.value?.focus()
  inputEl.value?.select()
}

defineExpose({ focus })
</script>

<template>
  <div class="sn-field">
    <label class="sn-label" :for="props.id">{{ props.label }}</label>
    <div class="sn-input-wrap">
      <input
        :id="props.id"
        ref="inputEl"
        class="sn-input sn-input-password"
        :class="{ 'is-invalid': props.invalid }"
        :type="visible ? 'text' : 'password'"
        :value="props.modelValue"
        :name="props.name"
        :placeholder="props.placeholder"
        :autocomplete="props.autocomplete"
        :disabled="props.disabled"
        :aria-invalid="props.invalid || undefined"
        :aria-describedby="props.describedBy || undefined"
        @input="onInput"
      />
      <button
        class="sn-eye"
        type="button"
        :aria-label="visible ? '隐藏密码' : '显示密码'"
        :aria-pressed="visible"
        :disabled="props.disabled"
        @click="toggleVisibility"
      >
        <svg
          v-if="visible"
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

<style scoped>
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

.sn-input-wrap {
  position: relative;
  display: block;
}

.sn-input {
  box-sizing: border-box;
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

.sn-input-password {
  padding-right: 44px;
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

.sn-eye {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: none;
  color: var(--sn-text-3, #85858b);
  cursor: pointer;
  transition:
    color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-eye:hover:not(:disabled) {
  color: var(--sn-text-2, #a1a1a6);
  background: rgba(237, 237, 237, 0.06);
}

.sn-eye:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

.sn-eye:disabled {
  cursor: default;
}

@media (max-width: 480px) {
  .sn-input {
    height: 46px;
  }
}
</style>
