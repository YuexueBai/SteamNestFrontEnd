import { computed } from 'vue'

import type { AwardAccessState } from '@/types/awards'

export interface MobileCheckoutDockProps {
  mode: AwardAccessState
  loading?: boolean
  bindingError?: string
  isGamesTab: boolean
  priceText: string
  discountLabel?: string
  summaryText: string
  statusHint?: string
  priceAriaLabel: string
  buyLabel: string
  buyTooltip?: string
  buyDisabled: boolean
  buyBusy: boolean
}
export type MobileCheckoutDockEmit = {
  login: []
  bind: []
  retry: []
  buy: []
  'disabled-buy-tap': []
}
type MobileCheckoutDockEmitFn = {
  (event: 'login'): void
  (event: 'bind'): void
  (event: 'retry'): void
  (event: 'buy'): void
  (event: 'disabled-buy-tap'): void
}
export function useMobileCheckoutDockLogic(
  props: Readonly<MobileCheckoutDockProps>,
  emit: MobileCheckoutDockEmitFn,
) {
  const isSkeleton = computed(() => Boolean(props.loading) || props.mode === 'loading')
  const isTitleHeadline = computed(() => props.mode === 'anonymous' || props.mode === 'error')
  const headline = computed(() => {
    if (props.mode === 'anonymous') return props.isGamesTab ? '登录后购买并赠送' : '登录后送出'
    if (props.mode === 'error') return '读取绑定状态失败'
    return props.priceText || '—'
  })
  const showDiscount = computed(() => !isTitleHeadline.value && Boolean(props.discountLabel))
  const secondaryText = computed(() => props.statusHint || props.summaryText)
  const showRetry = computed(() => props.mode === 'error' || (props.mode === 'unbound' && Boolean(props.bindingError)))
  function handleBuy(): void {
    if (props.buyBusy) return
    if (props.buyDisabled) return void emit('disabled-buy-tap')
    emit('buy')
  }
  return {
    isSkeleton, isTitleHeadline, headline, showDiscount, secondaryText, showRetry, handleBuy,
    handleLogin: () => emit('login'),
    handleBind: () => emit('bind'),
    handleRetry: () => emit('retry'),
  }
}
