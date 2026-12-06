<script setup lang="ts">
import { type RingDotLoaderProps, useRingDotLoaderLogic } from './RingDotLoader'

const props = withDefaults(defineProps<RingDotLoaderProps>(), {
  size: 28,
  dotSize: 5,
})

const { dotIndices, containerStyle } = useRingDotLoaderLogic(props)
</script>

<template>
  <span class="ring-dot-loader" :style="containerStyle" aria-hidden="true">
    <span
      v-for="index in dotIndices"
      :key="index"
      class="ring-dot-loader__dot"
      :style="{ '--dot-index': index }"
    />
  </span>
</template>

<style scoped src="./RingDotLoader.css"></style>
