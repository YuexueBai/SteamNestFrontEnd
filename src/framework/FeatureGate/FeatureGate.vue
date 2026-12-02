<script setup lang="ts">
import { type FeatureGateProps, useFeatureGateLogic } from './FeatureGate'

const props = withDefaults(defineProps<FeatureGateProps>(), {
  title: '',
  disabledText: '该服务暂未开放。',
})

const {
  isCheckingFeature,
  hasLoadError,
  isFeatureEnabled,
  loadErrorMessage,
  retryFeatureCheck,
} = useFeatureGateLogic(props)
</script>

<template>
  <slot v-if="isFeatureEnabled" />

  <section v-else class="feature-gate" aria-live="polite">
    <h1 v-if="props.title" class="feature-gate__title">{{ props.title }}</h1>
    <article class="feature-gate__panel">
      <p v-if="isCheckingFeature" class="feature-gate__message">正在检查服务状态…</p>
      <template v-else-if="hasLoadError">
        <p class="feature-gate__message" role="alert">
          {{ loadErrorMessage }}
        </p>
        <button
          class="feature-gate__retry-button"
          type="button"
          @click="retryFeatureCheck"
        >
          重新检查
        </button>
      </template>
      <p v-else class="feature-gate__message">{{ props.disabledText }}</p>
    </article>
  </section>
</template>

<style scoped src="./FeatureGate.css"></style>
