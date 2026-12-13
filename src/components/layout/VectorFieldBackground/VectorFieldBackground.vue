<script setup lang="ts">
import { ref } from 'vue'

import { useVectorFieldBackground } from './VectorFieldBackground'

const canvasRef = ref<HTMLCanvasElement | null>(null)
useVectorFieldBackground(canvasRef)
</script>

<template>
  <canvas ref="canvasRef" class="vector-field-bg" aria-hidden="true" />
</template>

<style scoped src="./VectorFieldBackground.css"></style>
