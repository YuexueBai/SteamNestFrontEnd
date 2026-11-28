<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { SteamBindPreview } from '@/types/steam'

const props = defineProps<{
  preview: SteamBindPreview
}>()

const imageFailed = ref(false)

watch(
  () => [props.preview.steam_id, props.preview.avatar_url] as const,
  () => {
    imageFailed.value = false
  },
)

const avatarSrc = computed(() => props.preview.avatar_url?.trim() || '')
const displayName = computed(
  () => props.preview.personaname?.trim() || props.preview.steam_id,
)
const initial = computed(() => displayName.value.slice(0, 1).toUpperCase() || '?')

/** 资料链接只接受 http(s)，避免 javascript: 等伪协议。 */
const safeProfileUrl = computed(() => {
  const raw = props.preview.profile_url?.trim()
  if (!raw) return ''
  try {
    const url = new URL(raw)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : ''
  } catch {
    return ''
  }
})
</script>

<template>
  <div class="sn-preview-card">
    <span class="sn-preview-avatar" aria-hidden="true">
      <img
        v-if="avatarSrc && !imageFailed"
        :src="avatarSrc"
        alt=""
        loading="lazy"
        decoding="async"
        referrerpolicy="no-referrer"
        @error="imageFailed = true"
      />
      <span v-else>{{ initial }}</span>
    </span>

    <div class="sn-preview-meta">
      <div class="sn-preview-name">{{ displayName }}</div>
      <span class="sn-preview-id">{{ props.preview.steam_id }}</span>
      <a
        v-if="safeProfileUrl"
        class="sn-preview-link"
        :href="safeProfileUrl"
        :title="safeProfileUrl"
        target="_blank"
        rel="noopener noreferrer"
      >
        {{ safeProfileUrl }} ↗
      </a>
    </div>
  </div>
</template>

<style scoped>
.sn-preview-card {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px;
  border-radius: var(--sn-r-tile, 10px);
  background: var(--sn-step-1, #0f0f10);
  color: var(--sn-text, #ededed);
  font-family: var(--sn-font, "Inter", "Segoe UI Variable Text", "Segoe UI", "PingFang SC",
    "HarmonyOS Sans SC", "Microsoft YaHei", system-ui, sans-serif);
}

.sn-preview-card,
.sn-preview-card * {
  box-sizing: border-box;
}

.sn-preview-avatar {
  display: grid;
  flex: none;
  place-items: center;
  width: 44px;
  height: 44px;
  overflow: hidden;
  border-radius: 8px;
  background: var(--sn-step-3, #2a2a2d);
  color: var(--sn-text-2, #a1a1a6);
  font-size: 15px;
  font-weight: var(--sn-w-medium, 460);
}

.sn-preview-avatar img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.sn-preview-meta {
  min-width: 0;
}

.sn-preview-name {
  font-size: 14px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1.4;
  color: var(--sn-text, #ededed);
  overflow-wrap: anywhere;
}

.sn-preview-id {
  display: block;
  margin-top: 2px;
  font-family: var(--sn-mono, ui-monospace, Consolas, monospace);
  font-size: 11.5px;
  font-weight: var(--sn-w-body, 380);
  font-variant-numeric: tabular-nums;
  color: var(--sn-text-3, #85858b);
}

.sn-preview-link {
  display: block;
  max-width: 100%;
  margin-top: 2px;
  overflow: hidden;
  font-family: var(--sn-mono, ui-monospace, Consolas, monospace);
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--sn-text-2, #a1a1a6);
  text-decoration: underline;
  text-decoration-color: var(--sn-line-strong, rgba(237, 237, 237, 0.18));
  text-overflow: ellipsis;
  text-underline-offset: 2px;
  white-space: nowrap;
}

.sn-preview-link:hover {
  color: var(--sn-accent, #e2603c);
  text-decoration-color: var(--sn-accent, #e2603c);
}

.sn-preview-link:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .sn-preview-link {
    transition: none;
  }
}
</style>
