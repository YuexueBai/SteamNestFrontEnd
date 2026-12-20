<script setup lang="ts">
import { SmartImage } from '@/framework'

import pointsCoinUrl from '../points-coin.svg'

import type { AwardProviderRowEmit, AwardProviderRowProps } from './AwardProviderRow'
import { useAwardProviderRowLogic } from './AwardProviderRow'

const props = withDefaults(defineProps<AwardProviderRowProps>(), { selected: false })
const emit = defineEmits<AwardProviderRowEmit>()
const {
  displayName, avatarSources, isAvatarReady, dotState, dotStatusAnnouncement, showPointsCoin,
  pointsText, tooltipText, rowAriaLabel, friendAction, isFriendActionButton, friendButtonToneClass,
  friendTagToneClass, handleSelectProvider, handleRowKeydown, handleAddFriend,
} = useAwardProviderRowLogic(props, emit)
</script>

<template>
  <div class="award-provider-row sn-focus"
    :class="{ 'award-provider-row--selected': props.selected, 'award-provider-row--disabled': props.content.disabled, 'award-provider-row--pending': dotState === 'pending', 'award-provider-row--available': dotState === 'available', 'award-provider-row--unavailable': dotState === 'unavailable', 'award-provider-row--all_ordered': dotState === 'all_ordered' }"
    role="radio" :tabindex="props.content.disabled ? -1 : 0" :aria-checked="props.selected" :aria-label="rowAriaLabel" :aria-disabled="props.content.disabled || undefined" :title="tooltipText" @click="handleSelectProvider"
    @keydown="handleRowKeydown">
    <span class="award-provider-row__avatar" aria-hidden="true">
      <SmartImage :sources="avatarSources" :fallback-text="displayName" :ready="isAvatarReady" />
    </span>
    <span class="award-provider-row__details">
      <span class="award-provider-row__name">{{ displayName }}</span>
      <span class="award-provider-row__points">
        <img v-if="showPointsCoin" class="award-provider-row__coin" :src="pointsCoinUrl" width="13" height="13" alt="" aria-hidden="true" />
        <span class="award-provider-row__metric-text">{{ pointsText }}</span>
      </span>
    </span>
    <span class="award-provider-row__action">
      <button v-if="friendAction && isFriendActionButton" class="award-provider-row__friend-btn sn-btn sn-focus" :class="friendButtonToneClass" type="button"
        :disabled="props.content.disabled || friendAction.disabled" :aria-busy="friendAction.busy || undefined" :title="friendAction.tooltip" @click.stop="handleAddFriend">
        <span class="award-provider-row__friend-text">{{ friendAction.label }}</span>
      </button>
      <span v-else-if="friendAction" class="award-provider-row__friend-tag" :class="friendTagToneClass" :title="friendAction.tooltip">
        <span class="award-provider-row__friend-text">{{ friendAction.label }}</span>
      </span>
    </span>
    <span class="award-provider-row__indicator" aria-hidden="true" />
  </div>
  <!-- 放在 button 外，role="status" 才能作为独立 live region 播报。 -->
  <span v-if="props.selected && dotStatusAnnouncement" class="sn-sr-only" role="status" aria-live="polite">
    {{ dotStatusAnnouncement }}
  </span>
</template>

<style scoped src="./AwardProviderRow.css"></style>
