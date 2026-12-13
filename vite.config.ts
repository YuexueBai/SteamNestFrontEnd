import { createReadStream, statSync, type Stats } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'

import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv, type Plugin, type ProxyOptions } from 'vite'

const MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json',
}

/**
 * 把本地目录映射成静态路径（开发期用），与 Nginx 的 alias 行为一致；
 * 图片缺失时返回真正的 404，不回落到 SPA，组件才会走占位/远端回退链。
 */function serveLocalFile(
  request: IncomingMessage,
  response: ServerResponse,
  root: string,
  target: string,
): void {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.statusCode = 405
    response.end('Method Not Allowed')
    return
  }

  const allowed = target === root || target.startsWith(`${root}${path.sep}`)
  if (!allowed) {
    response.statusCode = 403
    response.end('Forbidden')
    return
  }

  let stat: Stats
  try {
    stat = statSync(target)
  } catch {
    response.statusCode = 404
    response.end('Not Found')
    return
  }
  if (!stat.isFile()) {
    response.statusCode = 404
    response.end('Not Found')
    return
  }

  response.setHeader(
    'Content-Type',
    MIME_TYPES[path.extname(target).toLowerCase()] ?? 'application/octet-stream',
  )
  response.setHeader('Content-Length', String(stat.size))
  response.setHeader('Cache-Control', 'no-cache')
  response.setHeader('X-Content-Type-Options', 'nosniff')

  if (request.method === 'HEAD') {
    response.statusCode = 200
    response.end()
    return
  }

  createReadStream(target)
    .on('error', () => {
      if (!response.headersSent) response.statusCode = 500
      response.end()
    })
    .pipe(response)
}

function decodeRelative(input: string | undefined): string | null {
  try {
    return decodeURIComponent((input ?? '/').split('?')[0])
      .replace(/^\/+/, '')
      .replace(/\\/g, '/')
  } catch {
    return null
  }
}

/**
 * 开发环境把 `/awards-media` 映射到 `.awards-media/current/`，
 * 把 `/avatars` 映射到 `avatars/`；构建期完全不参与。
 *
 * 需要验证真实 Nginx（缓存头、404）时，可改用 README 里的 proxy 方案。
 */
function awardsMediaDevPlugin(): Plugin {
  const mediaRoot = fileURLToPath(new URL('./.awards-media', import.meta.url))
  const currentDir = path.resolve(mediaRoot, 'current')
  const currentJson = path.resolve(mediaRoot, 'current.json')

  return {
    name: 'steamnest-local-media',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/awards-media', (request, response, _next) => {
        const relative = decodeRelative(request.url)
        if (relative === null) {
          response.statusCode = 400
          response.end('Bad Request')
          return
        }
        // 不回落到 SPA：图片必须真的 404，组件才会走占位/回退链。
        if (!relative) {
          response.statusCode = 404
          response.end('Not Found')
          return
        }
        if (relative === 'current.json') {
          serveLocalFile(request, response, mediaRoot, currentJson)
          return
        }
        serveLocalFile(request, response, currentDir, path.resolve(currentDir, relative))
      })

      const avatarRoot = fileURLToPath(new URL('./avatars', import.meta.url))
      server.middlewares.use('/avatars', (request, response, _next) => {
        const relative = decodeRelative(request.url)
        if (relative === null) {
          response.statusCode = 400
          response.end('Bad Request')
          return
        }
        if (!relative) {
          response.statusCode = 404
          response.end('Not Found')
          return
        }
        serveLocalFile(request, response, avatarRoot, path.resolve(avatarRoot, relative))
      })
    },
  }
}

/**
 * 本机开发配置优先级：进程环境变量（dev:joint 会设置）> `.env.local` / `.env` > 默认值。
 * 这样 `npm run dev` 也能通过 `.env.local` 改后端地址和前端端口，不必每次设环境变量。
 */
function readSetting(env: Record<string, string>, key: string): string | undefined {
  const fromProcess = process.env[key]?.trim()
  if (fromProcess) return fromProcess
  return env[key]?.trim() || undefined
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // 联调脚本 dev-joint.mjs 通过进程环境变量指向 Python 与 Rust 双后端；
  // 若仅显式设置 STEAMNEST_BACKEND_URL（如指向统一 Nginx :8080），则全部走该网关。
  const explicitBackendUrl = readSetting(env, 'STEAMNEST_BACKEND_URL')
  const apiTarget = (explicitBackendUrl ?? 'http://127.0.0.1:8000').replace(
    /\/+$/,
    '',
  )
  const explicitRustUrl = readSetting(env, 'STEAMNEST_RUST_URL')
  const isDefaultPythonTarget =
    !explicitBackendUrl ||
    apiTarget === 'http://127.0.0.1:8000' ||
    apiTarget === 'http://localhost:8000'
  const rustTarget = (
    explicitRustUrl ?? (isDefaultPythonTarget ? 'http://127.0.0.1:9200' : '')
  ).replace(/\/+$/, '')
  const port = Number(readSetting(env, 'STEAMNEST_FRONTEND_PORT'))
  const host = readSetting(env, 'STEAMNEST_FRONTEND_HOST')

  const proxy: Record<string, ProxyOptions> = {}
  if (rustTarget && rustTarget !== apiTarget) {
    // 与 Nginx 一致：仅 6 条公开只读商店浏览接口走 rust-core，quote/orders 等留在 Python。
    // 必须位于 `/steam` 之前，Vite 按键顺序匹配代理规则。
    proxy['^/steam/games(?:\\?.*)?$'] = {
      target: rustTarget,
      changeOrigin: true,
    }
    proxy['^/steam/games/(?:pricing|featured|resolve)(?:\\?.*)?$'] = {
      target: rustTarget,
      changeOrigin: true,
    }
    proxy['^/steam/games/[0-9]+(?:/options)?(?:\\?.*)?$'] = {
      target: rustTarget,
      changeOrigin: true,
    }
  }
  // 开发时同源调用 /auth/*、/steam/*、/payments/*、/features/*，与生产 Nginx 反代保持一致。
  proxy['/auth'] = { target: apiTarget, changeOrigin: true }
  proxy['/steam'] = { target: apiTarget, changeOrigin: true }
  proxy['/payments'] = { target: apiTarget, changeOrigin: true }
  proxy['/features'] = { target: apiTarget, changeOrigin: true }

  return {
    plugins: [vue(), awardsMediaDevPlugin()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      ...(host ? { host } : {}),
      ...(Number.isInteger(port) && port > 0 ? { port } : {}),
      proxy,
    },
  }
})
