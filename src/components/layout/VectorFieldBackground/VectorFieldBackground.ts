import { onBeforeUnmount, onMounted, type Ref } from 'vue'

import {
  computeParticleCount,
  type PointerFieldInput,
  sampleVectorField,
} from '@/utils/vectorField'

const TRAIL_LENGTH = 11
const MAX_DPR = 2
const BASE_SPEED_PX_PER_SEC = 44
const MARGIN_PX = 28

interface PaletteColors {
  tail: readonly [number, number, number]
  mid: readonly [number, number, number]
  head: readonly [number, number, number]
}

// 还原参考图星空蓝白基调 + 极淡紫粉流光点缀
const PALETTES: readonly PaletteColors[] = [
  {
    tail: [38, 86, 214],
    mid: [104, 174, 255],
    head: [228, 244, 255],
  },
  {
    tail: [26, 62, 176],
    mid: [76, 138, 246],
    head: [188, 226, 255],
  },
  {
    tail: [108, 64, 188],
    mid: [178, 108, 228],
    head: [244, 198, 240],
  },
] as const

interface StreamParticle {
  trailX: Float32Array
  trailY: Float32Array
  trailCount: number
  age: number
  maxAge: number
  speedScale: number
  lineWidth: number
  brightness: number
  paletteIndex: number
}

function pickPaletteIndex(): number {
  const r = Math.random()
  if (r < 0.56) return 0
  if (r < 0.86) return 1
  return 2
}

function createParticle(width: number, height: number, randomizeAge: boolean): StreamParticle {
  const particle: StreamParticle = {
    trailX: new Float32Array(TRAIL_LENGTH),
    trailY: new Float32Array(TRAIL_LENGTH),
    trailCount: 0,
    age: 0,
    maxAge: 3.6 + Math.random() * 4.4,
    speedScale: 0.72 + Math.random() * 0.68,
    lineWidth: 0.85 + Math.random() * 0.9,
    brightness: 0.65 + Math.random() * 0.35,
    paletteIndex: pickPaletteIndex(),
  }
  resetParticle(particle, width, height, randomizeAge)
  return particle
}

function resetParticle(
  particle: StreamParticle,
  width: number,
  height: number,
  randomizeAge: boolean,
): void {
  const x = Math.random() * (width + MARGIN_PX * 2) - MARGIN_PX
  const y = Math.random() * (height + MARGIN_PX * 2) - MARGIN_PX
  particle.trailX[0] = x
  particle.trailY[0] = y
  particle.trailCount = 1
  particle.maxAge = 3.6 + Math.random() * 4.4
  particle.age = randomizeAge ? Math.random() * particle.maxAge * 0.75 : 0
  particle.speedScale = 0.72 + Math.random() * 0.68
  particle.lineWidth = 0.85 + Math.random() * 0.9
  particle.brightness = 0.65 + Math.random() * 0.35
  particle.paletteIndex = pickPaletteIndex()
}

function stepParticle(
  particle: StreamParticle,
  dt: number,
  width: number,
  height: number,
  timeSeconds: number,
  pointer: PointerFieldInput,
): void {
  const headX = particle.trailX[0] ?? 0
  const headY = particle.trailY[0] ?? 0

  // 中点法 (RK2) 积分，确保流光紧贴旋涡曲率，不向外甩飞。
  const k1 = sampleVectorField(headX, headY, width, height, timeSeconds, pointer)
  const stepScale = BASE_SPEED_PX_PER_SEC * particle.speedScale * dt
  const midX = headX + k1.vx * stepScale * 0.5
  const midY = headY + k1.vy * stepScale * 0.5
  const k2 = sampleVectorField(midX, midY, width, height, timeSeconds, pointer)

  const nextX = headX + k2.vx * stepScale
  const nextY = headY + k2.vy * stepScale
  particle.age += dt

  const outOfBounds =
    nextX < -MARGIN_PX ||
    nextX > width + MARGIN_PX ||
    nextY < -MARGIN_PX ||
    nextY > height + MARGIN_PX

  if (outOfBounds || particle.age >= particle.maxAge) {
    resetParticle(particle, width, height, false)
    return
  }

  const nextCount = Math.min(particle.trailCount + 1, TRAIL_LENGTH)
  for (let i = nextCount - 1; i > 0; i -= 1) {
    particle.trailX[i] = particle.trailX[i - 1] ?? nextX
    particle.trailY[i] = particle.trailY[i - 1] ?? nextY
  }
  particle.trailX[0] = nextX
  particle.trailY[0] = nextY
  particle.trailCount = nextCount
}

