#!/usr/bin/env node
/**
 * 校验媒体发布：
 *   - `/awards-media` 的 current：manifest 条目、sha256、图片类型、孤儿文件；
 *   - `/avatars` 目录：manifest、sha256、图片类型（用户/服务账号分开）。
 * 失败（errors）退出码 1；只缺 animated、名称或头像映射时仅告警。
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'

import {
  inspectImage,
  normalizeCatalog,
  readJson,
  readJsonRequired,
  sha256File,
} from './lib.mjs'

function usage() {
  return `用法：node scripts/awards/verify-media.mjs --out <dir> [选项]

  --out <dir>            媒体根目录，默认 .awards-media
  --avatar-dir <dir>     头像目录，默认 <out>/../avatars
  --catalog-file <path>  可选：同时校验目录中的每个 reactionid 都有 still、每个头像都有本地映射`
}

function parseArgs(argv) {
  const options = { out: '.awards-media', avatarDir: null, catalogFile: null, help: false }
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (token === '--help') {
      options.help = true
      continue
    }
    if (token === '--out') {
      options.out = argv[++index]
      continue
    }
    if (token.startsWith('--out=')) {
      options.out = token.slice('--out='.length)
      continue
    }
    if (token === '--avatar-dir') {
      options.avatarDir = argv[++index]
      continue
    }
    if (token.startsWith('--avatar-dir=')) {
      options.avatarDir = token.slice('--avatar-dir='.length)
      continue
    }
    if (token === '--catalog-file') {
      options.catalogFile = argv[++index]
      continue
    }
    if (token.startsWith('--catalog-file=')) {
      options.catalogFile = token.slice('--catalog-file='.length)
      continue
    }
    throw new Error(`未知参数：${token}\n\n${usage()}`)
  }
  return options
}

async function walkFiles(root, relative = '', result = []) {
  const entries = await fs.readdir(path.join(root, relative), { withFileTypes: true })
  for (const entry of entries) {
    const next = relative ? path.posix.join(relative, entry.name) : entry.name
    if (entry.isDirectory()) {
      await walkFiles(root, next, result)
    } else if (entry.isFile()) {
      result.push(next)
    }
  }
  return result
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (options.help) {
    console.log(usage())
    return
  }
  const out = path.resolve(options.out)
  const avatarDir = path.resolve(options.avatarDir ?? path.join(out, '..', 'avatars'))
  const currentDir = path.join(out, 'current')
  const errors = []
  const warnings = []

  const manifest = await readJsonRequired(path.join(currentDir, 'manifest.json'))
  const currentJson = await readJson(path.join(out, 'current.json'), null)
  const avatarManifest = await readJson(path.join(avatarDir, 'manifest.json'), null)
  const avatarProviders = avatarManifest?.providers ?? {}
  const avatarUsers = avatarManifest?.users ?? {}

  if (!currentJson) {
    errors.push('缺少 current.json')
  } else if (currentJson.icon_version !== manifest.icon_version) {
    errors.push(
      `current.json.icon_version=${currentJson.icon_version} 与 manifest=${manifest.icon_version} 不一致`,
    )
  }

  const expected = new Set(['manifest.json'])

  for (const [reactionid, item] of Object.entries(manifest.items ?? {})) {
    if (!item?.still) {
      errors.push(`${reactionid}: manifest 缺少 still`)
      continue
    }
    for (const kind of ['still', 'animated']) {
      const entry = item[kind]
      if (!entry) {
        if (kind === 'animated' && !item.animated_missing) {
          warnings.push(`${reactionid}: 既没有 animated，也没有 animated_missing 标记`)
        }
        continue
      }
      expected.add(entry.path)
      const absolute = path.join(currentDir, entry.path)
      let buffer
      try {
        buffer = await fs.readFile(absolute)
      } catch {
        errors.push(`${reactionid}.${kind}: 文件不存在 ${entry.path}`)
        continue
      }
      const actual = await sha256File(absolute)
      if (actual !== entry.sha256) {
        errors.push(`${reactionid}.${kind}: sha256 不匹配 ${entry.path}`)
      }
      const info = inspectImage(buffer)
      if (!info.ok) {
        errors.push(`${reactionid}.${kind}: ${info.error}`)
      } else if (info.kind !== 'png') {
        errors.push(`${reactionid}.${kind}: 期望 PNG，实际 ${info.kind}`)
      }
    }
  }

  // 孤儿文件：current 目录里 manifest 之外的文件。
  for (const relative of await walkFiles(currentDir)) {
    const posix = relative.split(path.sep).join('/')
    if (!expected.has(posix)) {
      errors.push(`孤儿文件：${posix}`)
    }
  }

  // 头像：users / providers 分目录，与 release 解耦。
  if (!avatarManifest) {
    warnings.push(`缺少头像清单：${path.join(avatarDir, 'manifest.json')}`)
  } else {
    for (const [label, entries] of [
      ['服务账号', avatarProviders],
      ['用户', avatarUsers],
    ]) {
      for (const [steamId, entry] of Object.entries(entries)) {
        if (!entry?.path) {
          warnings.push(`${label} ${steamId}: 只有名称，没有本地头像`)
          continue
        }
        const absolute = path.join(avatarDir, entry.path)
        let buffer
        try {
          buffer = await fs.readFile(absolute)
        } catch {
          errors.push(`${label} ${steamId}: 文件不存在 ${entry.path}`)
          continue
        }
        if (entry.sha256 && (await sha256File(absolute)) !== entry.sha256) {
          errors.push(`${label} ${steamId}: sha256 不匹配 ${entry.path}`)
        }
        const info = inspectImage(buffer)
        if (!info.ok) {
          errors.push(`${label} ${steamId}: ${info.error}`)
        } else if (!['png', 'jpeg', 'webp'].includes(info.kind)) {
          errors.push(`${label} ${steamId}: 不允许的图片类型 ${info.kind}`)
        }
      }
    }

    const expectedAvatars = new Set()
    for (const entries of [avatarProviders, avatarUsers]) {
      for (const entry of Object.values(entries)) {
        if (entry?.path) expectedAvatars.add(entry.path)
      }
    }
    for (const relative of await walkFiles(avatarDir)) {
      const posix = relative.split(path.sep).join('/')
      if (
        posix === 'manifest.json' ||
        posix.startsWith('.trash/') ||
        path.posix.basename(posix) === '.gitkeep'
      ) {
        continue
      }
      if (!expectedAvatars.has(posix)) {
        warnings.push(`头像孤儿文件：${posix}`)
      }
    }
  }

  if (options.catalogFile) {
    const raw = JSON.parse(await fs.readFile(path.resolve(options.catalogFile), 'utf8'))
    const { reactionids, providers } = normalizeCatalog(raw)
    for (const reactionid of reactionids) {
      if (!manifest.items?.[reactionid]?.still) {
        errors.push(`目录中的 ${reactionid} 缺少 still`)
      }
    }
    for (const provider of providers) {
      if (provider.avatar_url && !avatarProviders[provider.steam_id]?.path) {
        warnings.push(`服务账号 ${provider.steam_id} 有 avatar_url 但没有本地头像映射`)
      }
    }
  }

  console.log(`验证 ${currentDir}`)
  console.log(
    `icon_version=${manifest.icon_version} ` +
      `count=${manifest.count ?? Object.keys(manifest.items ?? {}).length}`,
  )
  console.log(
    `头像目录 ${avatarDir}（用户 ${Object.keys(avatarUsers).length}，` +
      `服务账号 ${Object.keys(avatarProviders).length}）`,
  )
  for (const warning of warnings) console.warn(`警告：${warning}`)
  if (errors.length > 0) {
    for (const error of errors) console.error(`错误：${error}`)
    console.error(`校验失败：${errors.length} 个错误，${warnings.length} 个警告。`)
    process.exitCode = 1
    return
  }
  console.log(`校验通过（${warnings.length} 个警告）。`)
}

main().catch((error) => {
  console.error(`校验失败：${error.message || error}`)
  process.exitCode = 1
})
