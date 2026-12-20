<script setup lang="ts">
import { BaseDialog } from '@/framework'

import AwardsSettlePanel from '../AwardsSettlePanel/AwardsSettlePanel.vue'

import type { MobileProviderSheetEmit, MobileProviderSheetProps } from './MobileProviderSheet'
import { useMobileProviderSheetLogic } from './MobileProviderSheet'

const props = withDefaults(defineProps<MobileProviderSheetProps>(), { loading: false })
const emit = defineEmits<MobileProviderSheetEmit>()
const { handleClose, handleSelectProvider, handleAddFriend, handleCopyFriendCode } = useMobileProviderSheetLogic(emit)
</script>

<template>
  <BaseDialog dialog-class="sn-sheet-dialog" :open="props.open" aria-label="选择服务账号" @close="handleClose">
    <div class="mobile-provider-sheet">
      <span class="mobile-provider-sheet__handle" aria-hidden="true" />
      <header class="mobile-provider-sheet__header">
        <div class="mobile-provider-sheet__title-group">
          <h2 class="mobile-provider-sheet__title">服务账号</h2>
          <span class="mobile-provider-sheet__count">{{ props.providers.length }}</span>
        </div>
        <button class="mobile-provider-sheet__close sn-icon-btn sn-focus sn-focus--3" type="button" aria-label="关闭" title="关闭" @click="handleClose">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <path d="M18 6 6 18" /><path d="m6 6 12 12" />
          </svg>
        </button>
      </header>
      <div class="mobile-provider-sheet__body">
        <AwardsSettlePanel :providers="props.providers" :provider-id="props.providerId" :row-contents="props.rowContents" :loading="props.loading"
          @select-provider="handleSelectProvider" @add-friend="handleAddFriend" @copy-friend-code="handleCopyFriendCode" />
      </div>
    </div>
  </BaseDialog>
</template>

<style scoped src="./MobileProviderSheet.css"></style>
