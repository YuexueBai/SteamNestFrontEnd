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

import { ApiError } from '@/api/http'
import { bindSteamAccount, fetchSteamBinding, previewSteamBinding } from '@/api/steam'
import type { SteamAccount, SteamBindPreview } from '@/types/steam'

export type SteamBindStep = 'input' | 'previewing' | 'preview' | 'binding'

export interface SteamBindFlowProps {
  context?: 'account' | 'checkout'
  initialSteamId?: string
  autofocus?: boolean
  /** 流程不读 Pinia；会话 Token 由宿主传入。 */
  token: string
  /** 弹层用它把 aria-labelledby 指向流程标题。 */
  titleId?: string
  /** 内嵌到其它弹层时隐藏自身标题与关闭按钮，由宿主提供标题。 */
  embedded?: boolean
}

export interface SteamBindFlowCallbacks {
  onBound: (account: SteamAccount) => void
  onCancel: () => void
  onPreviewed: (preview: SteamBindPreview) => void
  onBusyChange: (busy: boolean) => void
  onUnauthorized: () => void
  onConflict: () => void
}

function extractErrorDetail(payload: unknown): string {
  if (payload && typeof payload === 'object' && 'detail' in payload) {
    const detail = (payload as { detail?: unknown }).detail
    if (typeof detail === 'string') return detail
  }
  return ''
}

function isUnauthorizedError(caughtError: unknown): boolean {
  return caughtError instanceof ApiError && caughtError.status === 401
}

function isAccountConflictError(caughtError: unknown): boolean {
  return (
    caughtError instanceof ApiError &&
    caughtError.status === 409 &&
    extractErrorDetail(caughtError.payload) ===
      'This account already has a bound Steam account'
  )
}

function resolveErrorMessage(caughtError: unknown): string {
  return caughtError instanceof ApiError ? caughtError.message : '请求失败，请稍后重试。'
}

export function useSteamBindFlowLogic(
  props: Readonly<Required<SteamBindFlowProps>>,
  callbacks: SteamBindFlowCallbacks,
) {
  const componentId = useId()
  const headingId = computed(() => props.titleId || `sn-bind-title-${componentId}`)
  const steamInputId = `sn-bind-input-${componentId}`

  const currentStep = ref<SteamBindStep>('input')
  const steamIdentifierInput = ref(props.initialSteamId)
  const previewAccount = ref<SteamBindPreview | null>(null)
  const errorMessage = ref('')

  const steamInputRef = useTemplateRef<HTMLInputElement>('steamInputRef')
  const confirmButtonRef = useTemplateRef<HTMLButtonElement>('confirmButtonRef')

  let isDisposed = false
  let previewRequestSequence = 0
  let bindRequestSequence = 0

  const isPreviewing = computed(() => currentStep.value === 'previewing')
  const isBinding = computed(() => currentStep.value === 'binding')
  const isRequestBusy = computed(() => isPreviewing.value || isBinding.value)
  const isPreviewVisible = computed(
    () => currentStep.value === 'preview' || currentStep.value === 'binding',
  )
  const canReturnToInput = computed(() => currentStep.value === 'preview')
  const trimmedIdentifier = computed(() => steamIdentifierInput.value.trim())
  const canQueryAccount = computed(
    () => currentStep.value === 'input' && trimmedIdentifier.value.length > 0,
  )

  function focusInput(): void {
    void nextTick(() => steamInputRef.value?.focus())
  }

  watch(isBinding, (busy) => callbacks.onBusyChange(busy))

  onMounted(() => {
    if (props.autofocus) focusInput()
  })

  onBeforeUnmount(() => {
    isDisposed = true
    previewRequestSequence += 1
    bindRequestSequence += 1
    callbacks.onBusyChange(false)
  })

  function handleIdentifierInput(): void {
    if (errorMessage.value) errorMessage.value = ''
  }

  async function runPreview(): Promise<void> {
    if (currentStep.value !== 'input') return

    const identifier = trimmedIdentifier.value
    if (!identifier) {
      steamInputRef.value?.focus()
      return
    }

    const requestSequence = ++previewRequestSequence
    errorMessage.value = ''
    currentStep.value = 'previewing'

    try {
      const previewResult = await previewSteamBinding(props.token, identifier)
      if (isDisposed || requestSequence !== previewRequestSequence) return
      previewAccount.value = previewResult
      currentStep.value = 'preview'
      callbacks.onPreviewed(previewResult)
      await nextTick()
      if (!isDisposed && requestSequence === previewRequestSequence) {
        confirmButtonRef.value?.focus()
      }
    } catch (caughtError) {
      if (isDisposed || requestSequence !== previewRequestSequence) return
      if (isUnauthorizedError(caughtError)) {
        currentStep.value = 'input'
        callbacks.onUnauthorized()
        return
      }
      if (isAccountConflictError(caughtError)) {
        currentStep.value = 'input'
        callbacks.onConflict()
        return
      }
      errorMessage.value = resolveErrorMessage(caughtError)
      currentStep.value = 'input'
      void nextTick(() => steamInputRef.value?.focus())
    }
  }

  async function confirmBind(): Promise<void> {
    if (currentStep.value !== 'preview' || !previewAccount.value) return

    const requestSequence = ++bindRequestSequence
    errorMessage.value = ''
    currentStep.value = 'binding'

    try {
      // 只提交预览返回的 steam_id，保证展示与写库是同一个账号。
      const boundAccount = await bindSteamAccount(props.token, previewAccount.value.steam_id)
      if (isDisposed || requestSequence !== bindRequestSequence) return
      callbacks.onBound(boundAccount)
    } catch (caughtError) {
      if (isDisposed || requestSequence !== bindRequestSequence) return
      if (isUnauthorizedError(caughtError)) {
        callbacks.onUnauthorized()
        return
      }
      if (isAccountConflictError(caughtError)) {
        callbacks.onConflict()
        return
      }

      // 网络中断等：先确认是否已经写入，避免重复绑定。
      try {
        const bindingStatus = await fetchSteamBinding(props.token)
        if (isDisposed || requestSequence !== bindRequestSequence) return
        if (bindingStatus.bound && bindingStatus.steam_account) {
          callbacks.onBound(bindingStatus.steam_account)
          return
        }
      } catch (verifyError) {
        if (isDisposed || requestSequence !== bindRequestSequence) return
        if (isUnauthorizedError(verifyError)) {
          callbacks.onUnauthorized()
          return
        }
      }

      errorMessage.value = resolveErrorMessage(caughtError)
      currentStep.value = 'preview'
      void nextTick(() => confirmButtonRef.value?.focus())
    }
  }

  function returnToInput(): void {
    if (currentStep.value !== 'preview') return
    currentStep.value = 'input'
    previewAccount.value = null
    errorMessage.value = ''
    void nextTick(() => steamInputRef.value?.focus())
  }

  function requestCancel(): void {
    if (isBinding.value) return
    callbacks.onCancel()
  }

  return {
    headingId,
    steamInputId,
    steamIdentifierInput,
    previewAccount,
    errorMessage,
    isPreviewing,
    isBinding,
    isRequestBusy,
    isPreviewVisible,
    canReturnToInput,
    canQueryAccount,
    focusInput,
    handleIdentifierInput,
    runPreview,
    confirmBind,
    returnToInput,
    requestCancel,
  }
}
