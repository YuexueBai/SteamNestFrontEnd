#!/usr/bin/env node
/**
 * SteamNest 联调一键启动：同时拉起 Python 后端、Rust 商店读核心与前端 Vite。
 *
 * 用法：
 *   npm run dev:joint
 *   node scripts/dev-joint.mjs --skip-backend   # Python 后端已在别处运行
 *   node scripts/dev-joint.mjs --skip-rust      # Rust 商店服务已在别处运行
 *
 * 可用环境变量：
 *   STEAMNEST_BACKEND_DIR   Python 后端目录（含 app/main.py），默认 ../SteamNest/backend
 *   STEAMNEST_RUST_DIR      Rust 商店核心目录（含 Cargo.toml），默认 ../SteamNest/rust
 *   STEAMNEST_PYTHON        后端 Python 解释器，默认 <backend>/.venv 下的 python
 *   STEAMNEST_BACKEND_PORT  Python 端口，默认 8000
 *   STEAMNEST_RUST_PORT     Rust 端口，默认 9200
 *   STEAMNEST_FRONTEND_PORT 前端端口，默认 5173
 *   STEAMNEST_BACKEND_URL   Python 代理目标，默认 http://127.0.0.1:<后端端口>
 *   STEAMNEST_RUST_URL      Rust 代理目标，默认 http://127.0.0.1:<Rust 端口>
 *   AVATAR_STORAGE_DIR      后端头像缓存目录，默认 <前端仓库>/avatars
 *
 * 说明：后端 8000 的 / 是管理后台静态页；联调请打开前端地址。
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = new Set(process.argv.slice(2))
const skipBackend = args.has('--skip-backend')
const skipRust = args.has('--skip-rust')
const skipFrontend = args.has('--skip-frontend')

const backendPort = Number(process.env.STEAMNEST_BACKEND_PORT ?? 8000)
const rustPort = Number(process.env.STEAMNEST_RUST_PORT ?? 9200)
const frontendPort = Number(process.env.STEAMNEST_FRONTEND_PORT ?? 5173)
const backendDir = path.resolve(
  process.env.STEAMNEST_BACKEND_DIR ?? path.join(root, '..', 'SteamNest', 'backend'),
)
const rustDir = path.resolve(
  process.env.STEAMNEST_RUST_DIR ?? path.join(backendDir, '..', 'rust'),
)
const backendUrl = (
  process.env.STEAMNEST_BACKEND_URL ?? `http://127.0.0.1:${backendPort}`
).replace(/\/+$/, '')
const rustUrl = (
  process.env.STEAMNEST_RUST_URL ?? `http://127.0.0.1:${rustPort}`
).replace(/\/+$/, '')
const frontendUrl = `http://127.0.0.1:${frontendPort}`

const children = new Map()
let shuttingDown = false

function log(tag, chunk) {
  const prefix = tag ? `[${tag}] ` : ''
  for (const line of chunk.toString().split(/\r?\n/)) {
    if (line.trim()) process.stdout.write(`${prefix}${line}\n`)
  }
}

function isPortOpen(host, port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port })
    const done = (open) => {
      socket.destroy()
      resolve(open)
    }
    socket.setTimeout(600)
    socket.once('connect', () => done(true))
    socket.once('timeout', () => done(false))
    socket.once('error', () => done(false))
  })
}

async function waitFor(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2000) })
      if (response.ok) return true
    } catch {
      // 服务还没起来，继续等。
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  return false
}

function venvPython(venvDir) {
  return process.platform === 'win32'
    ? path.join(venvDir, 'Scripts', 'python.exe')
    : path.join(venvDir, 'bin', 'python')
}

/**
 * 依次尝试：环境变量 → <backend>/.venv（当前仓库布局）→ <backend>/../.venv（旧布局），
 * 最后才回退到 PATH 里的 python3 / python。
 */
function resolvePython() {
  if (process.env.STEAMNEST_PYTHON) return process.env.STEAMNEST_PYTHON
  const candidates = [
    path.join(backendDir, '.venv'),
    path.join(backendDir, '..', '.venv'),
  ].map(venvPython)
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  return process.platform === 'win32' ? 'python' : 'python3'
}

/** 启动前确认解释器真的装了后端依赖，避免只看到 uvicorn 的报错堆栈。 */
function hasUvicorn(python) {
  const result = spawnSync(python, ['-c', 'import uvicorn'], {
    cwd: backendDir,
    stdio: 'ignore',
    windowsHide: true,
    timeout: 10_000,
  })
  return result.status === 0
}

