<script setup lang="ts">
import { useToastHostLogic } from './ToastHost'

const { activeToast, toastRole, toastToneClass } = useToastHostLogic()
</script>

<template>
  <output
    v-if="activeToast"
    class="toast-banner"
    :class="toastToneClass"
    :role="toastRole"
    aria-live="polite"
  >
    {{ activeToast.text }}
  </output>
</template>

<style scoped src="./ToastHost.css"></style>
