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

  function handleDialogOpened(): void {
    bindFlowRef.value?.focusInput()
  }

  function handleBusyChange(busy: boolean): void {
    isBusy.value = busy
  }

  function requestClose(): void {
    if (isBusy.value) return
    callbacks.onClose()
  }

  function handleBound(account: SteamAccount): void {
    callbacks.onBound(account)
  }

  function handleUnauthorized(): void {
    callbacks.onUnauthorized()
  }

  function handleConflict(): void {
    callbacks.onConflict()
  }

  return {
    isBusy,
    handleDialogOpened,
    handleBusyChange,
    requestClose,
    handleBound,
    handleUnauthorized,
    handleConflict,
  }
}
