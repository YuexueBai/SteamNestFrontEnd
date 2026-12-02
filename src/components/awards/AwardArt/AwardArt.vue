<script setup lang="ts">
import { SmartImage } from '@/framework'

import type { AwardArtProps } from './AwardArt'
import { useAwardArtLogic } from './AwardArt'

const props = withDefaults(defineProps<AwardArtProps>(), {
  animated: true,
  muted: false,
  size: 52,
  hovered: null,
})

const {
  imageSources,
  fallbackText,
  isAssetsReady,
  containerStyle,
  handleMouseEnter,
  handleMouseLeave,
} = useAwardArtLogic(props)
</script>

<template>
  <span
    class="award-art"
    :class="{ 'award-art--muted': props.muted }"
    :style="containerStyle"
    @mouseenter="handleMouseEnter"
    @mouseleave="handleMouseLeave"
  >
    <span class="award-art__canvas">
      <SmartImage
        :sources="imageSources"
        :fallback-text="fallbackText"
        :ready="isAssetsReady"
        fit="contain"
      />
    </span>
  </span>
</template>

<style scoped src="./AwardArt.css"></style>
