import { useTemplateRef } from 'vue'

export const UNBIND_STEAM_DIALOG_TITLE_ID = 'sn-unbind-title'

export interface UnbindSteamDialogProps {
  open: boolean
  busy?: boolean
  error?: string
}

export interface UnbindSteamDialogCallbacks {
  onClose: () => void
  onConfirm: () => void
}

export function useUnbindSteamDialogLogic(
  props: Readonly<Required<UnbindSteamDialogProps>>,
  callbacks: UnbindSteamDialogCallbacks,
) {
  const cancelButtonRef = useTemplateRef<HTMLButtonElement>('cancelButtonRef')

  function handleDialogOpened(): void {
    cancelButtonRef.value?.focus()
  }

  function requestClose(): void {
    if (props.busy) return
    callbacks.onClose()
  }

  function requestConfirm(): void {
    if (props.busy) return
    callbacks.onConfirm()
  }

  return {
    handleDialogOpened,
    requestClose,
    requestConfirm,
  }
}
