import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { GLOBAL_MAX_FPS } from '@/framework/motionBudget'

const SRC_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)))

function collectCssFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      collectCssFiles(full, out)
    } else if (entry.name.endsWith('.css')) {
      out.push(full)
    }
  }
  return out
}

function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

function parseDurationSeconds(raw: string): number {
  if (raw.endsWith('ms')) return Number.parseFloat(raw) / 1000
  return Number.parseFloat(raw)
}

function readStepTokenCounts(graphiteCss: string): Map<string, number> {
  const tokens = new Map<string, number>()
  for (const match of graphiteCss.matchAll(/(--sn-[a-z0-9-]+)\s*:\s*steps\(\s*(\d+)/g)) {
    const name = match[1]
    const count = Number(match[2])
    if (name && Number.isFinite(count)) {
      tokens.set(name, count)
    }
  }
  return tokens
}

function resolveStepCount(declaration: string, stepTokens: Map<string, number>): number | null {
  const varMatch = declaration.match(/var\(\s*(--sn-[a-z0-9-]+)/)
  if (varMatch?.[1]) {
    const tokenSteps = stepTokens.get(varMatch[1])
    if (tokenSteps !== undefined) return tokenSteps
  }
  const directMatch = declaration.match(/steps\(\s*(\d+)/)
  if (directMatch?.[1]) return Number(directMatch[1])
  return null
}

function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i]
    if (ch === '(') depth += 1
    else if (ch === ')' && depth > 0) depth -= 1
    else if (ch === ',' && depth === 0) {
      parts.push(input.slice(start, i))
      start = i + 1
    }
  }
  parts.push(input.slice(start))
  return parts
}

describe('CSS motion & GPU performance policy', () => {
  const cssFiles = collectCssFiles(SRC_ROOT)
  const graphiteCss = stripCssComments(
    readFileSync(path.join(SRC_ROOT, 'styles/graphite.css'), 'utf8'),
  )
  const indexCss = stripCssComments(readFileSync(path.join(SRC_ROOT, 'styles/index.css'), 'utf8'))
  const stepTokens = readStepTokenCounts(graphiteCss)

  it('在全局 token 中声明 30 FPS 上限与失焦定格规则', () => {
    expect(graphiteCss).toMatch(new RegExp(`--sn-motion-fps\\s*:\\s*${GLOBAL_MAX_FPS}\\b`))
    expect(stepTokens.get('--sn-ease')).toBeDefined()
    expect(indexCss).toContain('html[data-motion-paused="true"]')
    expect(indexCss).toContain('animation-play-state: paused !important')
  })

  it('禁止任何样式使用 backdrop-filter，避免叠加动态背景触发实时 GPU 模糊重算', () => {
    for (const file of cssFiles) {
      const text = stripCssComments(readFileSync(file, 'utf8'))
      expect(text, `${path.relative(SRC_ROOT, file)} 不应使用 backdrop-filter`).not.toMatch(
        /(?:-webkit-)?backdrop-filter\s*:/,
      )
    }
  })

  it('全部 CSS animation 均以 steps() 离散步进且实际帧率不超过全局 30 FPS 上限', () => {
    for (const file of cssFiles) {
      const text = stripCssComments(readFileSync(file, 'utf8'))
      const rel = path.relative(SRC_ROOT, file)
      for (const match of text.matchAll(/\banimation\s*:\s*([^;{}]+);/g)) {
        const value = (match[1] ?? '').trim()
        if (!value || value === 'none') continue

        const durationMatch = value.match(/\b(\d+(?:\.\d+)?m?s)\b/)
        expect(durationMatch, `${rel} 动画缺少时长: ${value}`).not.toBeNull()
        const durationSec = parseDurationSeconds(durationMatch?.[1] ?? '1s')

        const steps = resolveStepCount(value, stepTokens)
        expect(steps, `${rel} 动画必须通过 steps() 或 --sn-step-* 限帧: ${value}`).not.toBeNull()

        // 多段关键帧（如 ring-dot-loader-pulse）的段步数在 @keyframes 内部单独约束，此处校验基础步数 ≤ 30 FPS。
        const effectiveFps = (steps ?? 0) / durationSec
        expect(
          effectiveFps,
          `${rel} 动画帧率 ${effectiveFps.toFixed(1)} FPS 超过 ${GLOBAL_MAX_FPS} FPS: ${value}`,
        ).toBeLessThanOrEqual(GLOBAL_MAX_FPS + 0.05)
      }
    }
  })

  it('全部 CSS transition 均通过 --sn-ease 或 steps() 限帧且不超过全局 30 FPS 上限', () => {
    for (const file of cssFiles) {
      const text = stripCssComments(readFileSync(file, 'utf8'))
      const rel = path.relative(SRC_ROOT, file)
      for (const match of text.matchAll(/\btransition\s*:\s*([^;{}]+);/g)) {
        const value = (match[1] ?? '').trim()
        if (!value || value === 'none') continue

        const segments = splitTopLevelCommas(value)
        for (const segment of segments) {
          const trimmed = segment.trim()
          const durationMatch = trimmed.match(/\b(\d+(?:\.\d+)?m?s)\b/)
          expect(durationMatch, `${rel} transition 缺少时长: ${trimmed}`).not.toBeNull()
          const durationSec = parseDurationSeconds(durationMatch?.[1] ?? '1s')
          const steps = resolveStepCount(trimmed, stepTokens)
          expect(
            steps,
            `${rel} transition 必须使用 --sn-ease 或 steps() 限帧: ${trimmed}`,
          ).not.toBeNull()

          const effectiveFps = (steps ?? 0) / durationSec
          expect(
            effectiveFps,
            `${rel} transition 帧率 ${effectiveFps.toFixed(1)} FPS 超过 ${GLOBAL_MAX_FPS} FPS: ${trimmed}`,
          ).toBeLessThanOrEqual(GLOBAL_MAX_FPS + 0.05)
        }
      }
    }
  })

  it('RingDotLoader 不再为 8 个圆点常驻声明 will-change 合成层', () => {
    const loaderCss = stripCssComments(
      readFileSync(path.join(SRC_ROOT, 'framework/RingDotLoader/RingDotLoader.css'), 'utf8'),
    )
    expect(loaderCss).not.toContain('will-change')
  })
})
