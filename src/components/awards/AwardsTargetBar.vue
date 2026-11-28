<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { AwardAccessState, AwardTarget, SteamAccount } from '@/types/awards'

const props = withDefaults(
  defineProps<{
    mode: AwardAccessState
    /** 公开目录或绑定状态读取中：只显示占位，不在页头复述状态 */
    loading?: boolean
    /** 绑定状态查询失败时的内联错误 */
    error?: string
    target: AwardTarget | null
    account: SteamAccount | null
    /** null 表示个人化数据尚未就绪，不显示剩余数量 */
    remaining: number | null
  }>(),
  {
    loading: false,
    error: '',
  },
)

const emit = defineEmits<{
  login: []
  bind: []
  retry: []
}>()

const imageFailed = ref(false)

watch(
  () => props.target?.avatar_url,
  () => {
    imageFailed.value = false
  },
)

const steamId = computed(() => props.target?.steam_id || props.account?.steam_id || '')
const displayName = computed(
  () => props.target?.personaname || steamId.value || '已绑定的 Steam 账号',
)
const initial = computed(() => displayName.value.slice(0, 1).toUpperCase())
const profilePublic = computed(() => props.target?.profile_public ?? null)
const stateText = computed(() => {
  if (profilePublic.value === null) return '已绑定'
  return profilePublic.value ? '可接收' : '资料未公开'
})
</script>

<template>
  <section class="sn-target-bar" aria-label="收礼 Steam 账号">
    <template v-if="props.loading">
      <span class="sn-target-avatar is-placeholder" aria-hidden="true" />
      <span class="sn-target-text">正在读取…</span>
    </template>

    <template v-else-if="props.mode === 'anonymous'">
      <span class="sn-target-mark is-anonymous" aria-hidden="true" />
      <span class="sn-target-text">登录后查看收礼账号</span>
      <span class="sn-target-actions">
        <button class="sn-target-btn" type="button" @click="emit('login')">登录</button>
      </span>
    </template>

    <template v-else-if="props.mode === 'unbound'">
      <span class="sn-target-mark is-anonymous" aria-hidden="true" />
      <span class="sn-target-text" :role="props.error ? 'alert' : undefined">
        {{ props.error || '尚未绑定 Steam' }}
      </span>
      <span class="sn-target-actions">
        <button v-if="props.error" class="sn-target-btn is-quiet" type="button" @click="emit('retry')">
          重试
        </button>
        <button class="sn-target-btn" type="button" @click="emit('bind')">去绑定</button>
      </span>
    </template>

    <template v-else>
      <span class="sn-target-avatar">
        <img
          v-if="props.target?.avatar_url && !imageFailed"
          :src="props.target.avatar_url"
          alt=""
          loading="lazy"
          decoding="async"
          @error="imageFailed = true"
        />
        <span v-else aria-hidden="true">{{ initial }}</span>
      </span>

      <span class="sn-target-info">
        <span class="sn-target-name">{{ displayName }}</span>
        <span v-if="steamId" class="sn-target-id">{{ steamId }}</span>
      </span>

      <span class="sn-target-state">
        <span class="sn-target-dot" aria-hidden="true" />
        {{ stateText }}
      </span>

      <span v-if="props.remaining !== null" class="sn-target-remaining">
        剩余可赠 {{ props.remaining }} 个奖励
      </span>

      <span class="sn-target-actions">
        <slot name="target-actions" />
      </span>
    </template>
  </section>
</template>

<style scoped>
.sn-target-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
  min-height: 92px;
  margin-bottom: 32px;
  padding: 20px 24px;
  border-radius: var(--sn-r-card, 14px);
  background: linear-gradient(
    180deg,
    var(--sn-surface-top, #1c1c1e) 0%,
    var(--sn-surface, #19191b) 100%
  );
}

.sn-target-avatar {
  display: grid;
  flex: none;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: var(--sn-step-3, #2a2a2d);
  color: var(--sn-text-2, #a1a1a6);
  font-size: 18px;
  font-weight: var(--sn-w-medium, 460);
  overflow: hidden;
}

.sn-target-avatar.is-placeholder {
  background: var(--sn-step-2, #232325);
}

.sn-target-avatar img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.sn-target-mark {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--sn-text-3, #85858b);
}

.sn-target-mark.is-anonymous {
  background: var(--sn-accent, #e2603c);
}

.sn-target-text {
  font-size: 13.5px;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-text-2, #a1a1a6);
}

.sn-target-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.sn-target-name {
  font-size: 15px;
  font-weight: var(--sn-w-medium, 460);
  color: var(--sn-text, #ededed);
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.sn-target-id {
  font-family: var(--sn-mono, ui-monospace, Consolas, monospace);
  font-size: 11px;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-text-3, #85858b);
  font-variant-numeric: tabular-nums;
}

.sn-target-state {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-text-2, #a1a1a6);
}

.sn-target-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--sn-accent, #e2603c);
}

.sn-target-remaining {
  margin-left: auto;
  font-size: 12px;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-text-3, #85858b);
  font-variant-numeric: tabular-nums;
}

.sn-target-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.sn-target-remaining + .sn-target-actions {
  margin-left: 0;
}

.sn-target-btn {
  height: 34px;
  padding: 0 14px;
  border: 0;
  border-radius: 8px;
  background: var(--sn-paper, #ededed);
  color: var(--sn-paper-ink, #101011);
  font: inherit;
  font-size: 12.5px;
  font-weight: var(--sn-w-medium, 460);
  cursor: pointer;
  transition: background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-target-btn:hover {
  background: var(--sn-paper-hover, #f7f7f7);
}

.sn-target-btn.is-quiet {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text-2, #a1a1a6);
}

.sn-target-btn.is-quiet:hover {
  background: var(--sn-step-4, #333336);
  color: var(--sn-text, #ededed);
}

.sn-target-btn:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 3px;
}

@media (max-width: 700px) {
  .sn-target-bar {
    gap: 12px;
    padding: 16px;
  }

  .sn-target-remaining {
    width: 100%;
    margin-left: 0;
  }

  .sn-target-actions {
    margin-left: 0;
  }
}
</style>
