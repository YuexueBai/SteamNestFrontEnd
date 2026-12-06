<script setup lang="ts">
import CommunityAwardsPage from '../CommunityAwardsPage/CommunityAwardsPage.vue'

import { useAwardsRouteLogic } from './AwardsRoute'

const {
  initialTab,
  isRewardsEnabled,
  isSteamBound,
  boundSteamAccount,
  handleTabChange,
  handleBindSteam,
  handleRequireAuth,
} = useAwardsRouteLogic()
</script>

<template>
  <div class="awards-route">
    <CommunityAwardsPage
      ref="awardsPageRef"
      :enabled="isRewardsEnabled"
      :initial-tab="initialTab"
      :bound="isSteamBound"
      :steam-account="boundSteamAccount"
      @tab-change="handleTabChange"
      @bind-steam="handleBindSteam"
      @require-auth="handleRequireAuth"
    />
  </div>
</template>

<style scoped src="./AwardsRoute.css"></style>
