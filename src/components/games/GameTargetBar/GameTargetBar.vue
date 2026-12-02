<script setup lang="ts">
import SteamUserAvatar from '@/components/steam/SteamUserAvatar/SteamUserAvatar.vue'

import { type GameTargetBarProps, useGameTargetBarLogic } from './GameTargetBar'

const props = withDefaults(defineProps<GameTargetBarProps>(), {
  loading: false,
  error: '',
})

const emit = defineEmits<{
  login: []
  bind: []
  retry: []
}>()

const {
  isLoadingState,
  recipientSteamId,
  recipientDisplayName,
  handleLogin,
  handleBind,
  handleRetry,
} = useGameTargetBarLogic(props, emit)
</script>

<template>
  <section class="game-target-bar" aria-label="收礼 Steam 账号">
    <div v-if="isLoadingState" class="game-target-bar__row">
      <span class="game-target-bar__avatar-placeholder" aria-hidden="true" />
      <span class="game-target-bar__message">正在读取…</span>
    </div>

    <div v-else-if="props.mode === 'anonymous'" class="game-target-bar__row">
      <span class="game-target-bar__dot" aria-hidden="true" />
      <span class="game-target-bar__message">登录后查看收礼账号</span>
      <button class="game-target-bar__action" type="button" @click="handleLogin">登录</button>
    </div>

    <div v-else-if="props.mode === 'unbound'" class="game-target-bar__row">
      <span class="game-target-bar__dot" aria-hidden="true" />
      <span
        class="game-target-bar__message"
        :role="props.error ? 'alert' : undefined"
      >
        {{ props.error || '尚未绑定 Steam' }}
      </span>
      <button
        v-if="props.error"
        class="game-target-bar__action is-quiet"
        type="button"
        @click="handleRetry"
      >
        重试
      </button>
      <button class="game-target-bar__action" type="button" @click="handleBind">去绑定</button>
    </div>

    <div v-else class="game-target-bar__row">
      <SteamUserAvatar :steam-id="recipientSteamId" :name="recipientDisplayName" :size="34" />
      <span class="game-target-bar__identity">
        <span class="game-target-bar__name">{{ recipientDisplayName }}</span>
        <span v-if="recipientSteamId" class="game-target-bar__steam-id">{{ recipientSteamId }}</span>
      </span>
    </div>
  </section>
</template>

<style scoped src="./GameTargetBar.css"></style>
