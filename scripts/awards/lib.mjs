import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'

export const ICON_SOURCE_BASE = 'https://store.steampowered.com/public/images/loyalty/reactions'
export const ID_PATTERN = /^[A-Za-z0-9_-]+$/
export const MIN_BYTES = 1024, MAX_BYTES = 2 * 1024 * 1024, MIN_DIMENSION = 16, MAX_DIMENSION = 512

export const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex')
export const shortHash = (value, length = 8) => value.slice(0, length)
export const nowIso = () => new Date().toISOString()
/** release 目录名：时间戳 + 内容版本，避免同一秒内覆盖。 */
export function releaseStamp(iconVersion = '') {
  const stamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z').replace(/:/g, '-')
  return `${stamp}${iconVersion ? `-${iconVersion.slice(0, 6)}` : ''}`
}
export const todayStamp = () => new Date().toISOString().slice(0, 10)
export function assertId(value, label) {
  const text = String(value ?? '')
  if (!ID_PATTERN.test(text)) throw new Error(`${label} 含非法字符：${JSON.stringify(text)}（只允许 A-Za-z0-9_-）`)
  return text
}
export function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort()
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}
export async function readJson(file, fallback = null) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')) } catch { return fallback }
}
export const readJsonRequired = async (file) => JSON.parse(await fs.readFile(file, 'utf8'))
export async function writeJsonAtomic(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  await fs.writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  await fs.rename(tmp, file)
}
export const sha256File = async (file) => sha256(await fs.readFile(file))
export async function pathExists(file) {
  try { await fs.access(file); return true } catch { return false }
}
export async function copyOrLink(source, destination) {
  await fs.mkdir(path.dirname(destination), { recursive: true })
  try { await fs.link(source, destination) } catch { await fs.copyFile(source, destination) }
}

