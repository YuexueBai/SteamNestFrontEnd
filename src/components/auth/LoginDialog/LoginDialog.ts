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

  function handleDialogOpened(): void {
    loginCardRef.value?.focus()
  }

  function handleClose(): void {
    callbacks.onClose()
  }

  function handleSuccess(session: AuthSession): void {
    callbacks.onSuccess(session)
  }

  function handleRegistered(username: string): void {
    callbacks.onRegistered(username)
  }

  return {
    handleDialogOpened,
    handleClose,
    handleSuccess,
    handleRegistered,
  }
}
