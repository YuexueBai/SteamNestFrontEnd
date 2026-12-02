<script setup lang="ts">
import { type SmartImageProps, useSmartImageLogic } from './SmartImage'

const props = withDefaults(defineProps<SmartImageProps>(), {
  fallbackText: '?',
  ready: true,
  fit: 'cover',
  alt: '',
})

const {
  isImageLoaded,
  currentImageUrl,
  fallbackInitial,
  handleImageLoad,
  handleImageError,
} = useSmartImageLogic(props)
</script>

<template>
  <span class="smart-image">
    <span
      v-if="!isImageLoaded || !currentImageUrl"
      class="smart-image__fallback"
      aria-hidden="true"
    >
      {{ fallbackInitial }}
    </span>
    <img
      v-if="currentImageUrl"
      class="smart-image__media"
      :class="{
        'smart-image__media--loaded': isImageLoaded,
        'smart-image__media--contain': props.fit === 'contain',
      }"
      :src="currentImageUrl"
      :alt="props.alt"
      loading="lazy"
      decoding="async"
      @load="handleImageLoad"
      @error="handleImageError"
    />
  </span>
</template>

<style scoped src="./SmartImage.css"></style>
