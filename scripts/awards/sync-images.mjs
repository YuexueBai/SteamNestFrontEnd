#!/usr/bin/env node
/**
 * 社区荣誉媒体同步：
 *   - 荣誉图标 → 本地 release + current 符号链接（原子发布，可回滚）。
 *   - 用户/服务账号头像 → 独立的 `avatars/` 目录（带名称与哈希，直接长缓存）。
 *
 * 元数据（ETag / Last-Modified）只负责快速跳过；sha256 才决定是否替换文件。
 * 没有任何内容变化时不生成 release、不切换 current、不改版本号。
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'

import {
  acquireLock,
  avatarManifestPayload,
  computeAvatarVersion,
  computeIconVersion,
  copyOrLink,
  ICON_SOURCE_BASE,
  inspectImage,
  listReleases,
  mapLimit,
  moveToTrash,
  normalizeCatalog,
  nowIso,
  pathExists,
  publishCurrent,
  pruneReleases,
  readJson,
  releaseStamp,
  sha256,
  sha256File,
  shortHash,
  stableStringify,
  suspiciousContentType,
  todayStamp,
  writeCurrentJson,
  writeJsonAtomic,
} from './lib.mjs'

const VALUE_FLAGS = new Set([
  'catalog-url',
  'catalog-file',
  'out',
  'avatar-dir',
  'concurrency',
  'timeout',
  'retries',
  'keep',
  'publish',
  'image-base',
])
const BOOLEAN_FLAGS = new Set(['force', 'skip-avatars', 'prune', 'dry-run', 'help'])

function usage() {
  return `用法：
  node scripts/awards/sync-images.mjs --catalog-url <url> [选项]
  node scripts/awards/sync-images.mjs --catalog-file <path> [选项]

选项：
  --out <dir>            媒体根目录，默认 .awards-media
  --avatar-dir <dir>     头像目录，默认 <out>/../avatars
  --concurrency <n>      并发请求数，默认 4
  --timeout <ms>         单次请求超时，默认 15000
  --retries <n>          网络/5xx 重试次数，默认 3
  --image-base <url>     荣誉图标源地址，默认 Steam CDN
  --force                忽略本地 HTTP 元数据做全量校验；哈希相同仍不替换
  --skip-avatars         只同步荣誉图标，服务账号头像沿用上一版
  --prune                清理已下架资源和过期头像（默认关闭）
  --keep <n>             保留最近 n 个 release，默认 3
  --publish link|copy    发布方式；Windows 默认 copy，其它默认 link
  --dry-run              只打印差异，不写任何文件
  --help                 显示本帮助`
}

function parseArgs(argv) {
  const options = {
    catalogUrl: null,
    catalogFile: null,
    out: '.awards-media',
    avatarDir: null,
    concurrency: 4,
    timeout: 15000,
    retries: 3,
    keep: 3,
    publish: null,
    imageBase: ICON_SOURCE_BASE,
    force: false,
    skipAvatars: false,
    prune: false,
    dryRun: false,
    help: false,
  }

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (!token.startsWith('--')) continue
    const equals = token.indexOf('=')
    const rawKey = equals >= 0 ? token.slice(2, equals) : token.slice(2)
    const camel = rawKey.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())

    if (BOOLEAN_FLAGS.has(rawKey)) {
      options[camel] = equals >= 0 ? token.slice(equals + 1) !== 'false' : true
      continue
    }
    if (!VALUE_FLAGS.has(rawKey)) {
      throw new Error(`未知选项 --${rawKey}\n\n${usage()}`)
    }
    const value = equals >= 0 ? token.slice(equals + 1) : argv[++index]
    if (value === undefined) throw new Error(`选项 --${rawKey} 缺少值`)
    options[camel] = value
  }

  return options
}

function clampInt(value, fallback, min, max) {
  const parsed = Number.parseInt(String(value), 10)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function fetchAsset(url, options) {
  const headers = {
    Accept: 'image/*,*/*;q=0.8',
    'Accept-Encoding': 'identity',
    'Cache-Control': 'no-cache',
    'User-Agent': 'SteamNestAwardsSync/1.0',
  }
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
      try {
        response = await fetch(url, {
          headers,
          redirect: 'follow',
          signal: controller.signal,
        })
      } finally {
        clearTimeout(timer)
      }

      const finalUrl = response.url || url
      const etag = response.headers.get('etag')
      const lastModified = response.headers.get('last-modified')

      if (response.status === 304) {
        return { status: 304, finalUrl, etag, lastModified }
      }
      if (response.status === 404) {
        return { status: 404, finalUrl, etag, lastModified, error: 'HTTP 404' }
      }
      if (!response.ok) {
        lastError = `HTTP ${response.status}`
        if (response.status >= 500 && attempt < options.retries) {
          await sleep(Math.min(1000 * 2 ** attempt, 8000))
          continue
        }
        return { status: response.status, finalUrl, etag, lastModified, error: lastError }
      }

      const arrayBuffer = await response.arrayBuffer()
      return {
        status: 200,
        finalUrl,
        etag,
        lastModified,
        contentType: response.headers.get('content-type') || '',
        buffer: Buffer.from(arrayBuffer),
      }
    } catch (error) {
      clearTimeout(timer)
      lastError = error.name === 'AbortError' ? `超时 ${options.timeout}ms` : String(error.message || error)
      if (attempt < options.retries) {
        await sleep(Math.min(1000 * 2 ** attempt, 8000))
        continue
      }
      return { status: 0, finalUrl: url, error: lastError }
    }
  }
  return { status: 0, finalUrl: url, error: lastError || '请求失败' }
}

