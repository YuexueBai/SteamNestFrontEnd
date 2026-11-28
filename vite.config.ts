import { createReadStream, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'

import vue from '@vitejs/plugin-vue'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import { defineConfig, type Plugin } from 'vite'

const MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json',
}

/**
 * 开发环境把 `/awards-media` 映射到 `.awards-media/current/`，
 * 与 Nginx 的 alias 行为一致；构建期完全不参与。
 *
 * 需要验证真实 Nginx（缓存头、404）时，可改用 README 里的 proxy 方案。
 */
function awardsMediaDevPlugin(): Plugin {
  const mediaRoot = fileURLToPath(new URL('./.awards-media', import.meta.url))
  const currentDir = path.resolve(mediaRoot, 'current')
  const currentJson = path.resolve(mediaRoot, 'current.json')

  return {
    name: 'steamnest-awards-media',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/awards-media', (request, response, _next) => {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          response.statusCode = 405
          response.end('Method Not Allowed')
          return
        }

        let relative: string
        try {
          const raw = (request.url ?? '/').split('?')[0]
          relative = decodeURIComponent(raw).replace(/^\/+/, '')
        } catch {
          response.statusCode = 400
          response.end('Bad Request')
          return
        }

        if (!relative) {
          response.statusCode = 404
          response.end('Not Found')
          return
        }

        const target =
          relative === 'current.json' ? currentJson : path.resolve(currentDir, relative)
        const allowed =
          target === currentJson ||
          target === currentDir ||
          target.startsWith(`${currentDir}${path.sep}`)
        if (!allowed) {
          response.statusCode = 403
          response.end('Forbidden')
          return
        }

        let stat
        try {
          stat = statSync(target)
        } catch {
          // 不回落到 SPA：图片必须真的 404，组件才会走占位/回退链。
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
      })
    },
  }
}

export default defineConfig({
  plugins: [
    vue(),
    AutoImport({
      resolvers: [ElementPlusResolver()],
      dts: 'src/auto-imports.d.ts',
    }),
    Components({
      resolvers: [ElementPlusResolver()],
      dts: 'src/components.d.ts',
    }),
    awardsMediaDevPlugin(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    proxy: {
      // 开发时同源调用 /auth/*、/steam/*，与生产 Nginx 反代保持一致。
      '/auth': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
      '/steam': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
      // 公开功能开关，与生产同源反代一致。
      '/features': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
})
