<script setup lang="ts">
import {
  type GiftEligibilityBarProps,
  useGiftEligibilityBarLogic,
} from './GiftEligibilityBar'

const props = withDefaults(defineProps<GiftEligibilityBarProps>(), {
  refreshing: false,
})

const emit = defineEmits<{
  refresh: []
  'add-friend': []
}>()

const { isBusy, handleRefresh, handleAddFriend } = useGiftEligibilityBarLogic(props, emit)
</script>

<template>
  <section
    class="gift-eligibility-bar"
    :class="[`is-${props.view.tone}`, { 'is-loading': props.view.loading }]"
    aria-label="赠送资格"
    :aria-busy="isBusy"
  >
    <span class="gift-eligibility-bar__dot" aria-hidden="true" />
    <p
      class="gift-eligibility-bar__text"
      :role="props.view.tone === 'error' ? 'alert' : undefined"
    >
      {{ props.view.text }}
    </p>
    <button
      v-if="props.view.showAddFriend"
      class="gift-eligibility-bar__action is-secondary"
      type="button"
      @click="handleAddFriend"
    >
      添加好友
    </button>
    <button
      class="gift-eligibility-bar__action is-ghost"
      type="button"
      :disabled="isBusy"
      :aria-busy="props.refreshing"
      @click="handleRefresh"
    >
      {{ isBusy ? '刷新中…' : '刷新资格' }}
    </button>
  </section>
</template>

<style scoped src="./GiftEligibilityBar.css"></style>