/** Windows GNU 工具链在 PowerShell 环境下可能需要把 self-contained 与 Git mingw64 拼进 PATH。 */
function rustCargoEnv() {
  const env = { ...process.env }
  if (process.platform !== 'win32') return env
  const extras = [
    path.join(
      os.homedir(),
      '.rustup',
      'toolchains',
      'stable-x86_64-pc-windows-gnu',
      'lib',
      'rustlib',
      'x86_64-pc-windows-gnu',
      'bin',
      'self-contained',
    ),
    'E:\\Git\\mingw64\\bin',
    'C:\\Program Files\\Git\\mingw64\\bin',
  ].filter((dir) => existsSync(dir))
  if (extras.length > 0) {
    env.PATH = `${extras.join(path.delimiter)}${path.delimiter}${env.PATH ?? ''}`
  }
  return env
}

/** Vite 8 要求 Node ^20.19.0 || >=22.12.0。 */
function checkNodeVersion() {
  const [major, minor] = process.versions.node.split('.').map(Number)
  const ok = (major === 20 && minor >= 19) || major > 22 || (major === 22 && minor >= 12)
  if (!ok) {
    console.warn(
      `! 当前 Node ${process.versions.node} 低于 Vite 8 要求的 20.19+ / 22.12+，前端可能无法启动。`,
    )
  }
  return ok
}

function spawnChild(tag, command, commandArgs, options) {
  const child = spawn(command, commandArgs, {
    ...options,
    stdio: ['ignore', 'pipe', 'pipe'],
    // 调用方传入的 env（如后端 AVATAR_STORAGE_DIR、前端代理目标）必须保留。
    env: { ...process.env, ...(options.env ?? {}) },
    windowsHide: false,
  })
  child.stdout.on('data', (chunk) => log(tag, chunk))
  child.stderr.on('data', (chunk) => log(tag, chunk))
  child.on('error', (error) => {
    console.error(`[${tag}] 启动失败：${error.message}`)
  })
  child.on('exit', (code, signal) => {
    if (shuttingDown) return
    log(tag, `已退出（code=${code ?? '-'}${signal ? `, signal=${signal}` : ''}）`)
    children.delete(tag)
    if (children.size === 0) process.exit(code ?? 1)
  })
  children.set(tag, child)
  return child
}

function killChild(child) {
  if (!child || child.exitCode !== null || child.killed) return
  if (process.platform === 'win32') {
    // uvicorn --reload / cargo 会派生子进程，按进程树结束。
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    })
  } else {
    child.kill('SIGTERM')
  }
}

function shutdown(code = 0) {
  if (shuttingDown) return
  shuttingDown = true
  for (const child of children.values()) killChild(child)
  children.clear()
  process.exitCode = code
  setTimeout(() => process.exit(code), 500)
}

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

async function startBackend() {
  if (skipBackend) {
    console.log('… 已跳过 Python 后端启动（--skip-backend）')
    return
  }
  if (await isPortOpen('127.0.0.1', backendPort)) {
    console.log(`… Python 后端端口 ${backendPort} 已被占用，跳过启动`)
    return
  }
  if (!existsSync(path.join(backendDir, 'app', 'main.py'))) {
    console.error(
      `! 找不到后端：${backendDir}\n` +
        '  请设置 STEAMNEST_BACKEND_DIR 指向包含 app/main.py 的目录。',
    )
    return
  }

  const python = resolvePython()
  if (!hasUvicorn(python)) {
    console.error(
      `! 解释器无法导入 uvicorn：${python}\n` +
        '  请使用后端虚拟环境，或先安装依赖：\n' +
        `    "${python}" -m pip install -r requirements.txt\n` +
        '  也可用 STEAMNEST_PYTHON 指定解释器路径。',
    )
    return
  }
  console.log(`… 后端解释器  ${python}`)
  console.log(`… 启动 Python  ${python} -m uvicorn app.main:app --port ${backendPort}`)
  spawnChild(
    'backend',
    python,
    [
      '-m',
      'uvicorn',
      'app.main:app',
      '--host',
      '127.0.0.1',
      '--port',
      String(backendPort),
      '--reload',
    ],
    {
      cwd: backendDir,
      env: {
        ...process.env,
        ...backendAvatarEnv(),
        RUST_INTERNAL_BASE: process.env.RUST_INTERNAL_BASE || rustUrl,
      },
    },
  )
}

