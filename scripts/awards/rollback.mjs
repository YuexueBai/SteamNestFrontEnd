#!/usr/bin/env node
/**
 * 回滚 current 到指定 release，并用该 release 的 manifest 重写 current.json。
 * state.json 是缓存，不在这里修改；下次同步会以 current/manifest.json + 本地哈希为准。
 */
import path from 'node:path'

import {
  currentPath,
  listReleases,
  publishCurrent,
  readJsonRequired,
  writeCurrentJson,
} from './lib.mjs'

function usage() {
  return `用法：
  node scripts/awards/rollback.mjs --version <release> [--out <dir>] [--publish link|copy]

  --out <dir>            媒体根目录，默认 .awards-media
  --version <release>    release 目录名（支持唯一前缀）
  --publish link|copy    发布方式；Windows 默认 copy，其它默认 link
  --list                 只列出可用 release`
}

function parseArgs(argv) {
  const options = {
    out: '.awards-media',
    version: '',
    publish: null,
    list: false,
    help: false,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (token === '--help') options.help = true
    else if (token === '--list') options.list = true
    else if (token === '--out') options.out = argv[++index]
    else if (token.startsWith('--out=')) options.out = token.slice('--out='.length)
    else if (token === '--version') options.version = argv[++index]
    else if (token.startsWith('--version=')) options.version = token.slice('--version='.length)
    else if (token === '--publish') options.publish = argv[++index]
    else if (token.startsWith('--publish=')) options.publish = token.slice('--publish='.length)
    else throw new Error(`未知参数：${token}\n\n${usage()}`)
  }
  return options
}

function resolveRelease(releases, version) {
  if (!version) return null
  if (releases.includes(version)) return version
  const matches = releases.filter((name) => name.startsWith(version))
  if (matches.length === 1) return matches[0]
  if (matches.length > 1) {
    throw new Error(`版本前缀 ${version} 匹配到多个 release：${matches.join(', ')}`)
  }
  return null
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (options.help) {
    console.log(usage())
    return
  }
  const out = path.resolve(options.out)
  const releases = await listReleases(out)

  if (options.list || !options.version) {
    if (releases.length === 0) console.log('没有可用 release。')
    else console.log(`可用 release：\n${releases.map((name) => `  ${name}`).join('\n')}`)
    if (!options.version) {
      console.log('\n请用 --version 指定要回滚的 release。')
      return
    }
    return
  }

  const releaseName = resolveRelease(releases, options.version)
  if (!releaseName) throw new Error(`找不到 release：${options.version}`)

  const publishMode = options.publish ?? (process.platform === 'win32' ? 'copy' : 'link')
  if (!['link', 'copy'].includes(publishMode)) {
    throw new Error(`--publish 只支持 link 或 copy，收到：${publishMode}`)
  }

  const manifest = await readJsonRequired(
    path.join(out, 'releases', releaseName, 'manifest.json'),
  )

  await publishCurrent(out, releaseName, publishMode)
  await writeCurrentJson(out, manifest)

  console.log(`已回滚 ${currentPath(out)} -> ${releaseName}`)
  console.log(`icon_version=${manifest.icon_version} avatar_version=${manifest.avatar_version}`)
  console.log('提示：state.json 未修改；下次同步会重新核验本地文件哈希。')
}

main().catch((error) => {
  console.error(`回滚失败：${error.message || error}`)
  process.exitCode = 1
})
