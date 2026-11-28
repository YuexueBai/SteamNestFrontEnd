<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'

import type { SteamAccount, SteamBindingStatus } from '@/types/steam'

const props = withDefaults(
  defineProps<{
    status: SteamBindingStatus
    account: SteamAccount | null
    error: string
    /** 内嵌流程打开时隐藏未绑定摘要，只保留默认 slot。 */
    flowOpen?: boolean
  }>(),
  {
    flowOpen: false,
  },
)

const emit = defineEmits<{
  bind: []
  unbind: []
  retry: []
}>()

const bindButtonRef = ref<HTMLButtonElement | null>(null)

const visualState = computed<'loading' | 'unbound' | 'bound' | 'error'>(() => {
  if (props.status === 'bound') return 'bound'
  if (props.status === 'unbound') return 'unbound'
  if (props.status === 'error') return 'error'
  return 'loading'
})

const badgeText = computed(() => {
  switch (visualState.value) {
    case 'bound':
      return '已绑定'
    case 'unbound':
      return '未绑定'
    case 'error':
      return '读取失败'
    default:
      return '读取中'
  }
})

const profileUrl = computed(() => {
  if (!props.account) return ''
  return `https://steamcommunity.com/profiles/${encodeURIComponent(props.account.steam_id)}`
})

