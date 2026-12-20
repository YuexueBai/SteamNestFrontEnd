const STEAM_ID64_BASE = 76561197960265728n
const STEAM_ID64_RE = /^7656\d{13}$/
/** 将 17 位 SteamID64 换算为 Steam 好友代码（AccountID = SteamID64 - 76561197960265728）。 */
export function steamId64ToFriendCode(steamId: string | null | undefined): string | null {
  const raw = steamId?.trim() ?? ''
  if (!STEAM_ID64_RE.test(raw)) return null
  const accountId = BigInt(raw) - STEAM_ID64_BASE
  return accountId > 0n ? accountId.toString() : null
}
