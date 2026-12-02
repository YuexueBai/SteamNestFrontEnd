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

import { ApiError, backendMessage } from '@/api/http'
import { fetchServiceFriendRequest, requestServiceAccountFriend } from '@/api/steam'
import type { ListStatus } from '@/types/games'
import type { GiftEligibility } from '@/types/gifts'
import type {
  ServiceFriendRequest,
  SteamAccount,
  SteamBindingStatus,
} from '@/types/steam'
import { formatGameDateTime } from '@/utils/games'

export const STEAM_FRIEND_REQUEST_URL = 'https://steamcommunity.com/my/friends/'

export interface SteamBindFlowHandle {
  focusInput: () => void
}

export interface ServiceAccountFriendDialogProps {
  open: boolean
  token: string
  bindingStatus: SteamBindingStatus
  eligibility: GiftEligibility | null
  eligibilityStatus: ListStatus
  eligibilityError: string
}

export interface ServiceAccountFriendDialogEmits {
  (event: 'close'): void
  (event: 'bound', account: SteamAccount): void
  (event: 'conflict'): void
  (event: 'recheck'): void
  (event: 'unauthorized'): void
}

export function useServiceAccountFriendDialogLogic(
  props: Readonly<ServiceAccountFriendDialogProps>,
  emit: ServiceAccountFriendDialogEmits,
) {
  const titleElementId = `${useId()}-service-friend-title`

  const dialogElement = useTemplateRef<HTMLDialogElement>('dialogElement')
  const closeButtonElement = useTemplateRef<HTMLButtonElement>('closeButtonElement')
  const bindFlowRef = useTemplateRef<SteamBindFlowHandle>('bindFlowRef')

  const currentFriendRequest = ref<ServiceFriendRequest | null>(null)
  const isRequestLoading = ref(false)
  const isRequestSubmitting = ref(false)
  const requestErrorMessage = ref('')
  const isBindFlowBusy = ref(false)

  let requestSequence = 0
  let previousBodyOverflow = ''
  let isScrollLocked = false

  const isBound = computed(() => props.bindingStatus === 'bound')
  const isBindingLoading = computed(
    () => props.bindingStatus === 'idle' || props.bindingStatus === 'loading',
  )
  const isBindingFailed = computed(() => props.bindingStatus === 'error')

  const isEligibilityLoading = computed(
    () =>
      isBound.value &&
      (props.eligibilityStatus === 'idle' || props.eligibilityStatus === 'loading'),
  )
  const isEligibilityFailed = computed(
    () => isBound.value && props.eligibilityStatus === 'error',
  )

  const serviceSteamId = computed(
    () =>
      props.eligibility?.service_steam_id ??
      currentFriendRequest.value?.service_steam_id ??
      null,
  )
  const serviceDisplayName = computed(
    () => props.eligibility?.service_personaname?.trim() || 'SteamNest 礼物号',
  )
  const serviceAvatarUrl = computed(
    () => props.eligibility?.service_avatar_url?.trim() || '',
  )
  const serviceAvatarLoadFailed = ref(false)

  watch(serviceAvatarUrl, () => {
    serviceAvatarLoadFailed.value = false
  })

  const eligibilityReason = computed(() => props.eligibility?.reason ?? null)
  const friendshipDays = computed(() => props.eligibility?.friendship_days ?? null)
  const requiredFriendDays = computed(() => props.eligibility?.required_friend_days ?? 0)
  const eligibleAtText = computed(() => formatGameDateTime(props.eligibility?.eligible_at))

  const isFriendByEligibility = computed(() => {
    if (
      eligibilityReason.value === 'eligible' ||
      eligibilityReason.value === 'check_disabled'
    ) {
      return true
    }
    if (eligibilityReason.value === 'friendship_too_recent') return true
    if (eligibilityReason.value === 'friend_since_unknown') {
      return props.eligibility?.eligible === true
    }
    return false
  })

  const isRequestAccepted = computed(() => currentFriendRequest.value?.status === 'accepted')
  const isRequestPending = computed(() => currentFriendRequest.value?.status === 'pending')
  const isRequestFailed = computed(() => currentFriendRequest.value?.status === 'failed')
  const isFriend = computed(() => isFriendByEligibility.value || isRequestAccepted.value)
  const isFriendshipTooRecent = computed(
    () => eligibilityReason.value === 'friendship_too_recent',
  )
  const requestExpiresAtText = computed(() =>
    formatGameDateTime(currentFriendRequest.value?.expires_at),
  )

  const requestStateErrorMessage = computed(() => {
    if (requestErrorMessage.value) return requestErrorMessage.value
    if (!isRequestFailed.value) return ''
    const detail = currentFriendRequest.value?.error ?? ''
    return backendMessage(detail) ?? '好友申请发送失败，请稍后重试。'
  })

  const friendshipStatusText = computed(() => {
    if (isFriend.value) {
      if (isFriendshipTooRecent.value && friendshipDays.value !== null) {
        return `已是好友 · ${friendshipDays.value} 天`
      }
      return '已是好友'
    }
    if (isRequestPending.value) return '请求已发送 · 待通过'
    if (isRequestFailed.value) return '申请失败'
    if (isRequestLoading.value) return '正在读取…'
    return '尚未添加'
  })

  const guidanceNoteText = computed(() => {
    if (isFriend.value) {
      if (isFriendshipTooRecent.value) {
        return `需满 ${requiredFriendDays.value} 天${eligibleAtText.value ? `，${eligibleAtText.value} 后可赠送` : ''}。`
      }
      if (eligibilityReason.value === 'friend_since_unknown') {
        return '无法确认成为好友时间，当前配置允许赠送。'
      }
      return '好友关系已满足赠送条件。'
    }
    if (isRequestPending.value) {
      return requestExpiresAtText.value
        ? `请在 Steam 中通过好友请求；${requestExpiresAtText.value} 前有效，超时需重新申请。`
        : '请在 Steam 中通过好友请求，然后点击「重新检查」。'
    }
    if (isRequestFailed.value || requestErrorMessage.value) return ''
    return '点击后由服务账号向你发送好友请求。'
  })

  const friendActionLabel = computed(() => {
    if (isFriend.value) return '已是好友'
    if (isRequestPending.value) return '已申请'
    if (isRequestSubmitting.value) return '申请中…'
    return isRequestFailed.value ? '重新申请' : '申请添加'
  })

  const isFriendActionDisabled = computed(
    () =>
      isFriend.value ||
      isRequestPending.value ||
      isRequestSubmitting.value ||
      isRequestLoading.value,
  )

  const isDialogCloseDisabled = computed(
    () => isBindFlowBusy.value || isRequestSubmitting.value,
  )
  const shouldShowSteamLink = computed(() => isRequestPending.value)
  const shouldShowFooterRecheck = computed(() => props.bindingStatus !== 'unbound')
  const isFooterRecheckDisabled = computed(() => {
    if (isBindingLoading.value || isRequestLoading.value) return true
    if (
      isBound.value &&
      (props.eligibilityStatus === 'idle' || props.eligibilityStatus === 'loading')
    ) {
      return true
    }
    return isRequestSubmitting.value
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
    if (props.bindingStatus === 'unbound') bindFlowRef.value?.focusInput()
    else closeButtonElement.value?.focus()
  }

  function closeDialog(): void {
    const dialog = dialogElement.value
    if (dialog?.open) dialog.close()
    unlockBodyScroll()
  }

  watch(
    () => props.open,
    async (open) => {
      if (open) {
        requestErrorMessage.value = ''
        await openDialog()
        if (isBound.value) void loadFriendRequest()
      } else {
        requestSequence += 1
        isRequestLoading.value = false
        closeDialog()
      }
    },
    { flush: 'post' },
  )

  // 切换登录账号或重新登录后，不沿用上一个账号的请求状态。
  watch(
    () => props.token,
    () => {
      requestSequence += 1
      isRequestLoading.value = false
      currentFriendRequest.value = null
      requestErrorMessage.value = ''
    },
  )

  watch(
    () => props.eligibility?.service_steam_id ?? '',
    (nextServiceId) => {
      // 资格读取中 service_steam_id 为空时保留已读到的请求状态；
      // 只有服务账号真的换成另一个时才作废旧请求。
      if (!nextServiceId) return
      if (currentFriendRequest.value?.service_steam_id === nextServiceId) return
      requestSequence += 1
      isRequestLoading.value = false
      currentFriendRequest.value = null
      requestErrorMessage.value = ''
    },
  )

  onMounted(() => {
    if (props.open) {
      void openDialog()
      if (isBound.value) void loadFriendRequest()
    }
  })

  onBeforeUnmount(() => {
    closeDialog()
  })

  function handleRequestClose(): void {
    if (isDialogCloseDisabled.value) return
    emit('close')
  }

  function handleDialogCancel(): void {
    handleRequestClose()
  }

  function handleBackdropClick(event: MouseEvent): void {
    if (event.target !== dialogElement.value) return
    handleRequestClose()
  }

  function handleBindFlowBound(account: SteamAccount): void {
    // 绑定成功后不关闭弹窗，由父级写 store 并重新加载资格。
    isBindFlowBusy.value = false
    requestSequence += 1
    isRequestLoading.value = false
    currentFriendRequest.value = null
    requestErrorMessage.value = ''
    emit('bound', account)
  }

  function handleBindFlowCancel(): void {
    if (isBindFlowBusy.value) return
    emit('close')
  }

  function handleBindFlowBusyChange(busy: boolean): void {
    isBindFlowBusy.value = busy
  }

  function handleBindFlowUnauthorized(): void {
    isBindFlowBusy.value = false
    emit('unauthorized')
  }

  function handleBindFlowConflict(): void {
    isBindFlowBusy.value = false
    emit('conflict')
  }

  function handleServiceAvatarError(): void {
    serviceAvatarLoadFailed.value = true
  }

  async function loadFriendRequest(announceAccepted = true): Promise<void> {
    if (!props.open || !isBound.value || !props.token) return

    const currentSequence = ++requestSequence
    isRequestLoading.value = true
    try {
      const data = await fetchServiceFriendRequest(props.token)
      if (currentSequence !== requestSequence) return
      currentFriendRequest.value = data
      if (data?.status === 'accepted' && announceAccepted && !isFriendByEligibility.value) {
        emit('recheck')
      }
    } catch (caught) {
      if (currentSequence !== requestSequence) return
      if (caught instanceof ApiError && caught.status === 401) {
        emit('unauthorized')
        return
      }
      requestErrorMessage.value =
        caught instanceof ApiError ? caught.message : '读取好友请求状态失败，请稍后重试。'
    } finally {
      if (currentSequence === requestSequence) isRequestLoading.value = false
    }
  }

  async function handleRequestFriend(): Promise<void> {
    if (isFriendActionDisabled.value) return

    const currentSequence = ++requestSequence
    isRequestLoading.value = false
    isRequestSubmitting.value = true
    requestErrorMessage.value = ''

    try {
      const row = await requestServiceAccountFriend(
        props.token,
        props.eligibility?.service_steam_id ??
          currentFriendRequest.value?.service_steam_id ??
          null,
      )
      if (currentSequence !== requestSequence) return
      currentFriendRequest.value = row
      if (row.status === 'accepted' && !isFriendByEligibility.value) emit('recheck')
    } catch (caught) {
      if (currentSequence !== requestSequence) return
      if (caught instanceof ApiError && caught.status === 401) {
        emit('unauthorized')
        return
      }
      requestErrorMessage.value =
        caught instanceof ApiError ? caught.message : '好友申请发送失败，请稍后重试。'
    } finally {
      isRequestSubmitting.value = false
    }
  }

  function handleRecheck(): void {
    if (isFooterRecheckDisabled.value) return
    emit('recheck')
    if (isBound.value) void loadFriendRequest(false)
  }

  return {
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
  }
}
