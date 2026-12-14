import { useTemplateRef } from 'vue'

import type { AuthSession, AuthTab } from '@/types/auth'

export interface LoginCardHandle {
  focus: () => void
}
export interface LoginDialogProps {
  open: boolean
  initialTab?: AuthTab
  allowRegister?: boolean
}
export interface LoginDialogCallbacks {
  onClose: () => void
  onSuccess: (session: AuthSession) => void
  onRegistered: (username: string) => void
}
export function useLoginDialogLogic(callbacks: LoginDialogCallbacks) {
  const loginCardRef = useTemplateRef<LoginCardHandle>('loginCardRef')
  return {
    handleDialogOpened: () => loginCardRef.value?.focus(),
    handleClose: () => callbacks.onClose(),
    handleSuccess: (session: AuthSession) => callbacks.onSuccess(session),
    handleRegistered: (username: string) => callbacks.onRegistered(username),
  }
}