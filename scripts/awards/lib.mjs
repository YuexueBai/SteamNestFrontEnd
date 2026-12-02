import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'

export const ICON_SOURCE_BASE =
  'https://store.steampowered.com/public/images/loyalty/reactions'
export const ID_PATTERN = /^[A-Za-z0-9_-]+$/
export const MIN_BYTES = 1024
export const MAX_BYTES = 2 * 1024 * 1024
export const MIN_DIMENSION = 16
export const MAX_DIMENSION = 512

export function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex')
}

export function shortHash(value, length = 8) {
  return value.slice(0, length)
}

export function nowIso() {
  return new Date().toISOString()
}

/** release 目录名：时间戳 + 内容版本，避免同一秒内覆盖。 */
export function releaseStamp(iconVersion = '') {
  const stamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z').replace(/:/g, '-')
  const suffix = iconVersion ? `-${iconVersion.slice(0, 6)}` : ''
  return `${stamp}${suffix}`
}

export function todayStamp() {
  return new Date().toISOString().slice(0, 10)
}

export function assertId(value, label) {
  const text = String(value ?? '')
  if (!ID_PATTERN.test(text)) {
    throw new Error(`${label} 含非法字符：${JSON.stringify(text)}（只允许 A-Za-z0-9_-）`)
  }
  return text
}

