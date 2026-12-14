import { ref } from 'vue'

import { ApiError, apiErrorCode, readErrorDetail } from '@/api/http'
import { fetchServiceFriendRequest, requestServiceAccountFriend } from '@/api/steam'
import type { AwardNoticeType } from '@/composables/useCommunityAwards'
import type { GiftProvider } from '@/types/gifts'
import type { ServiceFriendRequest } from '@/types/steam'
import { formatGameDateTime } from '@/utils/games'

export type FriendRequestBlockReason = 'ignored' | 'blocked'
const STEAM_ID64_BASE = 76561197960265728n
const STEAM_ID64_RE = /^7656\d{13}$/
/** 将 17 位 SteamID64 换算为 Steam 好友代码（AccountID = SteamID64 - 76561197960265728）。 */
export function steamId64ToFriendCode(steamId: string | null | undefined): string | null {
  const raw = steamId?.trim() ?? ''
  if (!STEAM_ID64_RE.test(raw)) return null
  const accountId = BigInt(raw) - STEAM_ID64_BASE
  return accountId > 0n ? accountId.toString() : null
}
/** 兼容 HTTPS（Clipboard API）与 HTTP（execCommand）环境的文本复制。 */
async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // HTTP 或权限受限时降级到临时 textarea 复制。
    }
  }
  if (typeof document === 'undefined') return false
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.cssText = 'position:fixed;top:-9999px;opacity:0'
  document.body.appendChild(textarea)
  textarea.focus()
  textarea.select()
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    document.body.removeChild(textarea)
  }
}
function blockReasonFromDetail(detail: string | null | undefined): FriendRequestBlockReason | null {
  if (!detail) return null
  const lowered = detail.toLowerCase()
  if (lowered.includes('ignoring') || lowered.includes('eresult 41')) return 'ignored'
  if (lowered.includes('is blocked') || lowered.includes('blocking communication') || lowered.includes('eresult 40') || lowered.includes('eresult 11')) return 'blocked'
  return null
}
function blockReasonFromError(caught: unknown): FriendRequestBlockReason | null {
  if (!(caught instanceof ApiError)) return null
  const code = apiErrorCode(caught.payload)
  if (code === 'friend_ignored') return 'ignored'
  if (code === 'friend_blocked') return 'blocked'
  return blockReasonFromDetail(readErrorDetail(caught.payload))
}
export interface UseGameFriendsOptions {
  accessToken: () => string
  isActive: () => boolean
  isAuthenticated: () => boolean
  isSteamBound: () => boolean
  boundSteamId: () => string
  providerMap: () => ReadonlyMap<string, GiftProvider>
  selectedProviderId: () => string | null
  showNotice: (type: AwardNoticeType, text: string, durationMs?: number) => void
  onUnauthorized: () => void
  refreshProvider: (steamId: string) => Promise<void>
  loadEligibility: (refresh?: boolean) => Promise<void>
}
export interface PlayerFriendAction {
  kind: 'add' | 'sending' | 'sent' | 'days' | 'copy-code'
  label: string
  tone?: 'ok' | 'warn' | 'muted'
  tooltip?: string
}
export function useGameFriends(options: UseGameFriendsOptions) {
  const serviceFriendRequest = ref<ServiceFriendRequest | null>(null)
  const friendRequestSendingId = ref<string | null>(null)
  const friendRequestBlockedReasons = ref<Record<string, FriendRequestBlockReason>>({})
  const copiedFriendCodeId = ref<string | null>(null)
  const friendRequestNowMs = ref(Date.now())
  let sequence = 0
  let expiryTimer: ReturnType<typeof setTimeout> | null = null
  let copiedTimer: ReturnType<typeof setTimeout> | null = null
  let lastFocusRefreshAt = 0
  function clearExpiryTimer(): void {
    if (expiryTimer !== null) clearTimeout(expiryTimer)
    expiryTimer = null
  }
  function clearCopiedState(): void {
    if (copiedTimer !== null) clearTimeout(copiedTimer)
    copiedTimer = null
    copiedFriendCodeId.value = null
  }
  function scheduleExpiry(req: ServiceFriendRequest | null): void {
    clearExpiryTimer()
    if (req?.status !== 'pending' || !req.expires_at) return
    const expiresAtMs = Date.parse(req.expires_at)
    if (Number.isNaN(expiresAtMs)) return
    const delay = expiresAtMs - Date.now() + 1500
    if (delay <= 0) {
      friendRequestNowMs.value = Date.now()
      return
    }
    expiryTimer = setTimeout(() => {
      expiryTimer = null
      friendRequestNowMs.value = Date.now()
      if (options.isActive() && options.isAuthenticated() && options.isSteamBound()) void load()
    }, Math.min(delay, 10 * 60 * 1000))
  }
  function setBlockedReason(steamId: string, reason: FriendRequestBlockReason | null): void {
    if (!steamId) return
    const current = friendRequestBlockedReasons.value
    if (reason === null) {
      if (!(steamId in current)) return
      const { [steamId]: _removed, ...rest } = current
      friendRequestBlockedReasons.value = rest
    } else if (current[steamId] !== reason) friendRequestBlockedReasons.value = { ...current, [steamId]: reason }
  }
  function syncBlockedFromRow(row: ServiceFriendRequest | null): void {
    if (!row) return
    if (options.boundSteamId() && row.target_steam_id !== options.boundSteamId()) return
    if (row.status === 'failed') {
      const reason = row.error_code === 'friend_ignored' ? 'ignored' : row.error_code === 'friend_blocked' ? 'blocked' : blockReasonFromDetail(row.error)
      if (reason) setBlockedReason(row.service_steam_id, reason)
    } else if (row.status === 'pending' || row.status === 'accepted') setBlockedReason(row.service_steam_id, null)
  }
  function clear(): void {
    sequence += 1
    clearExpiryTimer()
    clearCopiedState()
    serviceFriendRequest.value = null
    friendRequestSendingId.value = null
    friendRequestBlockedReasons.value = {}
  }
  async function load(): Promise<void> {
    const token = options.accessToken()
    if (!options.isAuthenticated() || !options.isSteamBound() || !token) return void (clear())
    const mySeq = ++sequence
    try {
      const row = await fetchServiceFriendRequest(token)
      if (mySeq !== sequence) return
      friendRequestNowMs.value = Date.now()
      serviceFriendRequest.value = row
      syncBlockedFromRow(row)
      scheduleExpiry(row)
      if (row?.status === 'accepted') {
        const provider = options.providerMap().get(row.service_steam_id)
        if (provider?.reason === 'not_friend') void options.refreshProvider(row.service_steam_id)
      }
    } catch (caught) {
      if (mySeq === sequence && caught instanceof ApiError && caught.status === 401) options.onUnauthorized()
    }
  }
  function notifyBlocked(steamId: string, displayName: string, blockReason: FriendRequestBlockReason): void {
    const friendCode = steamId64ToFriendCode(steamId)
    const codePart = friendCode ? `（${friendCode}）` : ''
    options.showNotice(
      'error',
      blockReason === 'ignored'
        ? `你曾在 Steam 忽略过「${displayName}」的好友邀请，请点击「手动添加」复制好友代码${codePart}在 Steam 客户端主动添加。`
        : `与「${displayName}」存在屏蔽关系，请点击「已被屏蔽」复制好友代码${codePart}在 Steam 客户端解除屏蔽。`,
      6000,
    )
  }
  async function handleAdd(steamId: string): Promise<void> {
    const token = options.accessToken()
    if (!options.isAuthenticated() || !options.isSteamBound() || !token || friendRequestSendingId.value) return
    const displayName = options.providerMap().get(steamId)?.nickname || steamId
    const mySeq = ++sequence
    friendRequestSendingId.value = steamId
    try {
      const row = await requestServiceAccountFriend(token, steamId)
      if (mySeq !== sequence) return
      friendRequestNowMs.value = Date.now()
      serviceFriendRequest.value = row
      setBlockedReason(steamId, null)
      scheduleExpiry(row)
      if (row.status === 'accepted') {
        options.showNotice('success', `已与「${displayName}」成为好友，正在更新好友天数…`)
        await options.refreshProvider(steamId)
        if (options.selectedProviderId() === steamId) void options.loadEligibility(false)
        return
      }
      options.showNotice('info', `已通过「${displayName}」发送好友申请，请在 Steam 中通过。`)
    } catch (caught) {
      if (mySeq !== sequence) return
      if (caught instanceof ApiError && caught.status === 401) return void (options.onUnauthorized())
      const blockReason = blockReasonFromError(caught)
      if (blockReason) {
        setBlockedReason(steamId, blockReason)
        notifyBlocked(steamId, displayName, blockReason)
        return
      }
      options.showNotice('error', caught instanceof ApiError ? caught.message : '好友申请发送失败，请稍后重试。')
    } finally {
      if (friendRequestSendingId.value === steamId) friendRequestSendingId.value = null
    }
  }
  async function handleCopyFriendCode(steamId: string): Promise<void> {
    const displayName = options.providerMap().get(steamId)?.nickname || steamId
    const friendCode = steamId64ToFriendCode(steamId) ?? steamId
    const blocked = friendRequestBlockedReasons.value[steamId] === 'blocked'
    const copied = await copyTextToClipboard(friendCode)
    if (copied) {
      clearCopiedState()
      copiedFriendCodeId.value = steamId
      copiedTimer = setTimeout(() => {
        copiedTimer = null
        if (copiedFriendCodeId.value === steamId) copiedFriendCodeId.value = null
      }, 1800)
    }
    const message = copied
      ? blocked
        ? `已复制「${displayName}」的好友代码 ${friendCode}，请在 Steam 客户端「好友 → 添加好友」中搜索并解除屏蔽。`
        : `已复制「${displayName}」的好友代码 ${friendCode}，请在 Steam 客户端「好友 → 添加好友」中粘贴添加。`
      : blocked
        ? `「${displayName}」的好友代码为 ${friendCode}，请在 Steam 客户端「好友 → 添加好友」中搜索并解除屏蔽。`
        : `「${displayName}」的好友代码为 ${friendCode}，请在 Steam 客户端「好友 → 添加好友」中手动输入添加。`
    options.showNotice(copied ? 'success' : 'info', message, 6000)
  }
  async function handleRefreshEligibility(): Promise<void> {
    if (!options.isAuthenticated() || !options.isSteamBound()) return
    const pendingServiceId = serviceFriendRequest.value?.status === 'pending' ? serviceFriendRequest.value.service_steam_id : null
    await options.loadEligibility(true)
    if (pendingServiceId && pendingServiceId !== options.selectedProviderId()) await options.refreshProvider(pendingServiceId)
    await load()
  }
  function handleVisibilityRefresh(): void {
    if (document.visibilityState === 'hidden' || !options.isActive()) return
    if (!options.isAuthenticated() || !options.isSteamBound() || serviceFriendRequest.value?.status !== 'pending') return
    const now = Date.now()
    if (now - lastFocusRefreshAt < 10_000) return
    lastFocusRefreshAt = now
    void handleRefreshEligibility()
  }
  function actionFor(item: { steam_id: string; nickname: string | null }, provider: GiftProvider): PlayerFriendAction {
    if (provider.reason === 'target_is_provider') return { kind: 'days', label: '不可自赠', tone: 'warn', tooltip: '收礼账号不能同时作为服务账号' }
    const displayName = item.nickname || item.steam_id
    if (provider.reason === 'not_friend') {
      const req = serviceFriendRequest.value
      const isPending = req?.status === 'pending' && req.service_steam_id === item.steam_id &&
        (!req.expires_at || Date.parse(req.expires_at) > friendRequestNowMs.value)
      const blockedReason = friendRequestBlockedReasons.value[item.steam_id] ?? null
      if (friendRequestSendingId.value === item.steam_id) return { kind: 'sending', label: '发送中…', tone: 'muted', tooltip: '正在发送好友申请…' }
      if (isPending) {
        const expiresText = formatGameDateTime(req.expires_at)
        return {
          kind: 'sent', label: '已发送', tone: 'muted',
          tooltip: expiresText ? `好友申请已发送，请在 Steam 中通过（${expiresText} 前有效）` : '好友申请已发送，请在 Steam 中通过',
        }
      }
      if (blockedReason) {
        const friendCode = steamId64ToFriendCode(item.steam_id)
        const isCopied = copiedFriendCodeId.value === item.steam_id
        const codeHint = friendCode ? `好友代码 ${friendCode}` : '好友代码'
        return {
          kind: 'copy-code', label: isCopied ? '已复制' : blockedReason === 'ignored' ? '手动添加' : '已被屏蔽',
          tone: isCopied ? 'ok' : 'warn',
          tooltip: blockedReason === 'ignored'
            ? `你曾在 Steam 忽略过「${displayName}」的好友邀请，点击复制${codeHint}并在 Steam 客户端手动添加`
            : `与「${displayName}」存在屏蔽关系，点击复制${codeHint}并在 Steam 客户端搜索解除屏蔽`,
        }
      }
      return { kind: 'add', label: '添加好友', tone: 'muted', tooltip: `由「${displayName}」向你发送 Steam 好友申请` }
    }
    if (provider.friendship_days !== null) {
      const days = provider.friendship_days
      const required = provider.required_friend_days
      if (provider.reason === 'friendship_too_recent' && required > 0) {
        return { kind: 'days', label: `好友 ${days}/${required} 天`, tone: 'warn', tooltip: `已成为好友 ${days} 天，需满 ${required} 天才可赠送` }
      }
      return { kind: 'days', label: `好友 ${days} 天`, tone: 'ok',
        tooltip: required > 0 ? `已成为好友 ${days} 天（已满 ${required} 天，可赠送）` : `已成为好友 ${days} 天` }
    }
    return provider.reason === 'friend_since_unknown'
      ? { kind: 'days', label: '时长未知', tone: provider.eligible ? 'ok' : 'warn', tooltip: '已是好友，暂无法确认成为好友时间' }
      : { kind: 'days', label: '已是好友', tone: 'ok', tooltip: '已是好友，满足赠送条件' }
  }
  function dispose(): void {
    clearExpiryTimer()
    clearCopiedState()
  }
  return {
    serviceFriendRequest, friendRequestSendingId, friendRequestBlockedReasons, copiedFriendCodeId, friendRequestNowMs,
    syncBlockedFromRow, clear, load, handleVisibilityRefresh, handleAdd, handleCopyFriendCode, handleRefreshEligibility,
    actionFor, dispose,
  }
}