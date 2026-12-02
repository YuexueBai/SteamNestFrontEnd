<script setup lang="ts">
import SteamBindFlow from '@/components/steam/SteamBindFlow/SteamBindFlow.vue'
import type { SteamAccount } from '@/types/steam'

import {
  STEAM_FRIEND_REQUEST_URL,
  type ServiceAccountFriendDialogProps,
  useServiceAccountFriendDialogLogic,
} from './ServiceAccountFriendDialog'

const props = defineProps<ServiceAccountFriendDialogProps>()

const emit = defineEmits<{
  close: []
  bound: [account: SteamAccount]
  conflict: []
  recheck: []
  unauthorized: []
}>()

const {
  titleElementId,
  isRequestSubmitting,
  isBound,
  isBindingLoading,
  isBindingFailed,
  isEligibilityLoading,
  isEligibilityFailed,
  serviceSteamId,
  serviceDisplayName,
  serviceAvatarUrl,
  serviceAvatarLoadFailed,
  isRequestPending,
  isFriend,
  requestStateErrorMessage,
  friendshipStatusText,
  guidanceNoteText,
  friendActionLabel,
  isFriendActionDisabled,
  isDialogCloseDisabled,
  shouldShowSteamLink,
  shouldShowFooterRecheck,
  isFooterRecheckDisabled,
  handleRequestClose,
  handleDialogCancel,
  handleBackdropClick,
  handleBindFlowBound,
  handleBindFlowCancel,
  handleBindFlowBusyChange,
  handleBindFlowUnauthorized,
  handleBindFlowConflict,
  handleServiceAvatarError,
  handleRequestFriend,
  handleRecheck,
} = useServiceAccountFriendDialogLogic(props, emit)
</script>

<template>
  <dialog
    ref="dialogElement"
    class="service-friend-dialog"
    aria-modal="true"
    :aria-labelledby="titleElementId"
    @cancel.prevent="handleDialogCancel"
    @click="handleBackdropClick"
  >
    <div class="service-friend-dialog__panel">
      <header class="service-friend-dialog__header">
        <h2 :id="titleElementId" class="service-friend-dialog__title">添加服务账号好友</h2>
        <button
          ref="closeButtonElement"
          class="service-friend-dialog__close"
          type="button"
          aria-label="关闭"
          :disabled="isDialogCloseDisabled"
          @click="handleRequestClose"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <path d="M2 2l10 10M12 2 2 12" />
          </svg>
        </button>
      </header>

      <p class="service-friend-dialog__lead">赠送由服务账号送出，需要先成为好友。</p>

      <div class="service-friend-dialog__body">
        <p v-if="isBindingLoading" class="service-friend-dialog__note">正在读取绑定状态…</p>

        <p v-else-if="isBindingFailed" class="service-friend-dialog__alert" role="alert">
          <span class="service-friend-dialog__alert-mark" aria-hidden="true">!</span>
          <span>读取绑定状态失败，请稍后重试。</span>
        </p>

        <template v-else-if="!isBound">
          <SteamBindFlow
            v-if="props.open"
            ref="bindFlowRef"
            :token="props.token"
            context="account"
            embedded
            :autofocus="false"
            @bound="handleBindFlowBound"
            @cancel="handleBindFlowCancel"
            @busy-change="handleBindFlowBusyChange"
            @unauthorized="handleBindFlowUnauthorized"
            @conflict="handleBindFlowConflict"
          />
        </template>

        <template v-else>
          <p v-if="isEligibilityLoading" class="service-friend-dialog__note">正在读取服务账号…</p>

          <p v-else-if="isEligibilityFailed" class="service-friend-dialog__alert" role="alert">
            <span class="service-friend-dialog__alert-mark" aria-hidden="true">!</span>
            <span>{{ props.eligibilityError || '赠送资格检查失败，请稍后重试。' }}</span>
          </p>

          <p v-else-if="!serviceSteamId" class="service-friend-dialog__note">
            未能读取服务账号。
          </p>

          <template v-else>
            <article class="service-friend-dialog__account-row">
              <span class="service-friend-dialog__account-avatar" aria-hidden="true">
                <img
                  v-if="serviceAvatarUrl && !serviceAvatarLoadFailed"
                  :src="serviceAvatarUrl"
                  alt=""
                  loading="lazy"
                  decoding="async"
                  @error="handleServiceAvatarError"
                />
                <span v-else>礼</span>
              </span>
              <span class="service-friend-dialog__account-meta">
                <span class="service-friend-dialog__account-name">{{ serviceDisplayName }}</span>
                <span class="service-friend-dialog__account-id">{{ serviceSteamId }}</span>
                <span
                  class="service-friend-dialog__account-state"
                  :class="{ 'is-friend': isFriend, 'is-pending': isRequestPending && !isFriend }"
                >
                  {{ friendshipStatusText }}
                </span>
              </span>
              <button
                class="service-friend-dialog__account-action"
                type="button"
                :disabled="isFriendActionDisabled"
                :aria-busy="isRequestSubmitting"
                @click="handleRequestFriend"
              >
                {{ friendActionLabel }}
              </button>
            </article>

            <p v-if="guidanceNoteText" class="service-friend-dialog__note">
              {{ guidanceNoteText }}
            </p>

            <p v-if="requestStateErrorMessage" class="service-friend-dialog__alert" role="alert">
              <span class="service-friend-dialog__alert-mark" aria-hidden="true">!</span>
              <span>{{ requestStateErrorMessage }}</span>
            </p>

            <p v-if="shouldShowSteamLink" class="service-friend-dialog__external-link">
              <a :href="STEAM_FRIEND_REQUEST_URL" target="_blank" rel="noopener noreferrer">
                打开 Steam 好友请求 ↗
              </a>
            </p>
          </template>
        </template>
      </div>

      <footer class="service-friend-dialog__actions">
        <button
          class="service-friend-dialog__button is-secondary"
          type="button"
          :disabled="isDialogCloseDisabled"
          @click="handleRequestClose"
        >
          关闭
        </button>
        <button
          v-if="shouldShowFooterRecheck"
          class="service-friend-dialog__button is-paper"
          type="button"
          :disabled="isFooterRecheckDisabled"
          @click="handleRecheck"
        >
          重新检查
        </button>
      </footer>
    </div>
  </dialog>
</template>

<style scoped src="./ServiceAccountFriendDialog.css"></style>
