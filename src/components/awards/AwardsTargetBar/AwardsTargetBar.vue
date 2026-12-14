<script setup lang="ts">
import { RouterLink } from 'vue-router'

import SteamUserAvatar from '@/components/steam/SteamUserAvatar/SteamUserAvatar.vue'

import type { AwardsTargetBarEmit, AwardsTargetBarProps } from './AwardsTargetBar'
import { useAwardsTargetBarLogic } from './AwardsTargetBar'

const props = withDefaults(defineProps<AwardsTargetBarProps>(), {
  loading: false,
  error: '',
  profileUrl: '',
  avatarTo: '',
})

const emit = defineEmits<AwardsTargetBarEmit>()

const {
  isLoading,
  isError,
  isUnbound,
  steamId,
  avatarSrc,
  displayName,
  errorMessage,
  isProfileLink,
  handleBarClick,
  handleBarKeydown,
  handleLoginClick,
  handleBindClick,
  handleRetryClick,
  focusBind,
} = useAwardsTargetBarLogic(props, emit)

defineExpose({ focusBind })
</script>

<template>
  <section
    ref="containerRef"
    class="awards-target-bar sn-focus"
    :class="{ 'awards-target-bar--link': isProfileLink }"
    :role="isProfileLink ? 'link' : undefined"
    :tabindex="isProfileLink ? 0 : undefined"
    :aria-label="isProfileLink ? '在 Steam 中查看资料' : '收礼 Steam 账号'"
    @click="handleBarClick"
    @keydown.enter="handleBarKeydown"
    @keydown.space.prevent="handleBarKeydown"
  >
    <div v-if="isLoading" class="awards-target-bar__row" aria-busy="true">
      <span class="awards-target-bar__avatar-placeholder" aria-hidden="true" />
    </div>

    <div v-else-if="props.mode === 'anonymous'" class="awards-target-bar__row">
      <span class="awards-target-bar__dot awards-target-bar__dot--accent" aria-hidden="true" />
      <span class="awards-target-bar__actions">
        <button class="awards-target-bar__button sn-btn sn-btn--paper sn-focus sn-focus--3" type="button" @click="handleLoginClick">
          登录
        </button>
      </span>
    </div>

    <div v-else class="awards-target-bar__row">
      <RouterLink
        v-if="props.avatarTo"
        :to="props.avatarTo"
        class="awards-target-bar__avatar-link sn-focus"
        aria-label="前往账号中心"
        title="前往账号中心"
      >
        <SteamUserAvatar
          :steam-id="steamId"
          :src="avatarSrc"
          :name="displayName"
          :size="34"
        />
      </RouterLink>
      <SteamUserAvatar
        v-else
        :steam-id="steamId"
        :src="avatarSrc"
        :name="displayName"
        :size="34"
      />

      <span class="awards-target-bar__identity">
        <span class="awards-target-bar__name">{{ displayName }}</span>
        <span
          v-if="isError || (isUnbound && errorMessage)"
          class="awards-target-bar__error"
          role="alert"
          :title="errorMessage"
        >
          {{ errorMessage }}
        </span>
        <span v-else-if="steamId" class="awards-target-bar__steam-id">{{ steamId }}</span>
      </span>

      <span class="awards-target-bar__actions">
        <button
          v-if="isError"
          class="awards-target-bar__button awards-target-bar__button--quiet sn-btn sn-btn--secondary sn-focus sn-focus--3"
          type="button"
          @click="handleRetryClick"
        >
          重试
        </button>
        <template v-else-if="isUnbound">
          <button
            v-if="errorMessage"
            class="awards-target-bar__button awards-target-bar__button--quiet sn-btn sn-btn--secondary sn-focus sn-focus--3"
            type="button"
            @click="handleRetryClick"
          >
            重试
          </button>
          <button
            ref="bindButtonRef"
            class="awards-target-bar__button sn-btn sn-btn--paper sn-focus sn-focus--3"
            type="button"
            @click="handleBindClick"
          >
            绑定steam
          </button>
        </template>
        <slot v-else name="target-actions" />
      </span>
    </div>
  </section>
</template>

<style scoped src="./AwardsTargetBar.css"></style>