function drawPolylineSegment(
  ctx: CanvasRenderingContext2D,
  xs: Float32Array,
  ys: Float32Array,
  fromIndex: number,
  toIndex: number,
): void {
  ctx.beginPath()
  ctx.moveTo(xs[fromIndex] ?? 0, ys[fromIndex] ?? 0)
  for (let i = fromIndex + 1; i <= toIndex; i += 1) {
    ctx.lineTo(xs[i] ?? 0, ys[i] ?? 0)
  }
  ctx.stroke()
}

function renderParticles(
  ctx: CanvasRenderingContext2D,
  particles: readonly StreamParticle[],
  width: number,
  height: number,
): void {
  ctx.clearRect(0, 0, width, height)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  for (let i = 0; i < particles.length; i += 1) {
    const p = particles[i]
    if (!p || p.trailCount < 2) continue

    // 生命周期平滑淡入淡出，避免粒子凭空闪烁。
    const lifeRatio = Math.min(1, Math.max(0, p.age / p.maxAge))
    const lifeFade = Math.sin(Math.PI * lifeRatio)
    const alpha = lifeFade * p.brightness
    if (alpha < 0.02) continue

    const palette = PALETTES[p.paletteIndex] ?? PALETTES[0]
    if (!palette) continue

    const lastIdx = p.trailCount - 1
    const headEnd = Math.min(2, lastIdx)
    const midEnd = Math.min(Math.max(headEnd + 2, Math.floor(lastIdx * 0.62)), lastIdx)

    // 1. 深蓝/紫尾迹
    if (lastIdx > midEnd) {
      const [r, g, b] = palette.tail
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${(alpha * 0.22).toFixed(3)})`
      ctx.lineWidth = p.lineWidth * 0.85
      drawPolylineSegment(ctx, p.trailX, p.trailY, midEnd, lastIdx)
    }

    // 2. 钴蓝/淡紫中段
    if (midEnd > headEnd) {
      const [r, g, b] = palette.mid
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${(alpha * 0.5).toFixed(3)})`
      ctx.lineWidth = p.lineWidth
      drawPolylineSegment(ctx, p.trailX, p.trailY, headEnd, midEnd)
    }

    // 3. 冰白高亮流光头
    const [hr, hg, hb] = palette.head
    ctx.strokeStyle = `rgba(${hr}, ${hg}, ${hb}, ${(alpha * 0.84).toFixed(3)})`
    ctx.lineWidth = p.lineWidth * 1.15
    drawPolylineSegment(ctx, p.trailX, p.trailY, 0, headEnd)
  }
}

/**
 * 2D 向量场星空流光背景：
 * - 无散度流场驱动，粒子呈星河与旋涡形态流动
 * - 鼠标移动时局部产生柔和旋涡扰动
 * - 自动遵循 prefers-reduced-motion 与页面隐藏暂停
 */
