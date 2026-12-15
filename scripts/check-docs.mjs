#!/usr/bin/env node
/** 文档与代码一致性：VITE_* 声明/使用/示例三者对齐，README 与 docs 相对链接有效。用法：npm run docs:check */
import { readFile, readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const SOURCE_EXTENSIONS = new Set(['.ts', '.vue', '.css'])
const errors = [], warnings = []

async function collectFiles(dir, result = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) await collectFiles(full, result)
    else if (SOURCE_EXTENSIONS.has(path.extname(entry.name))) result.push(full)
  }
  return result
}

const usedEnv = new Set()
for (const file of await collectFiles(path.join(root, 'src'))) {
  for (const match of (await readFile(file, 'utf8')).matchAll(/import\.meta\.env\.(VITE_[A-Z0-9_]+)/g)) usedEnv.add(match[1])
}
const prefs = (text, pattern) => new Set([...text.matchAll(pattern)].map((match) => match[1]))
const declaredEnv = prefs(await readFile(path.join(root, 'src/env.d.ts'), 'utf8'), /readonly\s+(VITE_[A-Z0-9_]+)/g)
const documentedEnv = prefs(await readFile(path.join(root, '.env.example'), 'utf8'), /^#?\s*(VITE_[A-Z0-9_]+)=/gm)

for (const name of usedEnv) {
  if (!declaredEnv.has(name)) errors.push(`${name} 在 src 中使用，但未在 src/env.d.ts 声明`)
  if (!documentedEnv.has(name)) errors.push(`${name} 在 src 中使用，但未在 .env.example 说明`)
}
for (const name of declaredEnv) if (!usedEnv.has(name)) warnings.push(`${name} 在 src/env.d.ts 声明，但 src 中没有任何使用`)

const DOC_FILES = ['README.md', 'AGENTS.md']
for (const entry of await readdir(path.join(root, 'docs'))) if (entry.endsWith('.md')) DOC_FILES.push(path.join('docs', entry))
for (const relative of DOC_FILES) {
  const file = path.join(root, relative)
  let text
  try { text = await readFile(file, 'utf8') } catch { errors.push(`${relative} 不存在`); continue }
  for (const match of text.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
    const target = match[1]
    if (/^(https?:|mailto:|#)/.test(target)) continue
    const clean = decodeURIComponent(target.split('#')[0].split('?')[0])
    if (!clean) continue
    try { await stat(path.resolve(path.dirname(file), clean)) } catch {
      errors.push(`${relative} 中的链接指向不存在的文件：${target}`)
    }
  }
}

for (const warning of warnings) console.warn(`warn  ${warning}`)
for (const error of errors) console.error(`error ${error}`)
if (errors.length > 0) {
  console.error(`\n文档检查失败：${errors.length} 个错误，${warnings.length} 个警告`)
  process.exit(1)
}
console.log(`文档检查通过：${usedEnv.size} 个环境变量，${DOC_FILES.length} 个文档`)