export function stableStringify(value) {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`
  }
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort()
    return `{${keys
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(',')}}`
  }
  return JSON.stringify(value)
}

export async function readJson(file, fallback = null) {
  try {
    const text = await fs.readFile(file, 'utf8')
    return JSON.parse(text)
  } catch {
    return fallback
  }
}

export async function readJsonRequired(file) {
  const text = await fs.readFile(file, 'utf8')
  return JSON.parse(text)
}

export async function writeJsonAtomic(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  await fs.writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  await fs.rename(tmp, file)
}

export async function sha256File(file) {
  const buffer = await fs.readFile(file)
  return sha256(buffer)
}

export async function pathExists(file) {
  try {
    await fs.access(file)
    return true
  } catch {
    return false
  }
}

export async function copyOrLink(source, destination) {
  await fs.mkdir(path.dirname(destination), { recursive: true })
  try {
    await fs.link(source, destination)
  } catch {
    await fs.copyFile(source, destination)
  }
}

function pngInfo(buffer) {
  if (buffer.length < 24) return null
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  for (let index = 0; index < signature.length; index += 1) {
    if (buffer[index] !== signature[index]) return null
  }
  if (buffer.toString('ascii', 12, 16) !== 'IHDR') return null
  return {
    kind: 'png',
    contentType: 'image/png',
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  }
}

function jpegInfo(buffer) {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null
  let offset = 2
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1
      continue
    }
    let marker = buffer[offset + 1]
    offset += 2
    while (marker === 0xff && offset < buffer.length) {
      marker = buffer[offset]
      offset += 1
    }
    if (marker === 0xd8 || marker === 0xd9) continue
    if (marker >= 0xd0 && marker <= 0xd7) continue
    if (offset + 1 >= buffer.length) break
    const length = buffer.readUInt16BE(offset)
    if (length < 2 || offset + length > buffer.length) break
    const isStartOfFrame =
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    if (isStartOfFrame) {
      return {
        kind: 'jpeg',
        contentType: 'image/jpeg',
        height: buffer.readUInt16BE(offset + 3),
        width: buffer.readUInt16BE(offset + 5),
      }
    }
    offset += length
  }
  return null
}

function webpInfo(buffer) {
  if (
    buffer.length < 30 ||
    buffer.toString('ascii', 0, 4) !== 'RIFF' ||
    buffer.toString('ascii', 8, 12) !== 'WEBP'
  ) {
    return null
  }
  const chunk = buffer.toString('ascii', 12, 16)
  try {
    if (chunk === 'VP8X') {
      return {
        kind: 'webp',
        contentType: 'image/webp',
        width: 1 + buffer.readUIntLE(24, 3),
        height: 1 + buffer.readUIntLE(27, 3),
      }
    }
    if (chunk === 'VP8L') {
      if (buffer[20] !== 0x2f) return null
      const bits = buffer.readUInt32LE(21)
      return {
        kind: 'webp',
        contentType: 'image/webp',
        width: 1 + (bits & 0x3fff),
        height: 1 + ((bits >> 14) & 0x3fff),
      }
    }
    if (chunk === 'VP8 ') {
      if (
        buffer[23] !== 0x9d ||
        buffer[24] !== 0x01 ||
        buffer[25] !== 0x2a
      ) {
        return null
      }
      return {
        kind: 'webp',
        contentType: 'image/webp',
        width: buffer.readUInt16LE(26) & 0x3fff,
        height: buffer.readUInt16LE(28) & 0x3fff,
      }
    }
  } catch {
    return null
  }
  return null
}

/**
 * 只做静态校验：大小、魔数、尺寸。返回 kind 由文件内容决定，
 * 不信任远端文件名或扩展名。
 */
export function inspectImage(buffer) {
  if (!buffer || buffer.length < MIN_BYTES) {
    return { ok: false, error: '文件小于 1 KB' }
  }
  if (buffer.length > MAX_BYTES) {
    return { ok: false, error: '文件大于 2 MB' }
  }
  const info = pngInfo(buffer) ?? jpegInfo(buffer) ?? webpInfo(buffer)
  if (!info) {
    return { ok: false, error: '不是受支持的 PNG / JPEG / WebP 图片' }
  }
  if (
    !Number.isInteger(info.width) ||
    !Number.isInteger(info.height) ||
    info.width < MIN_DIMENSION ||
    info.height < MIN_DIMENSION ||
    info.width > MAX_DIMENSION ||
    info.height > MAX_DIMENSION
  ) {
    return {
      ok: false,
      error: `尺寸 ${info.width}x${info.height} 超出 ${MIN_DIMENSION}-${MAX_DIMENSION}px`,
    }
  }
  return { ok: true, ...info }
}

export function suspiciousContentType(value) {
  const type = String(value ?? '').toLowerCase()
  if (!type) return false
  return (
    type.startsWith('text/') ||
    type.includes('html') ||
    type.includes('svg') ||
    type.includes('json') ||
    type.includes('zip')
  )
}

export function computeIconVersion(items) {
  const rows = Object.keys(items)
    .sort()
    .map((reactionid) => [
      reactionid,
      items[reactionid]?.still?.sha256 ?? '',
      items[reactionid]?.animated?.sha256 ?? '',
    ])
  return sha256(JSON.stringify(rows)).slice(0, 12)
}

export function computeAvatarVersion(providers) {
  const rows = Object.keys(providers || {})
    .sort()
    .map((steamId) => [
      steamId,
      providers[steamId]?.sha256 ?? '',
      providers[steamId]?.name ?? '',
    ])
  return sha256(JSON.stringify(rows)).slice(0, 12)
}

/** `/avatars/manifest.json`：保留后端写入的用户头像，只更新服务账号部分。 */
export function avatarManifestPayload(previous, providers) {
  return {
    schema: 1,
    version: computeAvatarVersion(providers),
    generated_at: nowIso(),
    users: previous?.users ?? {},
    providers,
  }
}

export function providerMap(providers) {
  const map = {}
  for (const steamId of Object.keys(providers || {}).sort()) {
    const entry = providers[steamId]
    if (entry?.path) map[steamId] = entry.path
  }
  return map
}

export function currentJsonPayload(manifest) {
  return {
    icon_version: manifest.icon_version,
    generated_at: manifest.generated_at,
    count: manifest.count,
  }
}

export async function writeCurrentJson(out, manifest) {
  await writeJsonAtomic(path.join(out, 'current.json'), currentJsonPayload(manifest))
}

export async function listReleases(out) {
  const dir = path.join(out, 'releases')
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true })
    return entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
  } catch {
    return []
  }
}

export function currentPath(out) {
  return path.join(out, 'current')
}

/**
 * link：POSIX 符号链接，原子切换。
 * copy：Windows/本地无符号链接权限时，用目录复制 + 重命名切换，存在极短空窗。
 */
export async function publishCurrent(out, releaseName, mode) {
  const current = currentPath(out)
  const releaseAbs = path.join(out, 'releases', releaseName)
  if (!(await pathExists(releaseAbs))) {
    throw new Error(`release 不存在：${releaseAbs}`)
  }
  const stamp = `${Date.now()}-${process.pid}`

  if (mode === 'link') {
    const tmp = path.join(out, `.current-link-${stamp}`)
    await fs.rm(tmp, { force: true, recursive: true })
    try {
      await fs.symlink(path.join('releases', releaseName), tmp, 'dir')
    } catch (error) {
      throw new Error(
        `创建符号链接失败（${error.code || error.message}）。` +
          '无符号链接权限时请使用 --publish copy。',
      )
    }
    try {
      await fs.rename(tmp, current)
    } catch (error) {
      if (['EEXIST', 'ENOTEMPTY', 'EPERM', 'EACCES'].includes(error.code)) {
        await fs.rm(current, { recursive: true, force: true })
        await fs.rename(tmp, current)
      } else {
        await fs.rm(tmp, { recursive: true, force: true })
        throw error
      }
    }
    return
  }

  if (mode !== 'copy') {
    throw new Error(`未知的发布模式：${mode}（只支持 link | copy）`)
  }

  const tmp = path.join(out, `.current-copy-${stamp}`)
  const backup = path.join(out, `.current-old-${stamp}`)
  await fs.rm(tmp, { recursive: true, force: true })
  await fs.cp(releaseAbs, tmp, { recursive: true })

  let moved = false
  try {
    await fs.rename(current, backup)
    moved = true
  } catch (error) {
    if (error.code !== 'ENOENT') {
      await fs.rm(tmp, { recursive: true, force: true })
      throw error
    }
  }

  try {
    await fs.rename(tmp, current)
  } catch (error) {
    if (moved) {
      await fs.rename(backup, current).catch(() => {})
    }
    await fs.rm(tmp, { recursive: true, force: true })
    throw error
  }
  if (moved) {
    await fs.rm(backup, { recursive: true, force: true }).catch(() => {})
  }
}

export async function pruneReleases(out, keep) {
  const releases = await listReleases(out)
  const limit = Math.max(1, keep)
  if (releases.length <= limit) return []
  const removed = releases.slice(0, releases.length - limit)
  for (const name of removed) {
    await fs.rm(path.join(out, 'releases', name), { recursive: true, force: true })
  }
  return removed
}

export async function moveToTrash(out, releaseName, relativePath) {
  const source = path.join(out, 'releases', releaseName, relativePath)
  if (!(await pathExists(source))) return false
  const destination = path.join(out, 'trash', todayStamp(), releaseName, relativePath)
  await fs.mkdir(path.dirname(destination), { recursive: true })
  try {
    await fs.rename(source, destination)
  } catch {
    await fs.copyFile(source, destination)
    await fs.rm(source, { force: true })
  }
  return true
}

export function normalizeCatalog(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('目录数据不是 JSON 对象')
  }
  if (!Array.isArray(data.award_catalog)) {
    throw new Error('目录缺少 award_catalog 数组')
  }

  const reactionids = []
  const seenAwards = new Set()
  for (const item of data.award_catalog) {
    const reactionid = assertId(item?.reactionid, 'reactionid')
    if (!seenAwards.has(reactionid)) {
      seenAwards.add(reactionid)
      reactionids.push(reactionid)
    }
  }

  const providers = []
  const seenProviders = new Set()
  for (const item of Array.isArray(data.providers) ? data.providers : []) {
    const steamId = assertId(item?.steam_id, 'steam_id')
    if (seenProviders.has(steamId)) continue
    seenProviders.add(steamId)
    providers.push({
      steam_id: steamId,
      nickname: typeof item.nickname === 'string' && item.nickname.trim()
        ? item.nickname.trim()
        : null,
      avatar_url: typeof item.avatar_url === 'string' ? item.avatar_url : null,
    })
  }

  return { reactionids, providers }
}

export async function acquireLock(out) {
  await fs.mkdir(out, { recursive: true })
  const lockFile = path.join(out, '.sync.lock')
  let handle
  try {
    handle = await fs.open(lockFile, 'wx')
    await handle.writeFile(String(process.pid))
  } catch (error) {
    if (error.code === 'EEXIST') {
      throw new Error(`检测到 ${lockFile}，可能有另一个同步进程在运行。`)
    }
    throw error
  } finally {
    await handle?.close().catch(() => {})
  }
  return async () => {
    await fs.rm(lockFile, { force: true }).catch(() => {})
  }
}

export async function mapLimit(items, limit, worker) {
  const results = new Array(items.length)
  let nextIndex = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = nextIndex
      nextIndex += 1
      if (index >= items.length) return
      results[index] = await worker(items[index], index)
    }
  })
  await Promise.all(runners)
  return results
}

export function formatFailure(failure) {
  return `${failure.asset}: ${failure.error}`
}
