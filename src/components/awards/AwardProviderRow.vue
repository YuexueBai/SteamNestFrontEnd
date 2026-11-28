<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'

import { useAwardAssetsStore } from '@/stores/awardAssets'
import type { AwardProviderView } from '@/types/awards'
import {
  AWARD_PROVIDER_REASON_LABELS,
  formatPoints,
  providerAvatarUrl,
} from '@/utils/awards'

const props = defineProps<{
  provider: AwardProviderView
  selected: boolean
}>()

const emit = defineEmits<{
  select: [steamId: string]
}>()

const assets = useAwardAssetsStore()
const imageFailed = ref(false)
const forceRemote = ref(false)

onMounted(() => {
  void assets.ensureLoaded()
})

watch(
  () => [props.provider.steam_id, props.provider.avatar_url],
  () => {
    imageFailed.value = false
    forceRemote.value = false
  },
)

const name = computed(() => props.provider.nickname || props.provider.steam_id)
const initial = computed(() => name.value.slice(0, 1).toUpperCase())

const localSrc = computed(() =>
  providerAvatarUrl(props.provider.steam_id, null, assets.providers),
)
const src = computed(() => {
  // 等 current.json 就绪再决定本地/远端，避免先请求远端头像再切回本地。
  if (!assets.loaded) return ''
  if (!forceRemote.value && localSrc.value) return localSrc.value
  return props.provider.avatar_url ?? ''
})

const hardBlocked = computed(
  () =>
    props.provider.points === null ||
    props.provider.available_points === null ||
    props.provider.reason === 'target_is_provider' ||
    props.provider.reason === 'cookie_expired' ||
    props.provider.reason === 'points_unavailable',
)

const pointsText = computed(() => {
  const provider = props.provider
  if (provider.points === null || provider.available_points === null) {
    return AWARD_PROVIDER_REASON_LABELS[provider.reason] || '点数不可用'
  }
  if (
    provider.reason === 'target_is_provider' ||
    provider.reason === 'cookie_expired' ||
    provider.reason === 'points_unavailable'
  ) {
    return AWARD_PROVIDER_REASON_LABELS[provider.reason] || provider.reason
  }
  const available = `可用 ${formatPoints(provider.available_points)} 点`
  return provider.reason === 'insufficient_points'
    ? `${available} · 点数不足`
    : available
})

const tooltip = computed(() => {
  const base = `${name.value}：${pointsText.value}`
  const reserved = props.provider.reserved_points
  if (props.provider.personalized && reserved !== null && !hardBlocked.value) {
    return `${base}（已占用 ${formatPoints(reserved)} 点）`
  }
  return base
})

function onImageError(): void {
  if (!forceRemote.value && localSrc.value && props.provider.avatar_url) {
    forceRemote.value = true
    return
  }
  imageFailed.value = true
}

function onClick(): void {
  if (hardBlocked.value) return
  emit('select', props.provider.steam_id)
}
</script>

<template>
  <button
    class="sn-provider"
    :class="{ 'is-selected': props.selected, 'is-disabled': hardBlocked }"
    type="button"
    role="radio"
    :aria-checked="props.selected"
    :aria-disabled="hardBlocked || undefined"
    :disabled="hardBlocked"
    :title="tooltip"
    @click="onClick"
  >
    <span class="sn-provider-avatar">
      <img
        v-if="src && !imageFailed"
        :src="src"
        alt=""
        loading="lazy"
        decoding="async"
        @error="onImageError"
      />
      <span v-else aria-hidden="true">{{ initial }}</span>
    </span>

    <span class="sn-provider-text">
      <span class="sn-provider-name">{{ name }}</span>
      <span class="sn-provider-points">{{ pointsText }}</span>
    </span>

    <span class="sn-provider-radio" aria-hidden="true" />
  </button>
</template>

<style scoped>
.sn-provider {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 14px;
  border: 0;
  border-radius: 10px;
  background: var(--sn-step-1, #0f0f10);
  color: var(--sn-text, #ededed);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-provider:hover:not(:disabled):not(.is-selected) {
  background: #151517;
}

.sn-provider.is-selected {
  background: var(--sn-step-2, #232325);
}

.sn-provider.is-disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.sn-provider:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

.sn-provider-avatar {
  display: grid;
  flex: none;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: var(--sn-step-3, #2a2a2d);
  color: var(--sn-text-2, #a1a1a6);
  font-size: 12px;
  font-weight: var(--sn-w-medium, 460);
  overflow: hidden;
}

.sn-provider-avatar img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.sn-provider-text {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1;
}

.sn-provider-name {
  font-size: 13px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1.35;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sn-provider-points {
  font-size: 12px;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-text-3, #85858b);
  font-variant-numeric: tabular-nums;
}

.sn-provider-radio {
  flex: none;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--sn-step-3, #2a2a2d);
}

.sn-provider.is-selected .sn-provider-radio {
  background: var(--sn-accent, #e2603c);
  box-shadow: inset 0 0 0 4px var(--sn-step-2, #232325);
}
</style>
