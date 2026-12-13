import { describe, expect, it } from 'vitest'

import { computeParticleCount, createVectorFieldGrid, sampleVectorField } from './vectorField'

describe('vectorField', () => {
  it('returns finite velocities and stays approximately divergence-free', () => {
    const width = 1440
    const height = 900
    const eps = 1e-3

    const samples = [
      [320, 240],
      [720, 450],
      [1120, 680],
    ] as const

    for (const [x, y] of samples) {
      const center = sampleVectorField(x, y, width, height, 4.2)
      expect(Number.isFinite(center.vx)).toBe(true)
      expect(Number.isFinite(center.vy)).toBe(true)
      expect(Math.hypot(center.vx, center.vy)).toBeGreaterThan(0.05)

      const right = sampleVectorField(x + eps, y, width, height, 4.2)
      const left = sampleVectorField(x - eps, y, width, height, 4.2)
      const down = sampleVectorField(x, y + eps, width, height, 4.2)
      const up = sampleVectorField(x, y - eps, width, height, 4.2)

      const dvxDx = (right.vx - left.vx) / (2 * eps)
      const dvyDy = (down.vy - up.vy) / (2 * eps)
      expect(Math.abs(dvxDx + dvyDy)).toBeLessThan(1e-4)
    }
  })

  it('adds local tangential swirl near an active pointer and decays at distance', () => {
    const width = 1280
    const height = 800
    const base = sampleVectorField(680, 400, width, height, 1.5)
    const swirled = sampleVectorField(680, 400, width, height, 1.5, {
      x: 600,
      y: 400,
      strength: 1,
    })

    // 位于指针正右侧 (dx > 0, dy = 0) 时，旋涡扰动主要产生正向 vy。
    expect(Math.abs(swirled.vx - base.vx)).toBeLessThan(1e-6)
    expect(swirled.vy - base.vy).toBeGreaterThan(0.4)

    const farBase = sampleVectorField(20, 20, width, height, 1.5)
    const farSwirled = sampleVectorField(20, 20, width, height, 1.5, {
      x: 1100,
      y: 700,
      strength: 1,
    })
    expect(Math.hypot(farSwirled.vx - farBase.vx, farSwirled.vy - farBase.vy)).toBeLessThan(1e-6)
  })

  it('clamps particle count for small and ultra-wide viewports', () => {
    expect(computeParticleCount(375, 667)).toBe(120)
    expect(computeParticleCount(1920, 1080)).toBeGreaterThanOrEqual(350)
    expect(computeParticleCount(3840, 2160)).toBe(440)
  })

  it('approximates analytical field via bilinear grid lookup and overlays pointer swirl', () => {
    const width = 1440
    const height = 900
    const time = 3.7
    const grid = createVectorFieldGrid()
    grid.update(width, height, time, 28)

    const out = { vx: 0, vy: 0 }
    const points = [
      [180, 140],
      [720, 450],
      [1260, 760],
    ] as const

    for (const [x, y] of points) {
      const exact = sampleVectorField(x, y, width, height, time)
      grid.sampleInto(x, y, width, height, undefined, out)
      expect(Math.hypot(out.vx - exact.vx, out.vy - exact.vy)).toBeLessThan(0.05)
    }

    const baseOut = { vx: 0, vy: 0 }
    grid.sampleInto(680, 400, width, height, undefined, baseOut)
    grid.sampleInto(680, 400, width, height, { x: 600, y: 400, strength: 1 }, out)
    expect(Math.abs(out.vx - baseOut.vx)).toBeLessThan(1e-6)
    expect(out.vy - baseOut.vy).toBeGreaterThan(0.4)
  })
})
