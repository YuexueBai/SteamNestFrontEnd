#!/usr/bin/env node
/**
 * 校验 current 发布：manifest 条目、sha256、图片类型、孤儿文件、目录覆盖。
 * 失败（errors）退出码 1；只缺 animated 或头像映射时仅告警。
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'

import {
  inspectImage,
  normalizeCatalog,
  providerMap,
  readJson,
  readJsonRequired,
  sha256File,
  stableStringify,
} from './lib.mjs'

function usage() {
  return `用法：node scripts/awards/verify-media.mjs --out <dir> [--catalog-file <path>]

  --out <dir>            媒体根目录，默认 .awards-media
  --catalog-file <path>  可选：同时校验目录中的每个 reactionid 都有 still、每个头像都有本地映射`
}

function parseArgs(argv) {
  const options = { out: '.awards-media', catalogFile: null, help: false }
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
  const currentDir = path.join(out, 'current')
  const errors = []
  const warnings = []

  const manifest = await readJsonRequired(path.join(currentDir, 'manifest.json'))
  const currentJson = await readJson(path.join(out, 'current.json'), null)

  if (!currentJson) {
    errors.push('缺少 current.json')
  } else {
    if (currentJson.icon_version !== manifest.icon_version) {
      errors.push(
        `current.json.icon_version=${currentJson.icon_version} 与 manifest=${manifest.icon_version} 不一致`,
      )
    }
    if (currentJson.avatar_version !== manifest.avatar_version) {
      errors.push(
        `current.json.avatar_version=${currentJson.avatar_version} 与 manifest=${manifest.avatar_version} 不一致`,
      )
    }
    if (
      stableStringify(currentJson.providers ?? {}) !==
      stableStringify(providerMap(manifest.providers ?? {}))
    ) {
      errors.push('current.json.providers 与 manifest.providers 不一致')
    }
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

  for (const [steamId, entry] of Object.entries(manifest.providers ?? {})) {
    if (!entry?.path) {
      errors.push(`provider ${steamId}: manifest 缺少 path`)
      continue
    }
    expected.add(entry.path)
    const absolute = path.join(currentDir, entry.path)
    let buffer
    try {
      buffer = await fs.readFile(absolute)
    } catch {
      errors.push(`provider ${steamId}: 文件不存在 ${entry.path}`)
      continue
    }
    const actual = await sha256File(absolute)
    if (actual !== entry.sha256) {
      errors.push(`provider ${steamId}: sha256 不匹配 ${entry.path}`)
    }
    const info = inspectImage(buffer)
    if (!info.ok) {
      errors.push(`provider ${steamId}: ${info.error}`)
    } else if (!['png', 'jpeg', 'webp'].includes(info.kind)) {
      errors.push(`provider ${steamId}: 不允许的图片类型 ${info.kind}`)
    }
  }

  // 孤儿文件：current 目录里 manifest 之外的文件。
  for (const relative of await walkFiles(currentDir)) {
    const posix = relative.split(path.sep).join('/')
    if (!expected.has(posix)) {
      errors.push(`孤儿文件：${posix}`)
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
      if (provider.avatar_url && !manifest.providers?.[provider.steam_id]) {
        warnings.push(`服务账号 ${provider.steam_id} 有 avatar_url 但没有本地头像映射`)
      }
    }
  }

  console.log(`验证 ${currentDir}`)
  console.log(
    `icon_version=${manifest.icon_version} avatar_version=${manifest.avatar_version} ` +
      `count=${manifest.count ?? Object.keys(manifest.items ?? {}).length}`,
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
