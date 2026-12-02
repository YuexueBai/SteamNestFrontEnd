import { computed } from 'vue'

import type { EligibilityView } from '@/composables/useGiftEligibility'

export interface GiftEligibilityBarProps {
  view: EligibilityView
  refreshing?: boolean
}

export interface GiftEligibilityBarEmits {
  (event: 'refresh'): void
  (event: 'add-friend'): void
}

export function useGiftEligibilityBarLogic(
  props: Readonly<GiftEligibilityBarProps>,
  emit: GiftEligibilityBarEmits,
) {
  const isBusy = computed(() => Boolean(props.view.loading || props.refreshing))

  function handleRefresh(): void {
    if (isBusy.value) return
    emit('refresh')
  }

  function handleAddFriend(): void {
    emit('add-friend')
  }

  return {
    isBusy,
    handleRefresh,
    handleAddFriend,
  }
}
