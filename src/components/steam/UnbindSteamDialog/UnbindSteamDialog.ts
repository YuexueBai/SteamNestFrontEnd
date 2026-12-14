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
  return {
    handleDialogOpened: () => cancelButtonRef.value?.focus(),
    requestClose: () => {
      if (!props.busy) callbacks.onClose()
    },
    requestConfirm: () => {
      if (!props.busy) callbacks.onConfirm()
    },
  }
}