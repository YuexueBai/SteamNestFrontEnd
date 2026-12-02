<script setup lang="ts">
import { SmartImage } from '@/framework'

import type { AwardProviderRowEmit, AwardProviderRowProps } from './AwardProviderRow'
import { useAwardProviderRowLogic } from './AwardProviderRow'

const props = withDefaults(defineProps<AwardProviderRowProps>(), {
  dotState: 'unknown',
  subtitleOverride: null,
  tooltipOverride: null,
  disabledOverride: null,
})

const emit = defineEmits<AwardProviderRowEmit>()

const {
  displayName,
  avatarSources,
  isAvatarReady,
  isHardBlocked,
  dotStatusAnnouncement,
  pointsSummaryText,
  tooltipText,
  rowAriaLabel,
  handleSelectProvider,
} = useAwardProviderRowLogic(props, emit)
</script>

<template>
  <button
    class="award-provider-row"
    :class="{
      'award-provider-row--selected': props.selected,
      'award-provider-row--disabled': isHardBlocked,
      'award-provider-row--pending': props.dotState === 'pending',
      'award-provider-row--available': props.dotState === 'available',
      'award-provider-row--unavailable': props.dotState === 'unavailable',
    }"
    type="button"
    role="radio"
    :aria-checked="props.selected"
    :aria-label="rowAriaLabel"
    :aria-disabled="isHardBlocked || undefined"
    :disabled="isHardBlocked"
    :title="tooltipText"
    @click="handleSelectProvider"
  >
    <span class="award-provider-row__avatar" aria-hidden="true">
      <SmartImage
        :sources="avatarSources"
        :fallback-text="displayName"
        :ready="isAvatarReady"
      />
    </span>

    <span class="award-provider-row__details">
      <span class="award-provider-row__name">{{ displayName }}</span>
      <span class="award-provider-row__points">{{ pointsSummaryText }}</span>
    </span>

    <span class="award-provider-row__indicator" aria-hidden="true" />
  </button>

  <!-- 放在 button 外，role="status" 才能作为独立 live region 播报。 -->
  <span
    v-if="props.selected && dotStatusAnnouncement"
    class="award-provider-row__sr-status"
    role="status"
    aria-live="polite"
  >
    {{ dotStatusAnnouncement }}
  </span>
</template>

<style scoped src="./AwardProviderRow.css"></style>
