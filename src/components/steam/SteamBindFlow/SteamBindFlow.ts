import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, useTemplateRef, watch } from 'vue'

import { ApiError, apiErrorCode, readErrorDetail } from '@/api/http'
import { previewSteamBinding } from '@/api/steam'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { SteamAccount, SteamBindPreview } from '@/types/steam'

export type SteamBindStep = 'input' | 'previewing' | 'preview' | 'binding'
export interface SteamBindFlowProps {
  context?: 'account' | 'checkout'; initialSteamId?: string; autofocus?: boolean
  token: string; titleId?: string; embedded?: boolean
}
export interface SteamBindFlowCallbacks {
  onBound: (account: SteamAccount) => void; onCancel: () => void; onPreviewed: (preview: SteamBindPreview) => void
  onBusyChange: (busy: boolean) => void; onUnauthorized: () => void; onConflict: () => void
}
const isUnauthorized = (caught: unknown): boolean => caught instanceof ApiError && caught.status === 401
function isAccountConflict(caught: unknown): boolean {
  if (!(caught instanceof ApiError) || caught.status !== 409) return false
  return apiErrorCode(caught.payload) === 'steam_account_already_bound' || readErrorDetail(caught.payload) === 'This account already has a bound Steam account'
}
const errorMessageOf = (caught: unknown): string => (caught instanceof ApiError ? caught.message : '请求失败，请稍后重试。')

export function useSteamBindFlowLogic(props: Readonly<Required<SteamBindFlowProps>>, callbacks: SteamBindFlowCallbacks) {
  const steamBindingStore = useSteamBindingStore()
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
  const isPreviewVisible = computed(() => currentStep.value === 'preview' || currentStep.value === 'binding')
  const canReturnToInput = computed(() => currentStep.value === 'preview')
  const trimmedIdentifier = computed(() => steamIdentifierInput.value.trim())
  const canQueryAccount = computed(() => currentStep.value === 'input' && trimmedIdentifier.value.length > 0)
  function focusInput(): void { void nextTick().then(() => steamInputRef.value?.focus()) }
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
  function handleIdentifierInput(): void { if (errorMessage.value) errorMessage.value = '' }
  async function runPreview(): Promise<void> {
    if (currentStep.value !== 'input') return
    const identifier = trimmedIdentifier.value
    if (!identifier) return void steamInputRef.value?.focus()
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
      if (!isDisposed && requestSequence === previewRequestSequence) confirmButtonRef.value?.focus()
    } catch (caught) {
      if (isDisposed || requestSequence !== previewRequestSequence) return
      if (isUnauthorized(caught)) {
        currentStep.value = 'input'
        callbacks.onUnauthorized()
        return
      }
      if (isAccountConflict(caught)) {
        currentStep.value = 'input'
        callbacks.onConflict()
        return
      }
      errorMessage.value = errorMessageOf(caught)
      currentStep.value = 'input'
      void nextTick().then(() => steamInputRef.value?.focus())
    }
  }
  async function confirmBind(): Promise<void> {
    if (currentStep.value !== 'preview' || !previewAccount.value) return
    const requestSequence = ++bindRequestSequence
    errorMessage.value = ''
    currentStep.value = 'binding'
    try {
      // 经唯一绑定 store 写入，保证预览账号与落库账号一致且全局状态同步。
      const boundAccount = await steamBindingStore.bind(previewAccount.value.steam_id)
      if (isDisposed || requestSequence !== bindRequestSequence) return
      callbacks.onBound(boundAccount)
    } catch (caught) {
      if (isDisposed || requestSequence !== bindRequestSequence) return
      if (isUnauthorized(caught)) return void callbacks.onUnauthorized()
      if (isAccountConflict(caught)) return void callbacks.onConflict()
      // 网络中断等：先确认是否已经写入，避免重复绑定。
      await steamBindingStore.load(true)
      if (isDisposed || requestSequence !== bindRequestSequence) return
      if (steamBindingStore.status === 'bound' && steamBindingStore.account) {
        callbacks.onBound(steamBindingStore.account)
        return
      }
      errorMessage.value = errorMessageOf(caught)
      currentStep.value = 'preview'
      void nextTick().then(() => confirmButtonRef.value?.focus())
    }
  }
  function returnToInput(): void {
    if (currentStep.value !== 'preview') return
    currentStep.value = 'input'
    previewAccount.value = null
    errorMessage.value = ''
    void nextTick().then(() => steamInputRef.value?.focus())
  }
  const requestCancel = (): void => {
    if (!isBinding.value) callbacks.onCancel()
  }
  return {
    headingId, steamInputId, steamIdentifierInput, previewAccount, errorMessage, isPreviewing, isBinding,
    isRequestBusy, isPreviewVisible, canReturnToInput, canQueryAccount, focusInput, handleIdentifierInput,
    runPreview, confirmBind, returnToInput, requestCancel,
  }
}
