import { ref, useTemplateRef, watch } from 'vue'

import type { SteamAccount } from '@/types/steam'

export const STEAM_BIND_DIALOG_TITLE_ID = 'sn-bind-dialog-title'
export interface SteamBindFlowHandle {
  focusInput: () => void
}
export interface SteamBindDialogProps {
  open: boolean
  token: string
  context?: 'account' | 'checkout'
}
export interface SteamBindDialogCallbacks {
  onClose: () => void
  onBound: (account: SteamAccount) => void
  onUnauthorized: () => void
  onConflict: () => void
}
export function useSteamBindDialogLogic(
  props: Readonly<Required<SteamBindDialogProps>>,
  callbacks: SteamBindDialogCallbacks,
) {
  const bindFlowRef = useTemplateRef<SteamBindFlowHandle>('bindFlowRef')
  const isBusy = ref(false)
  watch(
    () => props.open,
    () => {
      isBusy.value = false
    },
  )
  return {
    isBusy,
    handleDialogOpened: () => bindFlowRef.value?.focusInput(),
    handleBusyChange: (busy: boolean) => {
      isBusy.value = busy
    },
    requestClose: () => {
      if (!isBusy.value) callbacks.onClose()
    },
    handleBound: callbacks.onBound,
    handleUnauthorized: callbacks.onUnauthorized,
    handleConflict: callbacks.onConflict,
  }
}