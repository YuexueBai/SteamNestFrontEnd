import type { AwardProviderView } from '@/types/awards'

import type { ProviderRowContent } from '../AwardProviderRow/ProviderRowContent'

export interface MobileProviderSheetProps {
  open: boolean
  providers: AwardProviderView[]
  providerId: string | null
  rowContents: Record<string, ProviderRowContent>
  loading?: boolean
}
export type MobileProviderSheetEmit = {
  close: []
  'select-provider': [steamId: string]
  'add-friend': [steamId: string]
  'copy-friend-code': [steamId: string]
}
type MobileProviderSheetEmitFn = {
  (event: 'close'): void
  (event: 'select-provider', steamId: string): void
  (event: 'add-friend', steamId: string): void
  (event: 'copy-friend-code', steamId: string): void
}
export function useMobileProviderSheetLogic(emit: MobileProviderSheetEmitFn) {
  return {
    handleClose: () => emit('close'),
    // 选择后自动收起；好友操作保留抽屉与行内反馈。
    handleSelectProvider: (steamId: string) => {
      emit('select-provider', steamId)
      emit('close')
    },
    handleAddFriend: (steamId: string) => emit('add-friend', steamId),
    handleCopyFriendCode: (steamId: string) => emit('copy-friend-code', steamId),
  }
}