async function startRustCore() {
  if (skipRust) {
    console.log('… 已跳过 Rust 商店核心启动（--skip-rust）')
    return
  }
  if (await isPortOpen('127.0.0.1', rustPort)) {
    console.log(`… Rust 端口 ${rustPort} 已被占用，跳过启动`)
    return
  }
  const cargoToml = path.join(rustDir, 'Cargo.toml')
  if (!existsSync(cargoToml)) {
    console.error(
      `! 找不到 Rust 商店核心：${rustDir}\n` +
        '  请设置 STEAMNEST_RUST_DIR 指向包含 Cargo.toml 的目录。',
    )
    return
  }

  const rustEnv = {
    ...rustCargoEnv(),
    RUST_HOST: '127.0.0.1',
    RUST_PORT: String(rustPort),
    POLICY_BASE: process.env.POLICY_BASE || backendUrl,
  }
  const binName =
    process.platform === 'win32'
      ? 'steamnest-rust-core.exe'
      : 'steamnest-rust-core'
  const releaseBin = path.join(rustDir, 'target', 'release', binName)
  if (existsSync(releaseBin)) {
    console.log(`… 启动 Rust   ${releaseBin} (:${rustPort})`)
    spawnChild('rust-core', releaseBin, [], { cwd: rustDir, env: rustEnv })
    return
  }

  console.log(`… 编译并启动 Rust  cargo run --release (:${rustPort})`)
  spawnChild('rust-core', 'cargo', ['run', '--release', '--locked'], {
    cwd: rustDir,
    env: rustEnv,
  })
}

/** 联调时后端的头像缓存直接写前端仓库的 `avatars/`，Vite 会托管同一目录。 */
function backendAvatarEnv() {
  return {
    AVATAR_STORAGE_DIR: process.env.AVATAR_STORAGE_DIR || path.join(root, 'avatars'),
    AVATAR_PUBLIC_BASE: process.env.AVATAR_PUBLIC_BASE || '/avatars',
  }
}

async function startFrontend() {
  if (skipFrontend) {
    console.log('… 已跳过前端启动（--skip-frontend）')
    return
  }
  if (await isPortOpen('127.0.0.1', frontendPort)) {
    console.log(`… 前端端口 ${frontendPort} 已被占用，跳过启动`)
    return
  }
  const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js')
  if (!existsSync(viteBin)) {
    console.error('! 未安装依赖，请先运行 npm install。')
    return
  }
  console.log(`… 启动前端  vite --host 127.0.0.1 --port ${frontendPort}`)
  spawnChild(
    'frontend',
    process.execPath,
    [viteBin, '--host', '127.0.0.1', '--port', String(frontendPort), '--strictPort'],
    {
      cwd: root,
      env: {
        ...process.env,
        STEAMNEST_BACKEND_URL: backendUrl,
        STEAMNEST_RUST_URL: rustUrl,
      },
    },
  )
}

async function main() {
  console.log('SteamNest 联调启动（Python + Rust + Vite）')
  console.log(`  Python 目录  ${backendDir}`)
  console.log(`  Rust 目录    ${rustDir}`)
  console.log(`  Python 地址  ${backendUrl}`)
  console.log(`  Rust 地址    ${rustUrl}`)
  checkNodeVersion()
  console.log('')

  await startBackend()
  await startRustCore()
  await startFrontend()

  if (children.size === 0) {
    console.log('\n没有可启动的进程（端口已占用、被跳过或依赖缺失，原因见上方提示）。')
    console.log(`前端  ${frontendUrl}/`)
    console.log(`Python ${backendUrl}`)
    console.log(`Rust   ${rustUrl}`)
    return
  }

  const [backendReady, rustReady, frontendReady] = await Promise.all([
    children.has('backend')
      ? waitFor(`${backendUrl}/health`, 60_000)
      : Promise.resolve(true),
    children.has('rust-core')
      ? waitFor(`${rustUrl}/health`, 120_000)
      : Promise.resolve(true),
    children.has('frontend')
      ? waitFor(`${frontendUrl}/`, 40_000)
      : Promise.resolve(true),
  ])

  console.log('')
  console.log('──────────────── 联调地址 ────────────────')
  console.log(`前端    ${frontendUrl}/          ${frontendReady ? '就绪' : '未就绪'}`)
  console.log(`Python  ${backendUrl}  /docs    ${backendReady ? '就绪' : '未就绪'}`)
  console.log(`Rust    ${rustUrl}  /health     ${rustReady ? '就绪' : '未就绪'}`)
  console.log(`接口开关 ${backendUrl}/features`)
  console.log('注意：后端 8000 的 / 是管理后台静态页，联调请使用前端地址。')
  console.log('按 Ctrl+C 结束全部进程。')
  console.log('──────────────────────────────────────────')
}

main().catch((error) => {
  console.error(error)
  shutdown(1)
})