function formatTime(value: string): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const pad = (count: number) => String(count).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`
}

const boundAtText = computed(() => (props.account ? formatTime(props.account.bound_at) : '—'))
const errorText = computed(() => props.error || '读取绑定状态失败，请稍后重试。')

function focusBind(): void {
  void nextTick(() => bindButtonRef.value?.focus())
}

defineExpose({ focusBind })
</script>

<template>
  <section class="sn-steam-card" aria-label="Steam 账号">
    <div class="sn-card-head">
      <span class="sn-card-label">Steam 账号</span>
      <span class="sn-badge" :class="`is-${visualState}`">
        <span class="sn-badge-dot" aria-hidden="true" />
        <span>{{ badgeText }}</span>
      </span>
    </div>

    <div v-if="visualState === 'loading'" class="sn-steam-view" role="status">
      <p class="sn-loading-text">正在读取绑定状态…</p>
      <div class="sn-skeleton" aria-hidden="true">
        <span class="sn-skel" />
        <span class="sn-skel" />
        <span class="sn-skel" />
      </div>
    </div>

    <div v-else-if="visualState === 'unbound'" class="sn-steam-view">
      <div v-if="!props.flowOpen" class="sn-unbound-summary">
        <h3>尚未绑定 Steam 账号</h3>
        <p>绑定后可接收好友请求、社区荣誉与游戏礼物。浏览和挑选不需要绑定。</p>
        <button
          ref="bindButtonRef"
          class="sn-btn is-paper"
          type="button"
          @click="emit('bind')"
        >
          绑定 Steam 账号
        </button>
      </div>
      <slot />
    </div>

    <div v-else-if="visualState === 'bound'" class="sn-steam-view">
      <div class="sn-data-list">
        <div class="sn-data-row">
          <span class="sn-data-label">SteamID64</span>
          <span class="sn-data-value sn-mono">{{ props.account?.steam_id ?? '—' }}</span>
        </div>
        <div class="sn-data-row">
          <span class="sn-data-label">绑定时间</span>
          <span class="sn-data-value">{{ boundAtText }}</span>
        </div>
        <div class="sn-data-row">
          <span class="sn-data-label">资料</span>
          <a
            v-if="profileUrl"
            class="sn-link sn-data-value"
            :href="profileUrl"
            target="_blank"
            rel="noopener noreferrer"
          >
            在 Steam 中查看资料 ↗
          </a>
          <span v-else class="sn-data-value">—</span>
        </div>
      </div>

      <p class="sn-card-note">服务账号会自动发起好友请求，可在「好友」页查看。</p>

      <div class="sn-card-actions">
        <button class="sn-btn is-danger" type="button" @click="emit('unbind')">
          <span class="sn-danger-mark" aria-hidden="true">!</span>
          解绑 Steam 账号
        </button>
      </div>
    </div>

    <div v-else class="sn-steam-view">
      <div class="sn-inline-alert" role="alert">
        <span class="sn-alert-mark" aria-hidden="true">!</span>
        <span>{{ errorText }}</span>
      </div>
      <div class="sn-error-actions">
        <button class="sn-btn is-secondary" type="button" @click="emit('retry')">重试</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.sn-steam-card {
  box-sizing: border-box;
  overflow: hidden;
  border-radius: var(--sn-r-card, 14px);
  background: linear-gradient(
    180deg,
    var(--sn-surface-top, #1c1c1e) 0%,
    var(--sn-surface, #19191b) 100%
  );
  box-shadow: inset 0 1px 0 rgba(237, 237, 237, 0.035);
  color: var(--sn-text, #ededed);
  font-family: var(--sn-font, "Inter", "Segoe UI Variable Text", "Segoe UI", "PingFang SC",
    "HarmonyOS Sans SC", "Microsoft YaHei", system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
}

.sn-steam-card,
.sn-steam-card * {
  box-sizing: border-box;
}

.sn-card-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 16px 22px 2px;
}

.sn-card-label {
  font-size: 12px;
  letter-spacing: 0.02em;
  color: var(--sn-text-3, #85858b);
}

.sn-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
  padding: 3px 9px;
  border-radius: 999px;
  font-family: var(--sn-mono, ui-monospace, Consolas, monospace);
  font-size: 11px;
  line-height: 1.45;
}

.sn-badge-dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.sn-badge.is-unbound {
  background: var(--sn-accent-soft, rgba(226, 96, 60, 0.14));
  color: var(--sn-accent, #e2603c);
}

.sn-badge.is-bound {
  background: var(--sn-success-soft, rgba(76, 195, 138, 0.12));
  color: var(--sn-success, #4cc38a);
}

.sn-badge.is-loading {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text-3, #85858b);
}

.sn-badge.is-error {
  background: var(--sn-danger-soft, rgba(229, 72, 77, 0.14));
  color: var(--sn-danger-text, #f0a3a6);
}

.sn-steam-view {
  padding: 16px 22px 22px;
}

.sn-loading-text {
  margin: 0 0 12px;
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--sn-text-3, #85858b);
}

.sn-skeleton {
  display: grid;
  gap: 10px;
  max-width: 360px;
}

.sn-skel {
  height: 12px;
  border-radius: 4px;
  background: linear-gradient(
    90deg,
    var(--sn-step-2, #232325) 0%,
    var(--sn-step-3, #2a2a2d) 50%,
    var(--sn-step-2, #232325) 100%
  );
  background-size: 200% 100%;
  animation: sn-skel 1.6s ease-in-out infinite;
}

.sn-skel:nth-child(1) {
  width: 46%;
}

.sn-skel:nth-child(2) {
  width: 32%;
}

.sn-skel:nth-child(3) {
  width: 64%;
}

.sn-unbound-summary h3 {
  margin: 0;
  font-size: 16px;
  font-weight: var(--sn-w-medium, 460);
  color: var(--sn-text, #ededed);
}

.sn-unbound-summary p {
  max-width: 52ch;
  margin: 8px 0 16px;
  font-size: 13px;
  line-height: 1.65;
  font-weight: var(--sn-w-body, 380);
  color: var(--sn-text-2, #a1a1a6);
}

.sn-data-list {
  border-top: 0;
}

.sn-data-row {
  display: flex;
  gap: 16px;
  padding: 9px 0;
  border-bottom: 1px solid var(--sn-line-soft, rgba(237, 237, 237, 0.07));
  font-size: 13px;
}

.sn-data-row:last-child {
  border-bottom: 0;
}

.sn-data-label {
  flex: none;
  width: 92px;
  padding-top: 1px;
  font-size: 12px;
  color: var(--sn-text-3, #85858b);
}

.sn-data-value {
  min-width: 0;
  color: var(--sn-text, #ededed);
  overflow-wrap: anywhere;
}

.sn-mono {
  font-family: var(--sn-mono, ui-monospace, Consolas, monospace);
  font-variant-numeric: tabular-nums;
}

.sn-link {
  color: var(--sn-text, #ededed);
  text-decoration: underline;
  text-decoration-color: var(--sn-line-strong, rgba(237, 237, 237, 0.18));
  text-underline-offset: 3px;
}

.sn-link:hover {
  color: var(--sn-accent, #e2603c);
  text-decoration-color: var(--sn-accent, #e2603c);
}

.sn-link:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 2px;
}

.sn-card-note {
  margin: 14px 0 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--sn-text-3, #85858b);
}

.sn-card-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
}

.sn-inline-alert {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--sn-danger-soft, rgba(229, 72, 77, 0.14));
  font-size: 12px;
  line-height: 1.5;
  color: var(--sn-danger-text, #f0a3a6);
}

.sn-alert-mark {
  display: grid;
  flex: none;
  place-items: center;
  width: 16px;
  height: 16px;
  margin-top: 1px;
  border: 1px solid currentColor;
  border-radius: 3px;
  font-family: var(--sn-mono, ui-monospace, Consolas, monospace);
  font-size: 10px;
  font-weight: 600;
  line-height: 1;
}

.sn-error-actions {
  margin-top: 12px;
}

.sn-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 38px;
  padding: 0 16px;
  border: 0;
  border-radius: 9px;
  font: inherit;
  font-size: 12.5px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    color 150ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1)),
    transform 140ms var(--sn-ease, cubic-bezier(0.2, 0.7, 0.2, 1));
}

.sn-btn.is-paper {
  background: var(--sn-paper, #ededed);
  color: var(--sn-paper-ink, #101011);
}

.sn-btn.is-paper:hover:not(:disabled) {
  background: var(--sn-paper-hover, #f7f7f7);
}

.sn-btn.is-secondary {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text, #ededed);
}

.sn-btn.is-secondary:hover:not(:disabled) {
  background: var(--sn-step-4, #333336);
}

.sn-btn.is-danger {
  background: var(--sn-danger-soft, rgba(229, 72, 77, 0.14));
  color: var(--sn-danger-text, #f0a3a6);
}

.sn-btn.is-danger:hover:not(:disabled) {
  background: rgba(229, 72, 77, 0.22);
}

.sn-btn:active:not(:disabled) {
  transform: translateY(1px);
}

.sn-btn:focus-visible {
  outline: 2px solid var(--sn-accent, #e2603c);
  outline-offset: 3px;
}

.sn-btn:disabled {
  background: var(--sn-step-2, #232325);
  color: var(--sn-text-3, #85858b);
  cursor: not-allowed;
}

.sn-danger-mark {
  display: inline-grid;
  place-items: center;
  width: 14px;
  height: 14px;
  border: 1px solid currentColor;
  border-radius: 3px;
  font-family: var(--sn-mono, ui-monospace, Consolas, monospace);
  font-size: 10px;
  font-weight: 600;
  line-height: 1;
}

@keyframes sn-skel {
  0% {
    background-position: 200% 0;
  }
  100% {
    background-position: -200% 0;
  }
}

@media (max-width: 700px) {
  .sn-card-head {
    padding: 14px 16px 2px;
  }

  .sn-steam-view {
    padding: 14px 16px 18px;
  }

  .sn-data-label {
    width: 76px;
  }

  .sn-unbound-summary .sn-btn,
  .sn-card-actions .sn-btn {
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sn-skel {
    animation: none;
  }

  .sn-btn {
    transition: none;
  }
}
</style>
