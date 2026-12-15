#!/usr/bin/env node
/** 回滚 current 到指定 release，并用该 release 的 manifest 重写 current.json。state.json 是缓存，不在这里修改。 */
import path from 'node:path'
import { currentPath, listReleases, parseCli, publishCurrent, readJsonRequired, resolveMediaPaths, resolvePublishMode, runMain, writeCurrentJson } from './lib.mjs'

const usage = () => `用法：
  node scripts/awards/rollback.mjs --version <release> [--out <dir>] [--publish link|copy]

  --out <dir>            媒体根目录，默认 .awards-media
  --version <release>    release 目录名（支持唯一前缀）
  --publish link|copy    发布方式；Windows 默认 copy，其它默认 link
  --list                 只列出可用 release`

function resolveRelease(releases, version) {
  if (!version) return null
  if (releases.includes(version)) return version
  const matches = releases.filter((name) => name.startsWith(version))
  if (matches.length > 1) throw new Error(`版本前缀 ${version} 匹配到多个 release：${matches.join(', ')}`)
  return matches[0] ?? null
}

async function main() {
  const options = parseCli(process.argv.slice(2), {
    value: ['out', 'version', 'publish'], bool: ['list', 'help'],
    defaults: { out: '.awards-media', version: '', publish: null, list: false, help: false },
  }, usage)
  if (options.help) return void console.log(usage())
  const { out } = resolveMediaPaths(options)
  const releases = await listReleases(out)
  if (options.list || !options.version) {
    console.log(releases.length === 0 ? '没有可用 release。' : `可用 release：\n${releases.map((name) => `  ${name}`).join('\n')}`)
    if (!options.version) console.log('\n请用 --version 指定要回滚的 release。')
    return
  }
  const releaseName = resolveRelease(releases, options.version)
  if (!releaseName) throw new Error(`找不到 release：${options.version}`)
  const publishMode = resolvePublishMode(options.publish)
  const manifest = await readJsonRequired(path.join(out, 'releases', releaseName, 'manifest.json'))
  await publishCurrent(out, releaseName, publishMode)
  await writeCurrentJson(out, manifest)
  console.log(`已回滚 ${currentPath(out)} -> ${releaseName}`)
  console.log(`icon_version=${manifest.icon_version} avatar_version=${manifest.avatar_version}`)
  console.log('提示：state.json 未修改；下次同步会重新核验本地文件哈希。')
}

runMain(main, '回滚失败：')
