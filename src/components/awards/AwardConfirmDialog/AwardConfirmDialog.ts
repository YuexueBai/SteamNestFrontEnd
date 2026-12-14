import { computed, nextTick, useId, useTemplateRef, watch } from 'vue'

import type { Award, AwardOffer, AwardOrder, AwardProviderView } from '@/types/awards'
import { awardTitle, formatCents, formatPoints, listPriceCents } from '@/utils/awards'

export interface AwardConfirmDialogProps {
  open: boolean
  step: 'confirm' | 'success'
  offer: AwardOffer | null
  provider: AwardProviderView | null
  confirmAwards: Award[]
  successAwards: Award[]
  selectedPoints: number
  submitting: boolean
  error: string
  order: AwardOrder | null
  successText: string
  successDetail: string
}
export type AwardConfirmDialogEmit = { close: []; confirm: [] }
type AwardConfirmDialogEmitFn = {
  (event: 'close'): void
  (event: 'confirm'): void
}
export function useAwardConfirmDialogLogic(
  props: Readonly<AwardConfirmDialogProps>,
  emit: AwardConfirmDialogEmitFn,
) {
  const dialogCardRef = useTemplateRef<HTMLElement>('dialogCardRef')
  const titleId = `${useId()}-dialog-title`
  const offlineNoticeText = '线下交易模式：订购不提前锁定点数，游戏与荣誉合计最多同时保留 3 笔待审批订单，永不自动过期，确认收款后由管理员按顺序发货。'
  const confirmButtonLabel = computed(() => (props.submitting ? '订购中…' : '确认订购'))
  const targetDisplayName = computed(() => props.offer?.target.personaname || props.offer?.target.steam_id || '')
  const providerDisplayName = computed(() => props.provider?.nickname || props.provider?.steam_id || '')
  const confirmSummaryText = computed(() => {
    const awardCount = props.confirmAwards.length
    return !awardCount || !props.offer ? '' : `为 ${targetDisplayName.value} 订购以下 ${awardCount} 个荣誉？`
  })
  const priceSummaryLine = computed(() => {
    if (!props.offer) return ''
    const totalCents = listPriceCents(props.selectedPoints, props.offer)
    return `共 ${formatPoints(props.selectedPoints)} 点 · 应付 ${formatCents(totalCents, props.offer.currency)} · 服务账号 ${providerDisplayName.value}`
  })
  const confirmArtSize = computed(() => (props.confirmAwards.length > 1 ? 44 : 64))
  const confirmAwardRows = computed<Award[][]>(() => {
    const awards = props.confirmAwards
    if (awards.length === 0) return []
    if (awards.length <= 6) return [awards]
    const firstRowCount = Math.ceil(awards.length / 2)
    return [awards.slice(0, firstRowCount), awards.slice(firstRowCount)]
  })
  const resultTitle = computed(() => {
    const status = props.order?.status
    if (status === 'paid' || status === 'delivering') return '正在送出'
    if (status === 'pending_payment') return '订购已提交'
    if (status === 'partially_delivered' || status === 'failed') return '交付未完成'
    return '已送出'
  })
  watch(
    () => props.step,
    async () => {
      if (!props.open) return
      await nextTick()
      dialogCardRef.value?.focus()
    },
  )
  return {
    titleId, confirmSummaryText, priceSummaryLine, offlineNoticeText, confirmButtonLabel, confirmArtSize,
    confirmAwardRows, resultTitle, getAwardTitle: (award: Award) => awardTitle(award),
    handleCloseRequest: () => {
      if (!props.submitting) emit('close')
    },
    handleDialogOpened: () => dialogCardRef.value?.focus(),
    handleConfirmClick: () => emit('confirm'),
  }
}