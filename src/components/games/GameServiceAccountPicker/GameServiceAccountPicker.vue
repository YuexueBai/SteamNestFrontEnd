<script setup lang="ts">
import SteamUserAvatar from '@/components/steam/SteamUserAvatar/SteamUserAvatar.vue'

import {
  type GameServiceAccountPickerProps,
  useGameServiceAccountPickerLogic,
} from './GameServiceAccountPicker'

const props = withDefaults(defineProps<GameServiceAccountPickerProps>(), {
  scrollable: false,
})

const emit = defineEmits<{
  select: [steamId: string]
  refresh: []
  'add-friend': []
}>()

const {
  isScrollOverflowing,
  canScrollUp,
  canScrollDown,
  scrollThumbStyle,
  hasProviders,
  visibleProviders,
  remainingProviderCount,
  hasMoreProviders,
  isRefreshBusy,
  getProviderDisplayName,
  getProviderAvatarUrl,
  getProviderStatusText,
  getProviderBalanceText,
  getProviderTooltip,
  isProviderDisabled,
  handleSelectProvider,
  handleRefresh,
  handleAddFriend,
  handleLoadMoreProviders,
} = useGameServiceAccountPickerLogic(props, emit)
</script>

<template>
  <section
    class="service-account-picker"
    :class="{ 'is-scrollable': props.scrollable }"
    aria-label="服务账号"
  >
    <header class="service-account-picker__header">
      <h3 class="service-account-picker__heading">服务账号</h3>
      <span v-if="hasProviders" class="service-account-picker__count">
        {{ props.providers.length }}
      </span>
      <span class="service-account-picker__actions">
        <button
          v-if="props.showAddFriend"
          class="service-account-picker__action is-secondary"
          type="button"
          @click="handleAddFriend"
        >
          添加好友
        </button>
        <button
          class="service-account-picker__action is-ghost"
          type="button"
          :disabled="isRefreshBusy"
          :aria-busy="props.refreshing"
          @click="handleRefresh"
        >
          {{ isRefreshBusy ? '刷新中…' : '刷新资格' }}
        </button>
      </span>
    </header>

    <p v-if="props.error" class="service-account-picker__error" role="alert">{{ props.error }}</p>

    <div
      v-else
      class="service-account-picker__scroll-frame"
      :class="{ 'can-up': canScrollUp, 'can-down': canScrollDown }"
    >
      <div
        ref="providerListElement"
        class="service-account-picker__list"
        :aria-busy="props.loading"
      >
        <p v-if="props.eligibilityError" class="service-account-picker__error" role="alert">
          {{ props.eligibilityError }}
        </p>
        <p v-if="props.loading && !hasProviders" class="service-account-picker__hint">
          正在读取服务账号…
        </p>
        <p v-else-if="!hasProviders" class="service-account-picker__hint">没有可用的服务账号。</p>

        <template v-else>
          <div
            class="service-account-picker__items"
            role="radiogroup"
            aria-label="选择赠送的服务账号"
          >
            <button
              v-for="provider in visibleProviders"
              :key="provider.steam_id"
              class="service-account-picker__option"
              :class="{
                'is-selected': provider.steam_id === props.providerId,
                'is-disabled': isProviderDisabled(provider),
              }"
              type="button"
              role="radio"
              :aria-checked="provider.steam_id === props.providerId"
              :aria-disabled="isProviderDisabled(provider) || undefined"
              :disabled="isProviderDisabled(provider)"
              :title="getProviderTooltip(provider)"
              @click="handleSelectProvider(provider)"
            >
              <SteamUserAvatar
                :steam-id="provider.steam_id"
                :src="getProviderAvatarUrl(provider)"
                :name="getProviderDisplayName(provider)"
                :size="28"
              />
              <span class="service-account-picker__details">
                <span class="service-account-picker__name">
                  {{ getProviderDisplayName(provider) }}
                </span>
                <span v-if="getProviderBalanceText(provider)" class="service-account-picker__balance">
                  {{ getProviderBalanceText(provider) }}
                </span>
                <span class="service-account-picker__status">
                  {{ getProviderStatusText(provider) }}
                </span>
              </span>
              <span class="service-account-picker__radio" aria-hidden="true" />
            </button>
          </div>

          <button
            v-if="hasMoreProviders"
            class="service-account-picker__load-more"
            type="button"
            @click="handleLoadMoreProviders"
          >
            下滑加载更多（剩余 {{ remainingProviderCount }} 个）
          </button>
        </template>
      </div>

      <span class="service-account-picker__fade is-top" aria-hidden="true" />
      <span class="service-account-picker__fade is-bottom" aria-hidden="true" />
      <span
        v-if="props.scrollable && isScrollOverflowing"
        class="service-account-picker__rail"
        aria-hidden="true"
      >
        <span class="service-account-picker__thumb" :style="scrollThumbStyle" />
      </span>
    </div>
  </section>
</template>

<style scoped src="./GameServiceAccountPicker.css"></style>