function pngInfo(buffer) {
  if (buffer.length < 24) return null
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (sig.some((byte, index) => buffer[index] !== byte) || buffer.toString('ascii', 12, 16) !== 'IHDR') return null
  return { kind: 'png', contentType: 'image/png', width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
}
function jpegInfo(buffer) {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null
  let offset = 2
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) { offset += 1; continue }
    let marker = buffer[offset + 1]
    offset += 2
    while (marker === 0xff && offset < buffer.length) marker = buffer[offset++]
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) continue
    if (offset + 1 >= buffer.length) break
    const length = buffer.readUInt16BE(offset)
    if (length < 2 || offset + length > buffer.length) break
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { kind: 'jpeg', contentType: 'image/jpeg', height: buffer.readUInt16BE(offset + 3), width: buffer.readUInt16BE(offset + 5) }
    }
    offset += length
  }
  return null
}
function webpInfo(buffer) {
  if (buffer.length < 30 || buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WEBP') return null
  const chunk = buffer.toString('ascii', 12, 16)
  const base = { kind: 'webp', contentType: 'image/webp' }
  try {
    if (chunk === 'VP8X') return { ...base, width: 1 + buffer.readUIntLE(24, 3), height: 1 + buffer.readUIntLE(27, 3) }
    if (chunk === 'VP8L') {
      if (buffer[20] !== 0x2f) return null
      const bits = buffer.readUInt32LE(21)
      return { ...base, width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) }
    }
    if (chunk === 'VP8 ') {
      if (buffer[23] !== 0x9d || buffer[24] !== 0x01 || buffer[25] !== 0x2a) return null
      return { ...base, width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff }
    }
  } catch { return null }
  return null
}
/** 只做静态校验：大小、魔数、尺寸；kind 由内容决定，不信任远端文件名。 */
export function inspectImage(buffer) {
  if (!buffer || buffer.length < MIN_BYTES) return { ok: false, error: '文件小于 1 KB' }
  if (buffer.length > MAX_BYTES) return { ok: false, error: '文件大于 2 MB' }
  const info = pngInfo(buffer) ?? jpegInfo(buffer) ?? webpInfo(buffer)
  if (!info) return { ok: false, error: '不是受支持的 PNG / JPEG / WebP 图片' }
  const bad = !Number.isInteger(info.width) || !Number.isInteger(info.height) ||
    info.width < MIN_DIMENSION || info.height < MIN_DIMENSION || info.width > MAX_DIMENSION || info.height > MAX_DIMENSION
  return bad ? { ok: false, error: `尺寸 ${info.width}x${info.height} 超出 ${MIN_DIMENSION}-${MAX_DIMENSION}px` } : { ok: true, ...info }
}
export function suspiciousContentType(value) {
  const type = String(value ?? '').toLowerCase()
  return Boolean(type) && (type.startsWith('text/') || ['html', 'svg', 'json', 'zip'].some((kind) => type.includes(kind)))
}
export function computeIconVersion(items) {
  const rows = Object.keys(items).sort().map((id) => [id, items[id]?.still?.sha256 ?? '', items[id]?.animated?.sha256 ?? ''])
  return sha256(JSON.stringify(rows)).slice(0, 12)
}
export function computeAvatarVersion(providers) {
  const rows = Object.keys(providers || {}).sort().map((id) => [id, providers[id]?.sha256 ?? '', providers[id]?.name ?? ''])
  return sha256(JSON.stringify(rows)).slice(0, 12)
}
/** `/avatars/manifest.json`：保留后端写入的用户头像，只更新服务账号部分。 */
export const avatarManifestPayload = (previous, providers) => ({
  schema: 1, version: computeAvatarVersion(providers), generated_at: nowIso(), users: previous?.users ?? {}, providers,
})
export const currentJsonPayload = (manifest) => ({
  icon_version: manifest.icon_version, generated_at: manifest.generated_at, count: manifest.count,
})
export const writeCurrentJson = (out, manifest) => writeJsonAtomic(path.join(out, 'current.json'), currentJsonPayload(manifest))
export async function listReleases(out) {
  try {
    const entries = await fs.readdir(path.join(out, 'releases'), { withFileTypes: true })
    return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort()
  } catch { return [] }
}
export const currentPath = (out) => path.join(out, 'current')
/** link：POSIX 符号链接原子切换；copy：无符号链接权限时目录复制 + 重命名。 */
export async function publishCurrent(out, releaseName, mode) {
  const current = currentPath(out)
  const releaseAbs = path.join(out, 'releases', releaseName)
  if (!(await pathExists(releaseAbs))) throw new Error(`release 不存在：${releaseAbs}`)
  const stamp = `${Date.now()}-${process.pid}`
  if (mode === 'link') {
    const tmp = path.join(out, `.current-link-${stamp}`)
    await fs.rm(tmp, { force: true, recursive: true })
    try {
      await fs.symlink(path.join('releases', releaseName), tmp, 'dir')
    } catch (error) {
      throw new Error(`创建符号链接失败（${error.code || error.message}）。无符号链接权限时请使用 --publish copy。`)
    }
    try { await fs.rename(tmp, current) } catch (error) {
      if (!['EEXIST', 'ENOTEMPTY', 'EPERM', 'EACCES'].includes(error.code)) {
        await fs.rm(tmp, { recursive: true, force: true }); throw error
      }
      await fs.rm(current, { recursive: true, force: true })
      await fs.rename(tmp, current)
    }
    return
  }
  if (mode !== 'copy') throw new Error(`未知的发布模式：${mode}（只支持 link | copy）`)
  const tmp = path.join(out, `.current-copy-${stamp}`)
  const backup = path.join(out, `.current-old-${stamp}`)
  await fs.rm(tmp, { recursive: true, force: true })
  await fs.cp(releaseAbs, tmp, { recursive: true })
  let moved = false
  try { await fs.rename(current, backup); moved = true } catch (error) {
    if (error.code !== 'ENOENT') { await fs.rm(tmp, { recursive: true, force: true }); throw error }
  }
  try { await fs.rename(tmp, current) } catch (error) {
    if (moved) await fs.rename(backup, current).catch(() => {})
    await fs.rm(tmp, { recursive: true, force: true }); throw error
  }
  if (moved) await fs.rm(backup, { recursive: true, force: true }).catch(() => {})
}
export async function pruneReleases(out, keep) {
  const releases = await listReleases(out)
  const limit = Math.max(1, keep)
  if (releases.length <= limit) return []
  const removed = releases.slice(0, releases.length - limit)
  for (const name of removed) await fs.rm(path.join(out, 'releases', name), { recursive: true, force: true })
  return removed
}
export async function moveToTrash(out, releaseName, relativePath) {
  const source = path.join(out, 'releases', releaseName, relativePath)
  if (!(await pathExists(source))) return false
  const destination = path.join(out, 'trash', todayStamp(), releaseName, relativePath)
  await fs.mkdir(path.dirname(destination), { recursive: true })
  try { await fs.rename(source, destination) } catch {
    await fs.copyFile(source, destination); await fs.rm(source, { force: true })
  }
  return true
}
export function normalizeCatalog(data) {
  if (!data || typeof data !== 'object') throw new Error('目录数据不是 JSON 对象')
  if (!Array.isArray(data.award_catalog)) throw new Error('目录缺少 award_catalog 数组')
  const reactionids = [], seenAwards = new Set()
  for (const item of data.award_catalog) {
    const reactionid = assertId(item?.reactionid, 'reactionid')
    if (!seenAwards.has(reactionid)) { seenAwards.add(reactionid); reactionids.push(reactionid) }
  }
  const providers = [], seenProviders = new Set()
  for (const item of Array.isArray(data.providers) ? data.providers : []) {
    const steamId = assertId(item?.steam_id, 'steam_id')
    if (seenProviders.has(steamId)) continue
    seenProviders.add(steamId)
    providers.push({
      steam_id: steamId,
      nickname: typeof item.nickname === 'string' && item.nickname.trim() ? item.nickname.trim() : null,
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
    if (error.code === 'EEXIST') throw new Error(`检测到 ${lockFile}，可能有另一个同步进程在运行。`)
    throw error
  } finally {
    await handle?.close().catch(() => {})
  }
  return async () => { await fs.rm(lockFile, { force: true }).catch(() => {}) }
}
export async function mapLimit(items, limit, worker) {
  const results = new Array(items.length)
  let nextIndex = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++
      results[index] = await worker(items[index], index)
    }
  }))
  return results
}

