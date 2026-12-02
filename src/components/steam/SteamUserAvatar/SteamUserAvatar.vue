<script setup lang="ts">
import { SmartImage } from '@/framework'

import { useSteamUserAvatarLogic, type SteamUserAvatarProps } from './SteamUserAvatar'

const props = withDefaults(defineProps<SteamUserAvatarProps>(), {
  steamId: '',
  src: null,
  name: '',
  size: 34,
})

const { avatarSources, fallbackText, isAvatarReady, avatarSizeStyle } =
  useSteamUserAvatarLogic(props)
</script>

<template>
  <span class="steam-user-avatar" :style="avatarSizeStyle" aria-hidden="true">
    <SmartImage
      :sources="avatarSources"
      :fallback-text="fallbackText"
      :ready="isAvatarReady"
    />
  </span>
</template>

<style scoped src="./SteamUserAvatar.css"></style>
