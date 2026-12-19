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
  // 每个服务账号各自维护好友请求，避免多个服务账号依次加好友时“已发送”互相覆盖。
  const friendRequestsByService = ref<Record<string, ServiceFriendRequest>>({})
  const friendRequestSendingId = ref<string | null>(null)
  const friendRequestBlockedReasons = ref<Record<string, FriendRequestBlockReason>>({})
  const copiedFriendCodeId = ref<string | null>(null)
  const friendRequestNowMs = ref(Date.now())
  let sequence = 0
  let expiryTimer: ReturnType<typeof setTimeout> | null = null
  let copiedTimer: ReturnType<typeof setTimeout> | null = null
  let lastFocusRefreshAt = 0
  function currentContextKey(): string {
    return `${options.accessToken()}:${options.boundSteamId()}`
  }
  function clearExpiryTimer(): void {
    if (expiryTimer !== null) clearTimeout(expiryTimer)
    expiryTimer = null
  }
  function clearCopiedState(): void {
    if (copiedTimer !== null) clearTimeout(copiedTimer)
    copiedTimer = null
    copiedFriendCodeId.value = null
  }
  function pendingRequests(): ServiceFriendRequest[] {
    return Object.values(friendRequestsByService.value).filter((req) => req.status === 'pending')
  }
  function scheduleExpiry(): void {
    clearExpiryTimer()
    const now = Date.now()
    let earliest = Number.POSITIVE_INFINITY
    for (const req of pendingRequests()) {
      if (!req.expires_at) continue
      const expiresAtMs = Date.parse(req.expires_at)
      if (Number.isNaN(expiresAtMs)) continue
      if (expiresAtMs <= now) {
        friendRequestNowMs.value = now
        continue
      }
      if (expiresAtMs < earliest) earliest = expiresAtMs
    }
    if (!Number.isFinite(earliest)) return
    const delay = earliest - now + 1500
    expiryTimer = setTimeout(() => {
      expiryTimer = null
      friendRequestNowMs.value = Date.now()
      scheduleExpiry()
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
  function mergeRequestRow(row: ServiceFriendRequest | null): void {
    if (!row) return
    if (options.boundSteamId() && row.target_steam_id !== options.boundSteamId()) return
    friendRequestsByService.value = { ...friendRequestsByService.value, [row.service_steam_id]: row }
    syncBlockedFromRow(row)
    scheduleExpiry()
  }
  /** /steam/gift-providers 已带每个服务账号的好友请求状态，整批同步并丢弃不属于当前绑定账号的旧记录。 */
  function syncRequestsFromProviders(list: readonly GiftProvider[]): void {
    const bound = options.boundSteamId()
    const next: Record<string, ServiceFriendRequest> = {}
    for (const [serviceId, row] of Object.entries(friendRequestsByService.value)) {
      if (!bound || row.target_steam_id === bound) next[serviceId] = row
    }
    for (const item of list) {
      const row = item.friend_request
      if (!row) continue
      if (bound && row.target_steam_id !== bound) continue
      next[row.service_steam_id || item.steam_id] = row
    }
    friendRequestsByService.value = next
    friendRequestNowMs.value = Date.now()
    for (const row of Object.values(next)) syncBlockedFromRow(row)
    scheduleExpiry()
  }
  function clear(): void {
    sequence += 1
    clearExpiryTimer()
    clearCopiedState()
    friendRequestsByService.value = {}
    friendRequestSendingId.value = null
    friendRequestBlockedReasons.value = {}
    friendRequestNowMs.value = Date.now()
  }
  async function load(): Promise<void> {
    const token = options.accessToken()
    if (!options.isAuthenticated() || !options.isSteamBound() || !token) return void (clear())
    const mySeq = ++sequence
    const key = currentContextKey()
    try {
      const row = await fetchServiceFriendRequest(token)
      if (mySeq !== sequence || key !== currentContextKey()) return
      friendRequestNowMs.value = Date.now()
      mergeRequestRow(row)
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
    const key = currentContextKey()
    friendRequestSendingId.value = steamId
    try {
      const row = await requestServiceAccountFriend(token, steamId)
      if (mySeq !== sequence || key !== currentContextKey()) return
      friendRequestNowMs.value = Date.now()
      mergeRequestRow(row)
      setBlockedReason(steamId, null)
      if (row.status === 'accepted') {
        options.showNotice('success', `已与「${displayName}」成为好友，正在更新好友天数…`)
        await options.refreshProvider(steamId)
        if (options.selectedProviderId() === steamId) void options.loadEligibility(false)
        return
      }
      options.showNotice('info', `已通过「${displayName}」发送好友申请，请在 Steam 中通过。`)
    } catch (caught) {
      if (mySeq !== sequence || key !== currentContextKey()) return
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
    const pendingServiceIds = pendingRequests().map((req) => req.service_steam_id)
    await options.loadEligibility(true)
    for (const serviceId of pendingServiceIds) {
      if (serviceId !== options.selectedProviderId()) await options.refreshProvider(serviceId)
    }
    await load()
  }
  function handleVisibilityRefresh(): void {
    if (document.visibilityState === 'hidden' || !options.isActive()) return
    if (!options.isAuthenticated() || !options.isSteamBound() || pendingRequests().length === 0) return
    const now = Date.now()
    if (now - lastFocusRefreshAt < 10_000) return
    lastFocusRefreshAt = now
    void handleRefreshEligibility()
  }
  /** 按 GiftEligibilityReason 穷尽投影；未核验与不可用必须 fail-closed 返回 null，绝不兜底成“已是好友”。 */
  function actionFor(item: { steam_id: string; nickname: string | null }, provider: GiftProvider): PlayerFriendAction | null {
    const displayName = item.nickname || item.steam_id
    switch (provider.reason) {
      case 'eligible': {
        if (provider.friendship_days !== null) {
          const days = provider.friendship_days
          const required = provider.required_friend_days
          return {
            kind: 'days', label: `好友 ${days} 天`, tone: 'ok',
            tooltip: required > 0 ? `已成为好友 ${days} 天（已满 ${required} 天，可赠送）` : `已成为好友 ${days} 天`,
          }
        }
        return { kind: 'days', label: '已是好友', tone: 'ok', tooltip: '已是好友，满足赠送条件' }
      }
      case 'check_disabled':
        return { kind: 'days', label: '已是好友', tone: 'ok', tooltip: '已是好友，已关闭好友时长检查' }
      case 'friendship_too_recent': {
        const days = provider.friendship_days
        const required = provider.required_friend_days
        if (days !== null) {
          return required > 0
            ? { kind: 'days', label: `好友 ${days}/${required} 天`, tone: 'warn', tooltip: `已成为好友 ${days} 天，需满 ${required} 天才可赠送` }
            : { kind: 'days', label: `好友 ${days} 天`, tone: 'warn', tooltip: `已成为好友 ${days} 天` }
        }
        return { kind: 'days', label: '时长不足', tone: 'warn', tooltip: '好友时长不足，暂时无法赠送' }
      }
      case 'friend_since_unknown':
        return { kind: 'days', label: '时长未知', tone: provider.eligible ? 'ok' : 'warn', tooltip: '已是好友，暂无法确认成为好友时间' }
      case 'not_friend': {
        const req = friendRequestsByService.value[item.steam_id] ?? null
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
      case 'target_is_provider':
        return { kind: 'days', label: '不可自赠', tone: 'warn', tooltip: '收礼账号不能同时作为服务账号' }
      case 'unchecked':
        return null
      case 'unavailable':
        return null
      default: {
        const exhaustive: never = provider.reason
        void exhaustive
        return null
      }
    }
  }
  function dispose(): void {
    clearExpiryTimer()
    clearCopiedState()
  }
  return {
    friendRequestsByService, friendRequestSendingId, friendRequestBlockedReasons, copiedFriendCodeId, friendRequestNowMs,
    syncBlockedFromRow, syncRequestsFromProviders, clear, load, handleVisibilityRefresh, handleAdd, handleCopyFriendCode,
    handleRefreshEligibility, actionFor, dispose,
  }
}