async function downloadJson(url, options) {
  const response = await fetchAsset(url, {
    conditional: false,
    timeout: options.timeout,
    retries: options.retries,
  })
  if (response.status !== 200 || !response.buffer) {
    throw new Error(`读取公开目录失败：${response.error || `HTTP ${response.status}`}`)
  }
  try {
    return JSON.parse(response.buffer.toString('utf8'))
  } catch {
    throw new Error('公开目录返回的不是合法 JSON')
  }
}

function stateEntryFor(previous, url, response, entry, status) {
  const checkedAt = nowIso()
  return {
    url,
    final_url: response.finalUrl || previous?.final_url || url,
    etag: response.etag ?? previous?.etag ?? null,
    last_modified: response.lastModified ?? previous?.last_modified ?? null,
    content_length: entry?.bytes ?? previous?.content_length ?? null,
    sha256: entry?.sha256 ?? previous?.sha256 ?? null,
    checked_at: checkedAt,
    fetched_at:
      status === 'replaced' || status === 'downloaded'
        ? checkedAt
        : previous?.fetched_at ?? entry?.fetched_at ?? checkedAt,
    status,
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (options.help) {
    console.log(usage())
    return
  }
  if (!options.catalogUrl && !options.catalogFile) {
    throw new Error(`必须提供 --catalog-url 或 --catalog-file\n\n${usage()}`)
  }
  if (options.catalogUrl && options.catalogFile) {
    throw new Error('--catalog-url 与 --catalog-file 只能二选一')
  }

  const out = path.resolve(options.out)
  // 头像独立于 release：后端运行时会往里写用户头像，前端同步只负责服务账号。
  const avatarDir = path.resolve(options.avatarDir ?? path.join(out, '..', 'avatars'))
  const publishMode = options.publish ?? (process.platform === 'win32' ? 'copy' : 'link')
  if (!['link', 'copy'].includes(publishMode)) {
    throw new Error(`--publish 只支持 link 或 copy，收到：${publishMode}`)
  }
  options.concurrency = clampInt(options.concurrency, 4, 1, 16)
  options.timeout = clampInt(options.timeout, 15000, 1000, 120000)
  options.retries = clampInt(options.retries, 3, 0, 10)
  options.keep = clampInt(options.keep, 3, 1, 50)

  const startedAt = nowIso()
  const catalogSource = options.catalogFile
    ? path.resolve(options.catalogFile)
    : options.catalogUrl

  const rawCatalog = options.catalogFile
    ? JSON.parse(await fs.readFile(path.resolve(options.catalogFile), 'utf8'))
    : await downloadJson(options.catalogUrl, options)
  const { reactionids, providers: providerInputs } = normalizeCatalog(rawCatalog)

  const releaseLock = options.dryRun ? async () => {} : await acquireLock(out)

  try {
    const stateFile = path.join(out, 'state.json')
    const state = (await readJson(stateFile, null)) ?? { schema: 1, assets: {} }
    state.schema = 1
    state.assets = state.assets && typeof state.assets === 'object' ? state.assets : {}

    const prevDir = path.join(out, 'current')
    const prevManifest = await readJson(path.join(prevDir, 'manifest.json'), null)
    const prevAvatarManifest = await readJson(path.join(avatarDir, 'manifest.json'), null)

    const failures = []
    const counts = {
      not_modified: 0,
      replaced: 0,
      same_content: 0,
      failed: 0,
      reused: 0,
    }
    const pendingFiles = new Map()
    const pendingAvatarFiles = new Map()
    let needsRepair = false

    async function processAsset({
      url,
      key,
      kind,
      prevEntry,
      prevBaseDir = prevDir,
      pending = pendingFiles,
    }) {
      const previousState = state.assets[key] ?? null
      const previousAbs = prevEntry ? path.join(prevBaseDir, prevEntry.path) : null
      const expectedSha = previousState?.sha256 ?? prevEntry?.sha256 ?? null

      let localOk = false
      if (prevEntry && previousAbs && expectedSha) {
        try {
          localOk = (await sha256File(previousAbs)) === expectedSha
        } catch {
          localOk = false
        }
      }
      // 头像在独立目录里，缺文件只需重新下载，不该触发图标 release 重建。
      if (prevEntry && !localOk && kind !== 'avatar') needsRepair = true

      const conditional = Boolean(
        !options.force &&
          localOk &&
          // 只有源地址没变时才信任旧验证器。服务账号头像 URL 会随头像变化，
          // 对旧 URL 发条件请求可能拿到 304，从而错误复用旧头像。
          (previousState?.url === url || previousState?.final_url === url) &&
          (previousState?.etag || previousState?.last_modified),
      )
      // 条件请求直接发到上次记录的最终 URL，避免每次多一跳重定向；
      // 源地址仍保留在 state.url 里，便于追溯。
      const requestUrl =
        conditional && previousState?.final_url ? previousState.final_url : url
      const response = await fetchAsset(requestUrl, {
        conditional,
        etag: previousState?.etag,
        lastModified: previousState?.last_modified,
        timeout: options.timeout,
        retries: options.retries,
      })

      let entry = null
      let status = 'failed'
      let error = ''

      if (response.status === 304) {
        if (localOk && prevEntry) {
          entry = prevEntry
          status = 'not_modified'
          counts.not_modified += 1
          counts.reused += 1
        } else {
          error = '服务器返回 304，但本地文件缺失或哈希不一致'
        }
      } else if (response.status === 200 && response.buffer) {
        if (suspiciousContentType(response.contentType)) {
          error = `响应 Content-Type 可疑：${response.contentType}`
        } else {
          const info = inspectImage(response.buffer)
          const allowedKinds = kind === 'avatar' ? ['png', 'jpeg', 'webp'] : ['png']
          if (!info.ok) {
            error = info.error
          } else if (!allowedKinds.includes(info.kind)) {
            error = `资源类型不符：期望 ${allowedKinds.join('/')}，实际 ${info.kind}`
          } else {
            const hash = sha256(response.buffer)
            if (prevEntry && prevEntry.sha256 === hash && localOk) {
              entry = prevEntry
              status = 'same_content'
              counts.same_content += 1
              counts.reused += 1
            } else {
              const relativePath =
                kind === 'avatar'
                  ? path.posix.join(
                      'providers',
                      `${key.slice('provider:'.length)}-${shortHash(hash)}.${
                        info.kind === 'jpeg' ? 'jpg' : info.kind
                      }`,
                    )
                  : path.posix.join(kind, `${key.split(':')[1]}.png`)
              entry = {
                path: relativePath,
                sha256: hash,
                bytes: response.buffer.length,
                width: info.width,
                height: info.height,
                content_type: info.contentType,
                source_url: url,
                fetched_at: nowIso(),
              }
              pending.set(relativePath, { type: 'buffer', buffer: response.buffer })
              status = 'replaced'
              counts.replaced += 1
            }
          }
        }
      } else {
        error = response.error || `HTTP ${response.status}`
      }

      if (!entry) {
        if (localOk && prevEntry) {
          entry = prevEntry
          status = 'failed_reused'
          counts.reused += 1
        }
        counts.failed += 1
        failures.push({ asset: key, url, error: error || '未知错误' })
      }

      state.assets[key] = stateEntryFor(previousState, url, response, entry, status)
      return entry
    }

    // 1) 荣誉图标：still 必须成功；animated 可降级。
    const iconTasks = []
    for (const reactionid of reactionids) {
      for (const kind of ['still', 'animated']) {
        iconTasks.push({
          reactionid,
          kind,
          url: `${options.imageBase}/${kind}/${reactionid}.png`,
          key: `icon:${reactionid}:${kind}`,
          prevEntry: prevManifest?.items?.[reactionid]?.[kind] ?? null,
        })
      }
    }

    const iconResults = await mapLimit(iconTasks, options.concurrency, async (task) => ({
      ...task,
      entry: await processAsset({
        url: task.url,
        key: task.key,
        kind: task.kind,
        prevEntry: task.prevEntry,
      }),
    }))

    const entriesByKey = new Map(iconResults.map((result) => [result.key, result.entry]))
    const items = {}
    let fatal = false
    let animatedMissing = 0
    for (const reactionid of reactionids) {
      const still = entriesByKey.get(`icon:${reactionid}:still`) ?? null
      const animated = entriesByKey.get(`icon:${reactionid}:animated`) ?? null
      if (!still) {
        fatal = true
        continue
      }
      items[reactionid] = { still }
      if (animated) {
        items[reactionid].animated = animated
      } else {
        items[reactionid].animated_missing = true
        animatedMissing += 1
      }
    }

    // 2) 服务账号头像：写入独立 avatars/，名称一并记录；失败不阻断图标发布。
    let providers = {}
    if (options.skipAvatars) {
      providers = { ...(prevAvatarManifest?.providers ?? {}) }
      for (const provider of providerInputs) {
        const entry = providers[provider.steam_id] ?? {}
        providers[provider.steam_id] = {
          ...entry,
          name: provider.nickname ?? entry.name ?? null,
        }
      }
      for (const steamId of Object.keys(providers)) {
        if (!providerInputs.some((provider) => provider.steam_id === steamId)) {
          delete providers[steamId]
          continue
        }
        const entry = providers[steamId]
        if (!entry?.path) continue
        if (!(await pathExists(path.join(avatarDir, entry.path)))) {
          delete providers[steamId]
          counts.failed += 1
          failures.push({
            asset: `provider:${steamId}`,
            url: entry.source_url ?? '',
            error: `--skip-avatars 复用的旧头像缺失：${entry.path}`,
          })
        }
      }
    } else if (!fatal) {
      const avatarTasks = providerInputs
        .filter((provider) => provider.avatar_url)
        .map((provider) => ({
          steamId: provider.steam_id,
          avatarUrl: provider.avatar_url,
          key: `provider:${provider.steam_id}`,
          prevEntry: prevAvatarManifest?.providers?.[provider.steam_id] ?? null,
        }))

      const avatarResults = await mapLimit(avatarTasks, options.concurrency, async (task) => ({
        steamId: task.steamId,
        entry: await processAsset({
          url: task.avatarUrl,
          key: task.key,
          kind: 'avatar',
          prevEntry: task.prevEntry,
          prevBaseDir: avatarDir,
          pending: pendingAvatarFiles,
        }),
      }))

      const avatarsById = new Map(avatarResults.map((result) => [result.steamId, result.entry]))
      for (const provider of providerInputs) {
        const entry = avatarsById.get(provider.steam_id)
        // 没有头像也要保存名称，前端可在接口缺 nickname 时回退。
        providers[provider.steam_id] = entry
          ? { ...entry, name: provider.nickname ?? entry.name ?? null }
          : { name: provider.nickname ?? null }
      }
    }

    // 3) 组装图标 manifest。reused 文件在发布时硬链接/复制到新 release。
    for (const item of Object.values(items)) {
      for (const kind of ['still', 'animated']) {
        const entry = item[kind]
        if (entry?.path && !pendingFiles.has(entry.path)) {
          pendingFiles.set(entry.path, {
            type: 'reuse',
            fromAbs: path.join(prevDir, entry.path),
          })
        }
      }
    }

    const iconVersion = computeIconVersion(items)
    const avatarVersion = computeAvatarVersion(providers)
    const generatedAt = nowIso()
    const manifest = {
      schema: 1,
      icon_version: iconVersion,
      avatar_version: avatarVersion,
      generated_at: generatedAt,
      source: 'steam-store',
      count: Object.keys(items).length,
      items,
      failures,
    }

    const contentEqual = Boolean(prevManifest) &&
      prevManifest.icon_version === iconVersion &&
      stableStringify(prevManifest.items ?? {}) === stableStringify(items)
    const changed = !contentEqual || needsRepair

    const avatarManifest = avatarManifestPayload(prevAvatarManifest, providers)
    const avatarChanged = !prevAvatarManifest ||
      prevAvatarManifest.version !== avatarManifest.version ||
      stableStringify(prevAvatarManifest.providers ?? {}) !== stableStringify(providers)
    const avatarNeedsWrite = avatarChanged || pendingAvatarFiles.size > 0

    const report = {
      schema: 1,
      started_at: startedAt,
      finished_at: nowIso(),
      dry_run: options.dryRun,
      out,
      avatar_dir: avatarDir,
      publish: publishMode,
      catalog: {
        source: catalogSource,
        awards: reactionids.length,
        providers: providerInputs.length,
      },
      result: fatal ? 'aborted' : changed || avatarChanged ? 'changed' : 'noop',
      needs_repair: needsRepair,
      release: null,
      icon_version: iconVersion,
      avatar_version: avatarVersion,
      counts: {
        items: Object.keys(items).length,
        animated_missing: animatedMissing,
        providers: Object.keys(providers).length,
        ...counts,
      },
      failures,
      pruned: [],
    }

    function writeState() {
      if (options.dryRun) return Promise.resolve()
      return writeJsonAtomic(stateFile, state)
    }

    async function writeReport() {
      report.finished_at = nowIso()
      if (options.dryRun) return
      const stamp = nowIso().replace(/:/g, '-').replace(/\.\d+Z$/, 'Z')
      await writeJsonAtomic(path.join(out, `sync-report-${stamp}.json`), report)
    }

    if (fatal) {
      await writeState()
      await writeReport()
      console.error('同步中止：至少一个 still 图标失败且没有可复用的旧文件，current 保持不变。')
      for (const failure of failures) console.error(`  - ${failure.asset}: ${failure.error}`)
      process.exitCode = 1
      return
    }

    // 头像独立发布：图标没有变化时也要落盘，不参与 release/回滚。
    async function publishAvatars() {
      if (options.dryRun) return
      await fs.mkdir(path.join(avatarDir, 'users'), { recursive: true })
      await fs.mkdir(path.join(avatarDir, 'providers'), { recursive: true })
      for (const [relativePath, operation] of pendingAvatarFiles) {
        const destination = path.join(avatarDir, relativePath)
        await fs.mkdir(path.dirname(destination), { recursive: true })
        if (operation.type === 'buffer') {
          await fs.writeFile(destination, operation.buffer)
        }
      }
      if (avatarNeedsWrite) {
        // 后端可能刚写入了用户头像或目录内账号的头像：只合并仍然有效的条目，
        // 避免把已下架服务账号重新加回来（那会让 --prune 永远清不掉旧文件）。
        const latest = await readJson(path.join(avatarDir, 'manifest.json'), null)
        if (latest && typeof latest === 'object') {
          avatarManifest.users = latest.users ?? avatarManifest.users
          const validProviders = new Set(
            providerInputs.map((provider) => provider.steam_id),
          )
          for (const [steamId, entry] of Object.entries(latest.providers ?? {})) {
            if (
              validProviders.has(steamId) &&
              !(steamId in avatarManifest.providers)
            ) {
              avatarManifest.providers[steamId] = entry
            }
          }
          avatarManifest.version = computeAvatarVersion(avatarManifest.providers)
        }
        await writeJsonAtomic(path.join(avatarDir, 'manifest.json'), avatarManifest)
      }
    }

    async function runPrune() {
      if (!options.prune) return
      report.pruned = await pruneAssets(
        out,
        prevManifest,
        manifest,
        avatarDir,
        prevAvatarManifest,
        providers,
        providerInputs,
        state,
        options,
      )
      if (report.pruned.length > 0) {
        console.log(`清理旧资源：${report.pruned.join(', ')}`)
      }
    }

    await publishAvatars()

    if (!changed) {
      await runPrune()
      await writeState()
      await writeReport()
      console.log(
        avatarChanged
          ? options.dryRun
            ? 'dry-run：头像有变化（未写入）。'
            : '图标没有变化；头像已同步到 ' + path.relative(process.cwd(), avatarDir)
          : '没有内容变化：不生成 release，不切换 current。',
      )
      console.log(
        `icon_version=${iconVersion} avatar_version=${avatarVersion} ` +
          `(304=${counts.not_modified}, same=${counts.same_content}, failed=${counts.failed})`,
      )
      return
    }

    if (options.dryRun) {
      console.log('dry-run：将发布新的 release。')
      console.log(`  release: ${releaseStamp(iconVersion)}`)
      console.log(`  files: ${pendingFiles.size}`)
      console.log(
        `  avatars: ${pendingAvatarFiles.size} 个文件，` +
          `${Object.keys(providers).length} 个服务账号`,
      )
      console.log(`  icon_version=${iconVersion} avatar_version=${avatarVersion}`)
      for (const failure of failures) {
        console.warn(`  failure: ${failure.asset}: ${failure.error}`)
      }
      return
    }

    // 4) 写 release：manifest 最后写，未完成的 release 不会被 current 引用。
    let releaseName = releaseStamp(iconVersion)
    let suffix = 1
    while (await pathExists(path.join(out, 'releases', releaseName))) {
      releaseName = `${releaseStamp(iconVersion)}-${suffix}`
      suffix += 1
    }
    const releaseDir = path.join(out, 'releases', releaseName)
    await fs.mkdir(releaseDir, { recursive: true })

    try {
      for (const [relativePath, operation] of pendingFiles) {
        const destination = path.join(releaseDir, relativePath)
        await fs.mkdir(path.dirname(destination), { recursive: true })
        if (operation.type === 'buffer') {
          await fs.writeFile(destination, operation.buffer)
        } else {
          if (!(await pathExists(operation.fromAbs))) {
            throw new Error(`复用的旧文件缺失：${operation.fromAbs}`)
          }
          await copyOrLink(operation.fromAbs, destination)
        }
      }
      await writeJsonAtomic(path.join(releaseDir, 'manifest.json'), manifest)
      await publishCurrent(out, releaseName, publishMode)
      await writeCurrentJson(out, manifest)
    } catch (error) {
      report.result = 'failed'
      report.failures = [...failures, { asset: 'publish', url: '', error: String(error.message || error) }]
      await writeState()
      await writeReport()
      throw error
    }

    report.release = releaseName
    const removedReleases = await pruneReleases(out, options.keep)
    if (removedReleases.length > 0) {
      console.log(`清理旧 release：${removedReleases.join(', ')}`)
    }

    await runPrune()

    await writeState()
    await writeReport()

    console.log(`已发布 ${releaseName}（${pendingFiles.size} 个文件）。`)
    console.log(`icon_version=${iconVersion} avatar_version=${avatarVersion}`)
    console.log(
      `304=${counts.not_modified}, replaced=${counts.replaced}, ` +
        `same=${counts.same_content}, failed=${counts.failed}`,
    )
    if (animatedMissing > 0) {
      console.warn(`警告：${animatedMissing} 个荣誉缺少 animated 图标，前端会回退静态图。`)
    }
    for (const failure of failures) {
      console.warn(`  failure: ${failure.asset}: ${failure.error}`)
    }
  } finally {
    await releaseLock()
  }
}

/**
 * --prune：
 * - 已下架的 reactionid 图标移到 trash/<date>/<release>/...
 * - 头像只保留当前与上一版 manifest 引用；用户头像由后端管理，不清理
 * - 清理 state 中对应缓存
 */
async function pruneAssets(
  out,
  prevManifest,
  manifest,
  avatarDir,
  prevAvatarManifest,
  providers,
  providerInputs,
  state,
  options,
) {
  const actions = []
  const seenFiles = new Set()
  const releaseNames = await listReleases(out)
  const removedReactionids = Object.keys(prevManifest?.items ?? {}).filter(
    (reactionid) => !(reactionid in manifest.items),
  )

  const manifests = new Map()
  for (const releaseName of releaseNames) {
    const releaseManifest = await readJson(
      path.join(out, 'releases', releaseName, 'manifest.json'),
      null,
    )
    if (releaseManifest) manifests.set(releaseName, releaseManifest)
  }

  for (const [releaseName, releaseManifest] of manifests) {
    for (const reactionid of removedReactionids) {
      const item = releaseManifest.items?.[reactionid]
      if (!item) continue
      for (const kind of ['still', 'animated']) {
        const relativePath = item[kind]?.path
        if (!relativePath) continue
        const key = `${releaseName}/${relativePath}`
        if (seenFiles.has(key)) continue
        seenFiles.add(key)
        actions.push({ release: releaseName, path: relativePath, reason: 'removed-award' })
      }
    }
  }

  // 头像：当前与上一版 manifest 引用的文件都保留，其余移入 .trash。
  const keepAvatarPaths = new Set()
  for (const entry of Object.values({
    ...(prevAvatarManifest?.providers ?? {}),
    ...(providers ?? {}),
  })) {
    if (entry?.path) keepAvatarPaths.add(entry.path)
  }
  let providerFiles = []
  try {
    providerFiles = await fs.readdir(path.join(avatarDir, 'providers'), {
      withFileTypes: true,
    })
  } catch {
    providerFiles = []
  }
  for (const item of providerFiles) {
    if (!item.isFile()) continue
    const relativePath = `providers/${item.name}`
    if (keepAvatarPaths.has(relativePath)) continue
    actions.push({ avatar: true, path: relativePath, reason: 'old-avatar' })
  }

  for (const action of actions) {
    if (options.dryRun) continue
    if (action.avatar) {
      const destination = path.join(avatarDir, '.trash', todayStamp(), action.path)
      await fs.mkdir(path.dirname(destination), { recursive: true })
      await fs.rename(path.join(avatarDir, action.path), destination).catch(() => {})
    } else {
      await moveToTrash(out, action.release, action.path)
    }
  }

  for (const reactionid of removedReactionids) {
    delete state.assets[`icon:${reactionid}:still`]
    delete state.assets[`icon:${reactionid}:animated`]
  }
  if (!options.skipAvatars) {
    const catalogProviders = new Set(providerInputs.map((provider) => provider.steam_id))
    for (const key of Object.keys(state.assets)) {
      if (key.startsWith('provider:') && !catalogProviders.has(key.slice('provider:'.length))) {
        delete state.assets[key]
      }
    }
  }

  return actions.map(
    (action) =>
      `${action.avatar ? action.path : `${action.release}/${action.path}`} (${action.reason})`,
  )
}

main().catch((error) => {
  console.error(`同步失败：${error.message || error}`)
  process.exitCode = 1
})
