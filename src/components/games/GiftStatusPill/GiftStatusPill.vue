<script setup lang="ts">
import { type GiftStatusPillProps, useGiftStatusPillLogic } from './GiftStatusPill'

const props = defineProps<GiftStatusPillProps>()

const { statusLabel, statusTone } = useGiftStatusPillLogic(props)
</script>

<template>
  <span class="gift-status-pill" :class="`is-${statusTone}`">{{ statusLabel }}</span>
</template>

<style scoped src="./GiftStatusPill.css"></style>