export function parseCli(argv, { value = [], bool = [], defaults = {}, ignorePositional = false }, usage) {
  const options = { ...defaults }
  const valueFlags = new Set(value), boolFlags = new Set(bool)
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (!token.startsWith('--')) {
      if (ignorePositional) continue
      throw new Error(`未知参数：${token}\n\n${usage()}`)
    }
    const equals = token.indexOf('=')
    const rawKey = equals >= 0 ? token.slice(2, equals) : token.slice(2)
    const key = rawKey.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())
    if (boolFlags.has(rawKey)) {
      options[key] = equals >= 0 ? token.slice(equals + 1) !== 'false' : true
      continue
    }
    if (!valueFlags.has(rawKey)) {
      throw new Error(`${ignorePositional ? `未知选项 --${rawKey}` : `未知参数：${token}`}\n\n${usage()}`)
    }
    const parsed = equals >= 0 ? token.slice(equals + 1) : argv[++index]
    if (parsed === undefined) throw new Error(`选项 --${rawKey} 缺少值`)
    options[key] = parsed
  }
  return options
}
export function resolveMediaPaths(options) {
  const out = path.resolve(options.out)
  return { out, avatarDir: path.resolve(options.avatarDir ?? path.join(out, '..', 'avatars')) }
}
export function resolvePublishMode(requested) {
  const mode = requested ?? (process.platform === 'win32' ? 'copy' : 'link')
  if (!['link', 'copy'].includes(mode)) throw new Error(`--publish 只支持 link 或 copy，收到：${mode}`)
  return mode
}
export function clampInt(value, fallback, min, max) {
  const parsed = Number.parseInt(String(value), 10)
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback
}
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
export function runMain(main, label) {
  main().catch((error) => {
    console.error(`${label}${error?.message || error}`)
    process.exitCode = 1
  })
}

export async function fetchAsset(url, options) {
  const headers = { Accept: 'image/*,*/*;q=0.8', 'Accept-Encoding': 'identity', 'Cache-Control': 'no-cache', 'User-Agent': 'SteamNestAwardsSync/1.0' }
  if (options.conditional) {
    if (options.etag) headers['If-None-Match'] = options.etag
    if (options.lastModified) headers['If-Modified-Since'] = options.lastModified
  }
  let lastError = ''
  for (let attempt = 0; attempt <= options.retries; attempt += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), options.timeout)
    try {
      let response
      try { response = await fetch(url, { headers, redirect: 'follow', signal: controller.signal }) } finally { clearTimeout(timer) }
      const finalUrl = response.url || url
      const etag = response.headers.get('etag'), lastModified = response.headers.get('last-modified')
      if (response.status === 304) return { status: 304, finalUrl, etag, lastModified }
      if (response.status === 404) return { status: 404, finalUrl, etag, lastModified, error: 'HTTP 404' }
      if (!response.ok) {
        lastError = `HTTP ${response.status}`
        if (response.status >= 500 && attempt < options.retries) { await sleep(Math.min(1000 * 2 ** attempt, 8000)); continue }
        return { status: response.status, finalUrl, etag, lastModified, error: lastError }
      }
      return {
        status: 200, finalUrl, etag, lastModified,
        contentType: response.headers.get('content-type') || '',
        buffer: Buffer.from(await response.arrayBuffer()),
      }
    } catch (error) {
      clearTimeout(timer)
      lastError = error.name === 'AbortError' ? `超时 ${options.timeout}ms` : String(error.message || error)
      if (attempt < options.retries) { await sleep(Math.min(1000 * 2 ** attempt, 8000)); continue }
      return { status: 0, finalUrl: url, error: lastError }
    }
  }
  return { status: 0, finalUrl: url, error: lastError || '请求失败' }
}
export async function downloadJson(url, options) {
  const response = await fetchAsset(url, { conditional: false, timeout: options.timeout, retries: options.retries })
  if (response.status !== 200 || !response.buffer) throw new Error(`读取公开目录失败：${response.error || `HTTP ${response.status}`}`)
  try { return JSON.parse(response.buffer.toString('utf8')) } catch { throw new Error('公开目录返回的不是合法 JSON') }
}
