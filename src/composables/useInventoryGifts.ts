import { onBeforeUnmount, ref } from 'vue'

import { fetchGiftInventory, fetchSteamGifts, sendSteamGift } from '@/api/gifts'
import { ApiError } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import type { ListStatus } from '@/types/games'
import type { GiftInventoryItem, SteamGift } from '@/types/gifts'

export interface UseInventoryGiftsOptions {
  onUnauthorized: () => void
}

export type SendGiftResult =
  | { ok: true; gift: SteamGift }
  | { ok: false; kind: 'unauthorized' | 'error'; message: string }

const INVENTORY_ERROR = '读取 Steam 礼物库存失败，请稍后重试。'
const HISTORY_ERROR = '读取赠送记录失败，请稍后重试。'
const SEND_ERROR = '赠送失败，请稍后重试。'

/** 库存礼物：库存、赠送记录与发送；库存与好友互不依赖。 */
export function useInventoryGifts(options: UseInventoryGiftsOptions) {
  const auth = useAuthStore()

  const inventory = ref<GiftInventoryItem[]>([])
  const inventoryStatus = ref<ListStatus>('idle')
  const inventoryError = ref('')

  const history = ref<SteamGift[]>([])
  const historyStatus = ref<ListStatus>('idle')
  const historyError = ref('')

  const sending = ref(false)

  let inventorySeq = 0
  let historySeq = 0
  let disposed = false
  let inventoryPromise: Promise<void> | null = null
  let historyPromise: Promise<void> | null = null

  onBeforeUnmount(() => {
    disposed = true
    inventorySeq += 1
    historySeq += 1
  })

  function loadInventory(silent = false): Promise<void> {
    const token = auth.session?.accessToken
    if (!token) return Promise.resolve()
    if (inventoryPromise && !silent) return inventoryPromise

    const mySequence = ++inventorySeq
    if (!silent) {
      inventoryStatus.value = 'loading'
      inventoryError.value = ''
    }

    const task = (async () => {
      try {
        const data = await fetchGiftInventory(token)
        if (disposed || mySequence !== inventorySeq) return
        inventory.value = data
        inventoryStatus.value = 'ready'
        inventoryError.value = ''
      } catch (caught) {
        if (disposed || mySequence !== inventorySeq) return
        if (caught instanceof ApiError && caught.status === 401) {
          inventoryStatus.value = 'idle'
          options.onUnauthorized()
          return
        }
        if (!silent) {
          inventoryError.value =
            caught instanceof ApiError ? caught.message : INVENTORY_ERROR
          inventoryStatus.value = 'error'
        }
      }
    })()

    inventoryPromise = task
    void task.finally(() => {
      if (inventoryPromise === task) inventoryPromise = null
    })
    return task
  }

  function loadHistory(silent = false): Promise<void> {
    const token = auth.session?.accessToken
    if (!token) return Promise.resolve()
    if (historyPromise && !silent) return historyPromise

    const mySequence = ++historySeq
    if (!silent) {
      historyStatus.value = 'loading'
      historyError.value = ''
    }

    const task = (async () => {
      try {
        const data = await fetchSteamGifts(token)
        if (disposed || mySequence !== historySeq) return
        history.value = Array.isArray(data) ? data : []
        historyStatus.value = 'ready'
        historyError.value = ''
      } catch (caught) {
        if (disposed || mySequence !== historySeq) return
        if (caught instanceof ApiError && caught.status === 401) {
          historyStatus.value = 'idle'
          options.onUnauthorized()
          return
        }
        if (!silent) {
          historyError.value = caught instanceof ApiError ? caught.message : HISTORY_ERROR
          historyStatus.value = 'error'
        }
      }
    })()

    historyPromise = task
    void task.finally(() => {
      if (historyPromise === task) historyPromise = null
    })
    return task
  }

  async function refreshSilent(): Promise<void> {
    await Promise.all([loadInventory(true), loadHistory(true)])
  }

  async function send(
    giftId: string,
    recipientSteamId: string,
    message: string,
  ): Promise<SendGiftResult> {
    const token = auth.session?.accessToken
    if (!token) return { ok: false, kind: 'unauthorized', message: '' }
    if (sending.value) return { ok: false, kind: 'error', message: '' }

    sending.value = true
    try {
      const gift = await sendSteamGift(token, {
        giftId,
        recipientSteamId,
        message: message.trim() || undefined,
      })
      if (disposed) return { ok: false, kind: 'error', message: '' }
      // 成功与失败都可能改变库存与记录，统一静默刷新。
      await refreshSilent()
      return { ok: true, gift }
    } catch (caught) {
      if (disposed) return { ok: false, kind: 'error', message: '' }
      if (caught instanceof ApiError && caught.status === 401) {
        // 返回 unauthorized，由页面统一调用 gate.handleUnauthorized()。
        return { ok: false, kind: 'unauthorized', message: caught.message }
      }
      await refreshSilent()
      return {
        ok: false,
        kind: 'error',
        message: caught instanceof ApiError ? caught.message : SEND_ERROR,
      }
    } finally {
      sending.value = false
    }
  }

  function clearInventory(): void {
    inventorySeq += 1
    inventoryPromise = null
    inventory.value = []
    inventoryStatus.value = 'idle'
    inventoryError.value = ''
  }

  function clear(): void {
    inventorySeq += 1
    historySeq += 1
    inventoryPromise = null
    historyPromise = null
    inventory.value = []
    inventoryStatus.value = 'idle'
    inventoryError.value = ''
    history.value = []
    historyStatus.value = 'idle'
    historyError.value = ''
    sending.value = false
  }

  return {
    inventory,
    inventoryStatus,
    inventoryError,
    history,
    historyStatus,
    historyError,
    sending,
    loadInventory,
    loadHistory,
    send,
    clearInventory,
    clear,
  }
}
