import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { GLOBAL_MAX_FPS } from '@/framework/motionBudget'

const SRC_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const stripComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '')
const readCss = (file: string): string => stripComments(readFileSync(file, 'utf8'))

function collectCss(dir: string, files: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) collectCss(full, files)
    else if (entry.name.endsWith('.css')) files.push(full)
  }
  return files
}

function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let index = 0; index < input.length; index += 1) {
    if (input[index] === '(') depth += 1
    else if (input[index] === ')' && depth > 0) depth -= 1
    else if (input[index] === ',' && depth === 0) {
      parts.push(input.slice(start, index))
      start = index + 1
    }
  }
  parts.push(input.slice(start))
  return parts
}

const files = collectCss(SRC_ROOT)
const graphite = readCss(path.join(SRC_ROOT, 'styles/graphite.css'))
const indexCss = readCss(path.join(SRC_ROOT, 'styles/index.css'))
const stepTokens = new Map<string, number>()
for (const match of graphite.matchAll(/(--sn-[a-z0-9-]+)\s*:\s*steps\(\s*(\d+)/g)) {
  if (match[1] && match[2]) stepTokens.set(match[1], Number(match[2]))
}

function stepCount(declaration: string): number | null {
  const variable = declaration.match(/var\(\s*(--sn-[a-z0-9-]+)/)
  if (variable?.[1] && stepTokens.has(variable[1])) return stepTokens.get(variable[1]) ?? null
  const direct = declaration.match(/steps\(\s*(\d+)/)
  return direct?.[1] ? Number(direct[1]) : null
}

function effectiveFps(declaration: string): number {
  const duration = declaration.match(/\b(\d+(?:\.\d+)?m?s)\b/)?.[1]
  expect(duration, `missing duration: ${declaration}`).toBeDefined()
  const seconds = duration?.endsWith('ms') ? Number.parseFloat(duration) / 1000 : Number.parseFloat(duration ?? '1s')
  const steps = stepCount(declaration)
  expect(steps, `missing steps(): ${declaration}`).not.toBeNull()
  return (steps ?? 0) / seconds
}

describe('CSS motion and GPU policy', () => {
  it('declares the 30 FPS ceiling and global pause rule', () => {
    expect(graphite).toMatch(new RegExp(`--sn-motion-fps\\s*:\\s*${GLOBAL_MAX_FPS}\\b`))
    expect(stepTokens.has('--sn-ease')).toBe(true)
    expect(indexCss).toContain('html[data-motion-paused="true"]')
    expect(indexCss).toContain('animation-play-state: paused !important')
  })

  it('forbids backdrop-filter across all styles', () => {
    for (const file of files) {
      expect(readCss(file), path.relative(SRC_ROOT, file)).not.toMatch(/(?:-webkit-)?backdrop-filter\s*:/)
    }
  })

  it('keeps every CSS animation stepped and under the global FPS ceiling', () => {
    for (const file of files) {
      const css = readCss(file)
      for (const match of css.matchAll(/\banimation\s*:\s*([^;{}]+);/g)) {
        const value = (match[1] ?? '').trim()
        if (!value || value === 'none') continue
        expect(effectiveFps(value), `${path.relative(SRC_ROOT, file)}: ${value}`).toBeLessThanOrEqual(GLOBAL_MAX_FPS + 0.05)
      }
    }
  })

  it('keeps every transition stepped or token-eased and under the global FPS ceiling', () => {
    for (const file of files) {
      const css = readCss(file)
      for (const match of css.matchAll(/\btransition\s*:\s*([^;{}]+);/g)) {
        const value = (match[1] ?? '').trim()
        if (!value || value === 'none') continue
        for (const segment of splitTopLevelCommas(value)) {
          const declaration = segment.trim()
          expect(effectiveFps(declaration), `${path.relative(SRC_ROOT, file)}: ${declaration}`)
            .toBeLessThanOrEqual(GLOBAL_MAX_FPS + 0.05)
        }
      }
    }
  })

  it('does not keep permanent will-change layers on all eight loader dots', () => {
    expect(readCss(path.join(SRC_ROOT, 'framework/RingDotLoader/RingDotLoader.css'))).not.toContain('will-change')
  })
})
