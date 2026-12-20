/**
 * 头像本地存储（`/avatars/`）。
 *
 * 目录约定（后端与静态同步脚本共用）：
 *   users/<steam_id>-<hash>.<ext>      收礼用户头像
 *   providers/<steam_id>-<hash>.<ext>  服务账号头像
 *   manifest.json                      路径 + 名称映射
 *
 * 文件名带内容哈希，可以直接长缓存；manifest 只负责把 SteamID 映射到文件。
 */
export const AVATAR_BASE = (import.meta.env.VITE_AVATAR_BASE ?? '/avatars').replace(/\/+$/, '')
export interface AvatarEntry {
  name: string | null
  path: string
}
export type AvatarEntries = Record<string, AvatarEntry>
export interface AvatarManifest {
  schema?: number
  version?: string
  generated_at?: string
  users?: Record<string, unknown>
  providers?: Record<string, unknown>
}
function safePath(value: unknown): string {
  if (typeof value !== 'string') return ''
  const path = value.trim().replace(/^\/+/, '').replace(/\\/g, '/')
  if (!path || path.split('/').includes('..')) return ''
  return path
}
function toEntry(value: unknown): AvatarEntry | null {
  if (typeof value === 'string') {
    const path = safePath(value)
    return path ? { name: null, path } : null
  }
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const path = safePath(record.path)
  const name = typeof record.name === 'string' && record.name.trim() ? record.name.trim() : null
  // 允许只有名称的条目：接口缺昵称时仍可回退到本地缓存的名字。
  if (!path && !name) return null
  return { name, path }
}
/** manifest 里同一 SteamID 只保留一份；异常条目直接丢弃。 */
export function normalizeAvatarEntries(value: unknown): AvatarEntries {
  if (!value || typeof value !== 'object') return {}
  const entries: AvatarEntries = {}
  for (const [steamId, raw] of Object.entries(value as Record<string, unknown>)) {
    const entry = toEntry(raw)
    if (entry) entries[steamId] = entry
  }
  return entries
}
export function avatarFileUrl(path: string | null | undefined): string {
  const relative = String(path ?? '').trim().replace(/^\/+/, '')
  return relative ? `${AVATAR_BASE}/${relative}` : ''
}
export function avatarUrlOf(entries: AvatarEntries, steamId: string | null | undefined): string {
  if (!steamId) return ''
  return avatarFileUrl(entries[steamId]?.path)
}
export function avatarNameOf(entries: AvatarEntries, steamId: string | null | undefined): string {
  if (!steamId) return ''
  return entries[steamId]?.name ?? ''
}
/** 名称与本地路径同时存在才算完整；缺任一字段时需要重新拉取清单补齐。 */
export function isAvatarEntryComplete(entries: AvatarEntries, steamId: string | null | undefined): boolean {
  if (!steamId) return false
  const entry = entries[steamId]
  return Boolean(entry?.name && entry.path)
}
