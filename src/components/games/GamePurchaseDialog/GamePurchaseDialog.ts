import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useId,
  useTemplateRef,
  watch,
} from 'vue'

import { fetchGameDetail } from '@/api/games'
import { ApiError } from '@/api/http'
import type { GameDetail, GameSummary, ListStatus } from '@/types/games'
import {
  gameDescription,
  gameInitial,
  gamePriceText,
  safeImageUrl,
} from '@/utils/games'

export interface GamePurchaseDialogProps {
  open: boolean
  token: string
  game: GameSummary | null
  recipientSteamId: string
  /** 页面选中的赠送服务账号昵称；为空时不展示该行 */
  serviceName?: string
  /** 当前选中的服务账号，用于按余额计算可购状态 */
  providerId?: string | null
  submitting: boolean
  error: string
}

export interface GamePurchaseDialogEmits {
  (event: 'close'): void
  (event: 'submit', message: string): void
  (event: 'unauthorized'): void
  (event: 'forbidden'): void
}

export function useGamePurchaseDialogLogic(
  props: Readonly<GamePurchaseDialogProps>,
  emit: GamePurchaseDialogEmits,
) {
  const uniquePrefix = useId()
  const titleElementId = `${uniquePrefix}-game-purchase-title`
  const messageInputId = `${uniquePrefix}-game-purchase-message`

  const dialogElement = useTemplateRef<HTMLDialogElement>('dialogElement')
  const closeButtonElement = useTemplateRef<HTMLButtonElement>('closeButtonElement')
  const messageTextareaElement = useTemplateRef<HTMLTextAreaElement>('messageTextareaElement')

  const gameDetail = ref<GameDetail | null>(null)
  const detailStatus = ref<ListStatus>('idle')
  const detailErrorMessage = ref('')
  const giftMessage = ref('')
  const coverLoadFailed = ref(false)

  let loadSequence = 0
  let isDisposed = false
  let previousBodyOverflow = ''
  let isScrollLocked = false

  onMounted(() => {
    if (props.open) {
      giftMessage.value = ''
      void openDialog()
      void loadGameDetail()
    }
  })

  onBeforeUnmount(() => {
    isDisposed = true
    loadSequence += 1
    closeDialog()
  })

  const gameTitle = computed(
    () => gameDetail.value?.name?.trim() || props.game?.name?.trim() || '',
  )
  const fallbackInitial = computed(() => gameInitial(gameTitle.value))
  const coverImageUrl = computed(() =>
    safeImageUrl(gameDetail.value?.image_url ?? props.game?.image_url ?? null),
  )
  const shouldShowCover = computed(() => Boolean(coverImageUrl.value) && !coverLoadFailed.value)
  const currentPriceText = computed(() => gamePriceText(gameDetail.value?.price ?? null))
  const gameDescriptionText = computed(() => gameDescription(gameDetail.value))
  const giftMessageLength = computed(() => giftMessage.value.length)

  const isLoadingDetail = computed(
    () => detailStatus.value === 'idle' || detailStatus.value === 'loading',
  )
  const hasDetailError = computed(() => detailStatus.value === 'error')
  const isDetailReady = computed(() => detailStatus.value === 'ready')

  const canConfirmPurchase = computed(
    () =>
      isDetailReady.value &&
      gameDetail.value !== null &&
      gameDetail.value.price !== null &&
      gameDetail.value.price.final_cents !== null &&
      !props.submitting,
  )

  watch(coverImageUrl, () => {
    coverLoadFailed.value = false
  })

  function lockBodyScroll(): void {
    if (isScrollLocked) return
    previousBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    isScrollLocked = true
  }

  function unlockBodyScroll(): void {
    if (!isScrollLocked) return
    document.body.style.overflow = previousBodyOverflow
    isScrollLocked = false
  }

  async function openDialog(): Promise<void> {
    const dialog = dialogElement.value
    if (!dialog) return
    if (!dialog.open) {
      try {
        dialog.showModal()
      } catch {
        dialog.setAttribute('open', '')
      }
    }
    lockBodyScroll()
    await nextTick()
    closeButtonElement.value?.focus()
  }

  function closeDialog(): void {
    const dialog = dialogElement.value
    if (dialog?.open) dialog.close()
    unlockBodyScroll()
  }

  async function loadGameDetail(): Promise<void> {
    if (!props.game || !props.token) return

    const requestSequence = ++loadSequence
    gameDetail.value = null
    detailStatus.value = 'loading'
    detailErrorMessage.value = ''

    try {
      const data = await fetchGameDetail(props.token, props.game.app_id, props.providerId)
      if (isDisposed || requestSequence !== loadSequence) return
      gameDetail.value = data
      detailStatus.value = 'ready'
      await nextTick()
      if (props.open && requestSequence === loadSequence) {
        messageTextareaElement.value?.focus()
      }
    } catch (caught) {
      if (isDisposed || requestSequence !== loadSequence) return
      if (caught instanceof ApiError && caught.status === 401) {
        emit('unauthorized')
        return
      }
      if (caught instanceof ApiError && caught.status === 403) {
        emit('forbidden')
        return
      }
      detailErrorMessage.value =
        caught instanceof ApiError ? caught.message : '读取游戏信息失败，请稍后重试。'
      detailStatus.value = 'error'
    }
  }

  watch(
    () => props.open,
    async (open) => {
      if (open) {
        giftMessage.value = ''
        coverLoadFailed.value = false
        await openDialog()
        void loadGameDetail()
      } else {
        loadSequence += 1
        closeDialog()
      }
    },
    { flush: 'post' },
  )

  function handleRequestClose(): void {
    if (props.submitting) return
    emit('close')
  }

  function handleDialogCancel(): void {
    handleRequestClose()
  }

  function handleBackdropClick(event: MouseEvent): void {
    if (event.target !== dialogElement.value) return
    handleRequestClose()
  }

  function handleCoverError(): void {
    coverLoadFailed.value = true
  }

  function handleConfirmPurchase(): void {
    if (!canConfirmPurchase.value) return
    emit('submit', giftMessage.value.trim())
  }

  return {
    titleElementId,
    messageInputId,
    detailErrorMessage,
    giftMessage,
    gameTitle,
    fallbackInitial,
    coverImageUrl,
    shouldShowCover,
    currentPriceText,
    gameDescriptionText,
    giftMessageLength,
    isLoadingDetail,
    hasDetailError,
    canConfirmPurchase,
    loadGameDetail,
    handleRequestClose,
    handleDialogCancel,
    handleBackdropClick,
    handleCoverError,
    handleConfirmPurchase,
  }
}
