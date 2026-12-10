/**
 * 文档与代码一致性检查：
 * 1. src 中使用的 VITE_* 必须在 env.d.ts 与 .env.example 中声明；
 * 2. env.d.ts 声明的 VITE_* 必须实际被使用（防残留）；
 * 3. README / docs 中的相对链接必须指向存在的文件。
 *
 * 用法：npm run docs:check
 */
import { readFile, readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const SOURCE_EXTENSIONS = new Set(['.ts', '.vue', '.css'])

const errors = []
const warnings = []

async function collectFiles(dir, result = []) {
  const entries = await readdir(dir, { withFileTypes: true })
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      await collectFiles(full, result)
    } else if (SOURCE_EXTENSIONS.has(path.extname(entry.name))) {
      result.push(full)
    }
  }
  return result
}

const usedEnv = new Set()
for (const file of await collectFiles(path.join(root, 'src'))) {
  const text = await readFile(file, 'utf8')
  for (const match of text.matchAll(/import\.meta\.env\.(VITE_[A-Z0-9_]+)/g)) {
    usedEnv.add(match[1])
  }
}

const envTypes = await readFile(path.join(root, 'src/env.d.ts'), 'utf8')
const declaredEnv = new Set(
  [...envTypes.matchAll(/readonly\s+(VITE_[A-Z0-9_]+)/g)].map((match) => match[1]),
)

const envExample = await readFile(path.join(root, '.env.example'), 'utf8')
const documentedEnv = new Set(
  [...envExample.matchAll(/^#?\s*(VITE_[A-Z0-9_]+)=/gm)].map((match) => match[1]),
)

for (const name of usedEnv) {
  if (!declaredEnv.has(name)) {
    errors.push(`${name} 在 src 中使用，但未在 src/env.d.ts 声明`)
  }
  if (!documentedEnv.has(name)) {
    errors.push(`${name} 在 src 中使用，但未在 .env.example 说明`)
  }
}

for (const name of declaredEnv) {
  if (!usedEnv.has(name)) {
    warnings.push(`${name} 在 src/env.d.ts 声明，但 src 中没有任何使用`)
  }
}

const DOC_FILES = ['README.md', 'AGENTS.md']
const docsDir = path.join(root, 'docs')
for (const entry of await readdir(docsDir)) {
  if (entry.endsWith('.md')) DOC_FILES.push(path.join('docs', entry))
}

const linkPattern = /\[[^\]]*\]\(([^)\s]+)\)/g
for (const relative of DOC_FILES) {
  const file = path.join(root, relative)
  let text
  try {
    text = await readFile(file, 'utf8')
  } catch {
    errors.push(`${relative} 不存在`)
    continue
  }
  for (const match of text.matchAll(linkPattern)) {
    const target = match[1]
    if (/^(https?:|mailto:|#)/.test(target)) continue
    const clean = decodeURIComponent(target.split('#')[0].split('?')[0])
    if (!clean) continue
    const resolved = path.resolve(path.dirname(file), clean)
    try {
      await stat(resolved)
    } catch {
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
