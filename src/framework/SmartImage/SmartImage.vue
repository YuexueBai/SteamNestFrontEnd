<script setup lang="ts">
import { type SmartImageProps, useSmartImageLogic } from './SmartImage'

const props = withDefaults(defineProps<SmartImageProps>(), {
  fallbackText: '?',
  ready: true,
  fit: 'cover',
  alt: '',
})

const { displayedUrl, pendingUrl, fallbackInitial, handleImageLoad, handleImageError } =
  useSmartImageLogic(props)
</script>

<template>
  <span class="smart-image">
    <span v-if="!displayedUrl" class="smart-image__fallback" aria-hidden="true">
      {{ fallbackInitial }}
    </span>
    <img
      v-if="displayedUrl"
      class="smart-image__media"
      :class="{ 'smart-image__media--contain': props.fit === 'contain' }"
      :src="displayedUrl"
      :alt="props.alt"
      loading="lazy"
      decoding="async"
      referrerpolicy="no-referrer"
    />
    <img
      v-if="pendingUrl"
      class="smart-image__media smart-image__preload"
      :class="{ 'smart-image__media--contain': props.fit === 'contain' }"
      :src="pendingUrl"
      alt=""
      aria-hidden="true"
      loading="eager"
      decoding="async"
      referrerpolicy="no-referrer"
      @load="handleImageLoad"
      @error="handleImageError"
    />
  </span>
</template>

<style scoped src="./SmartImage.css"></style>
