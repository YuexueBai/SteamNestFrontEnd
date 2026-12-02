<script setup lang="ts">
import { useSteamBindPreviewLogic, type SteamBindPreviewProps } from './SteamBindPreview'

const props = defineProps<SteamBindPreviewProps>()

const {
  isAvatarLoadFailed,
  avatarSource,
  displayName,
  avatarInitial,
  safeProfileUrl,
  handleAvatarError,
} = useSteamBindPreviewLogic(props)
</script>

<template>
  <article class="steam-bind-preview" aria-label="Steam 账号预览">
    <span class="steam-bind-preview__avatar" aria-hidden="true">
      <img
        v-if="avatarSource && !isAvatarLoadFailed"
        :src="avatarSource"
        alt=""
        loading="lazy"
        decoding="async"
        referrerpolicy="no-referrer"
        @error="handleAvatarError"
      />
      <span v-else>{{ avatarInitial }}</span>
    </span>

    <div class="steam-bind-preview__details">
      <strong class="steam-bind-preview__name">{{ displayName }}</strong>
      <span class="steam-bind-preview__steam-id">{{ props.preview.steam_id }}</span>
      <a
        v-if="safeProfileUrl"
        class="steam-bind-preview__profile-link"
        :href="safeProfileUrl"
        :title="safeProfileUrl"
        target="_blank"
        rel="noopener noreferrer"
      >
        {{ safeProfileUrl }} ↗
      </a>
    </div>
  </article>
</template>

<style scoped src="./SteamBindPreview.css"></style>
