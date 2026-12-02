#!/usr/bin/env node
/**
 * SteamNest 联调一键启动：同时拉起后端 uvicorn 与前端 Vite。
 *
 * 用法：
 *   npm run dev:joint
 *   node scripts/dev-joint.mjs --skip-backend   # 后端已在别处运行
 *
 * 可用环境变量：
 *   STEAMNEST_BACKEND_DIR   后端目录（含 app/main.py），默认 ../SteamNest/backend
 *   STEAMNEST_PYTHON        后端 Python 解释器，默认 <backend>/.venv 下的 python
 *   STEAMNEST_BACKEND_PORT  后端端口，默认 8000
 *   STEAMNEST_FRONTEND_PORT 前端端口，默认 5173
 *   STEAMNEST_BACKEND_URL   前端代理目标，默认 http://127.0.0.1:<后端端口>
 *   AVATAR_STORAGE_DIR      后端头像缓存目录，默认 <前端仓库>/avatars
 *
 * 说明：后端 8000 的 / 是旧版静态页；联调请打开前端地址。
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = new Set(process.argv.slice(2))
const skipBackend = args.has('--skip-backend')
const skipFrontend = args.has('--skip-frontend')

const backendPort = Number(process.env.STEAMNEST_BACKEND_PORT ?? 8000)
const frontendPort = Number(process.env.STEAMNEST_FRONTEND_PORT ?? 5173)
const backendDir = path.resolve(
  process.env.STEAMNEST_BACKEND_DIR ?? path.join(root, '..', 'SteamNest', 'backend'),
)
const backendUrl = (
  process.env.STEAMNEST_BACKEND_URL ?? `http://127.0.0.1:${backendPort}`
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

function resolvePython() {
  if (process.env.STEAMNEST_PYTHON) return process.env.STEAMNEST_PYTHON
  const venv =
    process.platform === 'win32'
      ? path.join(backendDir, '..', '.venv', 'Scripts', 'python.exe')
      : path.join(backendDir, '..', '.venv', 'bin', 'python')
  return existsSync(venv) ? venv : 'python'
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
    // uvicorn --reload 会再派生一个子进程，按进程树结束。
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
    console.log('… 已跳过后端启动（--skip-backend）')
    return
  }
  if (await isPortOpen('127.0.0.1', backendPort)) {
    console.log(`… 后端端口 ${backendPort} 已被占用，跳过启动`)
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
  console.log(`… 启动后端  ${python} -m uvicorn app.main:app --port ${backendPort}`)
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
    { cwd: backendDir, env: { ...process.env, ...backendAvatarEnv() } },
  )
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
      env: { ...process.env, STEAMNEST_BACKEND_URL: backendUrl },
    },
  )
}

async function main() {
  console.log('SteamNest 联调启动')
  console.log(`  后端目录  ${backendDir}`)
  console.log(`  代理目标  ${backendUrl}`)
  console.log('')

  await startBackend()
  await startFrontend()

  if (children.size === 0) {
    console.log('\n没有需要启动的进程（端口已占用或被跳过）。')
    console.log(`前端  ${frontendUrl}/#/`)
    console.log(`后端  ${backendUrl}`)
    return
  }

  const [backendReady, frontendReady] = await Promise.all([
    children.has('backend')
      ? waitFor(`${backendUrl}/health`, 60_000)
      : Promise.resolve(true),
    children.has('frontend')
      ? waitFor(`${frontendUrl}/`, 40_000)
      : Promise.resolve(true),
  ])

  console.log('')
  console.log('──────────────── 联调地址 ────────────────')
  console.log(`前端  ${frontendUrl}/#/        ${frontendReady ? '就绪' : '未就绪'}`)
  console.log(
    `后端  ${backendUrl}  /docs    ${backendReady ? '就绪' : '未就绪'}`,
  )
  console.log(`接口开关 ${backendUrl}/features`)
  console.log('注意：后端 8000 的 / 是旧版静态页，联调请使用前端地址。')
  console.log('按 Ctrl+C 结束前后端。')
  console.log('──────────────────────────────────────────')
}

main().catch((error) => {
  console.error(error)
  shutdown(1)
})
