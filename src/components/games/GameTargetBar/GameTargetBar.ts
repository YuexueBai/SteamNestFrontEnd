import { computed, onMounted } from 'vue'

import { useAwardAssetsStore } from '@/stores/awardAssets'
import type { SteamAccount } from '@/types/steam'

export type GameTargetMode = 'anonymous' | 'unbound' | 'ready' | 'loading'

export interface GameTargetBarProps {
  mode: GameTargetMode
  /** 绑定状态读取中：只显示占位 */
  loading?: boolean
  /** 绑定状态查询失败时的内联错误 */
  error?: string
  account: SteamAccount | null
}

export interface GameTargetBarEmits {
  (event: 'login'): void
  (event: 'bind'): void
  (event: 'retry'): void
}

export function useGameTargetBarLogic(
  props: Readonly<GameTargetBarProps>,
  emit: GameTargetBarEmits,
) {
  const awardAssetsStore = useAwardAssetsStore()

  onMounted(() => {
    void awardAssetsStore.ensureLoaded()
  })

  const isLoadingState = computed(() => Boolean(props.loading) || props.mode === 'loading')
  const recipientSteamId = computed(() => props.account?.steam_id ?? '')
  const recipientDisplayName = computed(
    () =>
      awardAssetsStore.userName(recipientSteamId.value) ||
      recipientSteamId.value ||
      '已绑定的 Steam 账号',
  )

  function handleLogin(): void {
    emit('login')
  }

  function handleBind(): void {
    emit('bind')
  }

  function handleRetry(): void {
    emit('retry')
  }

  return {
    isLoadingState,
    recipientSteamId,
    recipientDisplayName,
    handleLogin,
    handleBind,
    handleRetry,
  }
}
