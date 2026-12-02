import { computed, useId } from 'vue'

import type { EligibilityView } from '@/composables/useGiftEligibility'
import type { GameSummary, ListStatus } from '@/types/games'
import type { GiftProvider } from '@/types/gifts'
import type { SteamAccount } from '@/types/steam'
import {
  gameDiscountText,
  gameOriginalPriceText,
  gamePriceText,
} from '@/utils/games'

export interface GameSettlePanelProps {
  providers: GiftProvider[]
  providerId: string | null
  providersStatus: ListStatus
  providersError: string
  eligibilityView: EligibilityView
  eligibilityRefreshing: boolean
  bound: boolean
  bindingLoading: boolean
  bindingError: string
  account: SteamAccount | null
  selectedGame: GameSummary | null
  submitting: boolean
}

export interface GameSettlePanelEmits {
  (event: 'select-provider', steamId: string): void
  (event: 'refresh-eligibility'): void
  (event: 'add-friend'): void
  (event: 'retry-binding'): void
  (event: 'buy'): void
  (event: 'login'): void
  (event: 'bind'): void
}

export function useGameSettlePanelLogic(
  props: Readonly<GameSettlePanelProps>,
  emit: GameSettlePanelEmits,
) {
  const headingId = `${useId()}-game-settle-title`

  const recipientTargetMode = computed<'loading' | 'unbound' | 'ready'>(() => {
    if (props.bindingLoading) return 'loading'
    return props.bound ? 'ready' : 'unbound'
  })

  const currentGame = computed(() => props.selectedGame)
  const currentPriceText = computed(() =>
    currentGame.value ? gamePriceText(currentGame.value.price) : '—',
  )
  const originalPriceText = computed(() =>
    gameOriginalPriceText(currentGame.value?.price ?? null),
  )
  const discountBadgeText = computed(() =>
    gameDiscountText(currentGame.value?.price ?? null),
  )

  const isBalanceBlocked = computed(() => currentGame.value?.purchasable === false)
  const balanceBlockedMessage = computed(() => {
    if (!isBalanceBlocked.value) return ''
    return currentGame.value?.purchase_block_reason === 'insufficient_balance'
      ? '服务账号余额不足'
      : '当前服务账号暂不可购买'
  })
  const isEligibilityBlocked = computed(
    () => props.bound && !props.eligibilityView.canPurchase,
  )

  const isBuyDisabled = computed(
    () =>
      !currentGame.value ||
      !props.bound ||
      props.bindingLoading ||
      props.eligibilityView.loading ||
      isEligibilityBlocked.value ||
      isBalanceBlocked.value ||
      props.submitting,
  )

  const statusHint = computed(() => {
    if (!currentGame.value) return '选择一款游戏后继续'
    if (isBalanceBlocked.value) return balanceBlockedMessage.value
    if (props.bindingLoading) return '正在读取绑定状态'
    if (props.bindingError) return props.bindingError
    if (!props.bound) return '绑定 Steam 后才能赠送'
    if (props.eligibilityView.loading) return props.eligibilityView.text
    if (isEligibilityBlocked.value) return props.eligibilityView.text
    return ''
  })

  const buyButtonTooltip = computed(() =>
    isBuyDisabled.value && statusHint.value
      ? `暂不可购买：${statusHint.value}`
      : '购买并赠送',
  )

  const eligibilityErrorMessage = computed(() =>
    props.eligibilityView.tone === 'error' ? props.eligibilityView.text : '',
  )

  function handleBuy(): void {
    if (isBuyDisabled.value) return
    emit('buy')
  }

  function handleSelectProvider(steamId: string): void {
    emit('select-provider', steamId)
  }

  function handleRefreshEligibility(): void {
    emit('refresh-eligibility')
  }

  function handleAddFriend(): void {
    emit('add-friend')
  }

  function handleLogin(): void {
    emit('login')
  }

  function handleBind(): void {
    emit('bind')
  }

  function handleRetryBinding(): void {
    emit('retry-binding')
  }

  return {
    headingId,
    recipientTargetMode,
    currentPriceText,
    originalPriceText,
    discountBadgeText,
    isBuyDisabled,
    statusHint,
    buyButtonTooltip,
    eligibilityErrorMessage,
    handleBuy,
    handleSelectProvider,
    handleRefreshEligibility,
    handleAddFriend,
    handleLogin,
    handleBind,
    handleRetryBinding,
  }
}