export function useVectorFieldBackground(canvasRef: Ref<HTMLCanvasElement | null>) {
  let rafId: number | null = null
  let particles: StreamParticle[] = []
  let viewportWidth = 0
  let viewportHeight = 0
  let simTime = 0
  let lastFrameMs = 0
  let prefersReducedMotion = false

  const pointer: PointerFieldInput = { x: 0, y: 0, strength: 0 }
  let pointerTargetStrength = 0

  function getContext(): CanvasRenderingContext2D | null {
    return canvasRef.value?.getContext('2d') ?? null
  }

  function prewarmParticles(): void {
    const idlePointer: PointerFieldInput = { x: 0, y: 0, strength: 0 }
    for (let step = 0; step < TRAIL_LENGTH - 1; step += 1) {
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i]
        if (p) {
          stepParticle(p, 0.035, viewportWidth, viewportHeight, simTime, idlePointer)
        }
      }
    }
  }

  function resizeCanvas(): void {
    const canvas = canvasRef.value
    if (!canvas) return
    const width = window.innerWidth
    const height = window.innerHeight
    if (width <= 0 || height <= 0) return

    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR)
    viewportWidth = width
    viewportHeight = height
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)

    const ctx = getContext()
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const targetCount = computeParticleCount(width, height)
    particles = Array.from({ length: targetCount }, () =>
      createParticle(width, height, true),
    )
    prewarmParticles()

    if (prefersReducedMotion) {
      renderParticles(ctx, particles, viewportWidth, viewportHeight)
    }
  }

  function stopLoop(): void {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId)
      rafId = null
    }
  }

  function tick(nowMs: number): void {
    rafId = null
    if (prefersReducedMotion || document.hidden) return

    const ctx = getContext()
    if (!ctx) return

    const rawDt = lastFrameMs > 0 ? (nowMs - lastFrameMs) / 1000 : 1 / 60
    lastFrameMs = nowMs
    const dt = Math.min(rawDt, 0.05)
    simTime += dt

    // 鼠标扰动平滑淡入淡出，避免进出窗口时流场突跳。
    const blend = Math.min(1, dt * 4.5)
    pointer.strength += (pointerTargetStrength - pointer.strength) * blend

    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i]
      if (p) {
        stepParticle(p, dt, viewportWidth, viewportHeight, simTime, pointer)
      }
    }

    renderParticles(ctx, particles, viewportWidth, viewportHeight)
    rafId = window.requestAnimationFrame(tick)
  }

  function startLoop(): void {
    if (prefersReducedMotion || document.hidden || rafId !== null) return
    lastFrameMs = 0
    rafId = window.requestAnimationFrame(tick)
  }

  function handlePointerMove(event: PointerEvent): void {
    pointer.x = event.clientX
    pointer.y = event.clientY
    pointerTargetStrength = 1
  }

  function handlePointerLeave(): void {
    pointerTargetStrength = 0
  }

  function handleVisibilityChange(): void {
    if (document.hidden) {
      stopLoop()
    } else {
      startLoop()
    }
  }

  let motionQuery: MediaQueryList | null = null

  function handleMotionChange(event: MediaQueryListEvent): void {
    prefersReducedMotion = event.matches
    if (prefersReducedMotion) {
      stopLoop()
      const ctx = getContext()
      if (ctx) {
        renderParticles(ctx, particles, viewportWidth, viewportHeight)
      }
    } else {
      startLoop()
    }
  }

  onMounted(() => {
    motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    prefersReducedMotion = motionQuery.matches
    motionQuery.addEventListener('change', handleMotionChange)

    resizeCanvas()
    window.addEventListener('resize', resizeCanvas, { passive: true })
    window.addEventListener('pointermove', handlePointerMove, { passive: true })
    window.addEventListener('pointerleave', handlePointerLeave, { passive: true })
    window.addEventListener('blur', handlePointerLeave, { passive: true })
    document.addEventListener('visibilitychange', handleVisibilityChange)

    startLoop()
  })

  onBeforeUnmount(() => {
    stopLoop()
    motionQuery?.removeEventListener('change', handleMotionChange)
    window.removeEventListener('resize', resizeCanvas)
    window.removeEventListener('pointermove', handlePointerMove)
    window.removeEventListener('pointerleave', handlePointerLeave)
    window.removeEventListener('blur', handlePointerLeave)
    document.removeEventListener('visibilitychange', handleVisibilityChange)
  })
}
