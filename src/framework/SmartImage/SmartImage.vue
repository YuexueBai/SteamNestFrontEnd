<script setup lang="ts">
import RingDotLoader from '../RingDotLoader/RingDotLoader.vue'
import { type SmartImageProps, useSmartImageLogic } from './SmartImage'

const props = withDefaults(defineProps<SmartImageProps>(), {
  fallbackText: '?',
  placeholder: 'initial',
  ready: true,
  fit: 'cover',
  alt: '',
})

const {
  displayedUrl,
  pendingUrl,
  fallbackInitial,
  showLoaderPlaceholder,
  handleImageLoad,
  handleImageError,
} = useSmartImageLogic(props)
</script>

<template>
  <span class="smart-image">
    <span v-if="!displayedUrl" class="smart-image__fallback" aria-hidden="true">
      <RingDotLoader
        v-if="showLoaderPlaceholder"
        class="smart-image__loader"
        :size="28"
        :dot-size="5"
      />
      <template v-else>{{ fallbackInitial }}</template>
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
      :loading="displayedUrl ? 'eager' : 'lazy'"
      decoding="async"
      referrerpolicy="no-referrer"
      @load="handleImageLoad"
      @error="handleImageError"
    />
  </span>
</template>

<style scoped src="./SmartImage.css"></style>
