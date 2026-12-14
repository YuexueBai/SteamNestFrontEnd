<script setup lang="ts">
import { SmartImage } from '@/framework'

import pointsCoinUrl from '../points-coin.svg'

import type { AwardProviderRowEmit, AwardProviderRowProps } from './AwardProviderRow'
import { useAwardProviderRowLogic } from './AwardProviderRow'

const props = withDefaults(defineProps<AwardProviderRowProps>(), {
  dotState: 'unknown',
  subtitleOverride: null,
  tooltipOverride: null,
  disabledOverride: null,
  friendAction: null,
  announcementKind: 'awards',
})

const emit = defineEmits<AwardProviderRowEmit>()

const {
  displayName,
  avatarSources,
  isAvatarReady,
  isHardBlocked,
  dotStatusAnnouncement,
  showPointsCoin,
  pointsText,
  tooltipText,
  rowAriaLabel,
  isFriendActionButton,
  friendButtonToneClass,
  friendTagToneClass,
  handleSelectProvider,
  handleRowKeydown,
  handleAddFriend,
} = useAwardProviderRowLogic(props, emit)
</script>

<template>
  <div
    class="award-provider-row sn-focus"
    :class="{
      'award-provider-row--selected': props.selected,
      'award-provider-row--disabled': isHardBlocked,
      'award-provider-row--pending': props.dotState === 'pending',
      'award-provider-row--available': props.dotState === 'available',
      'award-provider-row--unavailable': props.dotState === 'unavailable',
    }"
    role="radio"
    :tabindex="isHardBlocked ? -1 : 0"
    :aria-checked="props.selected"
    :aria-label="rowAriaLabel"
    :aria-disabled="isHardBlocked || undefined"
    :title="tooltipText"
    @click="handleSelectProvider"
    @keydown="handleRowKeydown"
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
      <span class="award-provider-row__points">
        <img
          v-if="showPointsCoin"
          class="award-provider-row__coin"
          :src="pointsCoinUrl"
          width="13"
          height="13"
          alt=""
          aria-hidden="true"
        />
        {{ pointsText }}
      </span>
    </span>

    <button
      v-if="props.friendAction && isFriendActionButton"
      class="award-provider-row__friend-btn sn-btn sn-focus"
      :class="friendButtonToneClass"
      type="button"
      :disabled="isHardBlocked || props.friendAction.kind === 'sending'"
      :aria-busy="props.friendAction.kind === 'sending' || undefined"
      :title="props.friendAction.tooltip"
      @click.stop="handleAddFriend"
    >
      {{ props.friendAction.label }}
    </button>
    <span
      v-else-if="props.friendAction"
      class="award-provider-row__friend-tag"
      :class="friendTagToneClass"
      :title="props.friendAction.tooltip"
    >
      {{ props.friendAction.label }}
    </span>

    <span class="award-provider-row__indicator" aria-hidden="true" />
  </div>

  <!-- 放在 button 外，role="status" 才能作为独立 live region 播报。 -->
  <span
    v-if="props.selected && dotStatusAnnouncement"
    class="sn-sr-only"
    role="status"
    aria-live="polite"
  >
    {{ dotStatusAnnouncement }}
  </span>
</template>

<style scoped src="./AwardProviderRow.css"></style>
