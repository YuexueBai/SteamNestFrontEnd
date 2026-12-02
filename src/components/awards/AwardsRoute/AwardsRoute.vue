<script setup lang="ts">
import { FeatureGate } from '@/framework'

import CommunityAwardsPage from '../CommunityAwardsPage/CommunityAwardsPage.vue'

import { useAwardsRouteLogic } from './AwardsRoute'

const {
  initialTab,
  isSteamBound,
  boundSteamAccount,
  handleTabChange,
  handleBindSteam,
  handleRequireAuth,
} = useAwardsRouteLogic()
</script>

<template>
  <div class="awards-route">
    <FeatureGate
      feature="community_rewards"
      title="社区荣誉"
      disabled-text="社区荣誉暂未开放。"
    >
      <CommunityAwardsPage
        ref="awardsPageRef"
        :initial-tab="initialTab"
        :bound="isSteamBound"
        :steam-account="boundSteamAccount"
        @tab-change="handleTabChange"
        @bind-steam="handleBindSteam"
        @require-auth="handleRequireAuth"
      />
    </FeatureGate>
  </div>
</template>

<style scoped src="./AwardsRoute.css"></style>
