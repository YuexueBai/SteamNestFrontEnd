<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useRouter } from 'vue-router'

import CommunityAwardsPage from '@/components/awards/CommunityAwardsPage.vue'
import { useIdentityGate } from '@/composables/useIdentityGate'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { SteamAccount } from '@/types/steam'

const router = useRouter()
const gate = useIdentityGate()
const steamBinding = useSteamBindingStore()

const pageRef = ref<InstanceType<typeof CommunityAwardsPage> | null>(null)

const bound = computed<boolean | null>(() => {
  if (steamBinding.status === 'bound') return true
  if (steamBinding.status === 'unbound') return false
  return null
})

const steamAccount = computed<SteamAccount | null>(() =>
  steamBinding.status === 'bound' ? steamBinding.account : null,
)

async function onBindSteam(): Promise<void> {
  const account = await gate.promptBind({ context: 'checkout' })
  if (account) {
    // 等 store 的 bound / steamAccount 经 props 传到页面，再恢复待处理结算。
    await nextTick()
    await pageRef.value?.resumeAfterAuth()
  } else {
    pageRef.value?.cancelPendingCheckout()
  }
}

async function onRequireAuth(): Promise<void> {
  const loggedIn = await gate.openLogin()
  if (!loggedIn) pageRef.value?.cancelPendingCheckout()
}

function onRebind(): void {
  void router.push('/account')
}
</script>

<template>
  <div class="sn-awards-route">
    <CommunityAwardsPage
      ref="pageRef"
      :bound="bound"
      :steam-account="steamAccount"
      @bind-steam="onBindSteam"
      @require-auth="onRequireAuth"
      @rebind="onRebind"
    >
      <template #target-actions="{ rebind }">
        <button class="sn-target-rebind" type="button" @click="rebind">管理绑定</button>
      </template>
    </CommunityAwardsPage>
  </div>
</template>

<style scoped>
.sn-awards-route {
  padding-top: 32px;
}
.sn-target-rebind {
  height: 34px;
  padding: 0 14px;
  border: 0;
  border-radius: 8px;
  background: var(--sn-step-2, #232325);
  color: var(--sn-text-2, #a1a1a6);
  font: inherit;
  font-size: 12.5px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-target-rebind:hover {
  background: var(--sn-step-4, #333336);
  color: var(--sn-text, #ededed);
}

.sn-target-rebind:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 3px;
}

@media (prefers-reduced-motion: reduce) {
  .sn-target-rebind {
    transition: none;
  }
}
</style>
