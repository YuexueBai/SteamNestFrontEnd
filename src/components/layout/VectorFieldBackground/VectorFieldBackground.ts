import { onBeforeUnmount, onMounted, type Ref } from 'vue'

import {
  GLOBAL_MAX_FPS,
  type MotionBudgetState,
  subscribeMotionState,
} from '@/framework/motionBudget'
import {
  computeParticleCount,
  createVectorFieldGrid,
  type FieldVector,
  type PointerFieldInput,
} from '@/utils/vectorField'

// 2 的幂次便于环形缓冲位掩码索引；30 FPS 下 8 点 ≈ 0.23s 尾迹，与原 60 FPS 11 点视觉等长。
const TRAIL_LENGTH = 8
const TRAIL_MASK = TRAIL_LENGTH - 1
const MAX_CANVAS_PIXELS = 1920 * 1080
const BASE_SPEED_PX_PER_SEC = 44
const MARGIN_PX = 28
const GRID_UPDATE_EVERY_N_FRAMES = 3
const RESIZE_DEBOUNCE_MS = 150
const IDLE_DOWNSHIFT_MS = 30_000
const IDLE_FPS = 15
const LOW_POWER_FPS = 24
const FIXED_SIM_STEP_SEC = 1 / GLOBAL_MAX_FPS

// 与 graphite.css --sn-bg 一致：不透明 Canvas 跳过浏览器整屏 Alpha 混合。
const BACKGROUND_FILL = '#141415'
// 预乘原 CSS opacity: 0.76，视觉明度一致同时移除图层透明度合成开销。
const AMBIENT_ALPHA_SCALE = 0.76

interface PaletteColors {
  tail: readonly [number, number, number]
  mid: readonly [number, number, number]
  head: readonly [number, number, number]
}

// 星空蓝白基调 + 极淡紫粉流光点缀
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

const ALPHA_BUCKETS = 4
const ALPHA_LEVELS: readonly number[] = [0.22, 0.46, 0.72, 0.94] as const
const TOTAL_BUCKETS = PALETTES.length * ALPHA_BUCKETS

const TAIL_STYLES: string[] = []
const MID_STYLES: string[] = []
const HEAD_STYLES: string[] = []

for (let p = 0; p < PALETTES.length; p += 1) {
  const palette = PALETTES[p]
  if (!palette) continue
  const [tr, tg, tb] = palette.tail
  const [mr, mg, mb] = palette.mid
  const [hr, hg, hb] = palette.head
  for (let a = 0; a < ALPHA_BUCKETS; a += 1) {
    const level = ALPHA_LEVELS[a] ?? 0.5
    TAIL_STYLES.push(`rgba(${tr}, ${tg}, ${tb}, ${(level * 0.22 * AMBIENT_ALPHA_SCALE).toFixed(3)})`)
    MID_STYLES.push(`rgba(${mr}, ${mg}, ${mb}, ${(level * 0.5 * AMBIENT_ALPHA_SCALE).toFixed(3)})`)
    HEAD_STYLES.push(`rgba(${hr}, ${hg}, ${hb}, ${(level * 0.84 * AMBIENT_ALPHA_SCALE).toFixed(3)})`)
  }
}

interface ParticlePool {
  count: number
  trailX: Float32Array
  trailY: Float32Array
  headPos: Uint8Array
  trailCount: Uint8Array
  age: Float32Array
  maxAge: Float32Array
  speedScale: Float32Array
  brightness: Float32Array
  paletteIndex: Uint8Array
  bucketLists: Uint16Array[]
  bucketCounts: Uint16Array
}

function pickPaletteIndex(): number {
  const r = Math.random()
  if (r < 0.56) return 0
  if (r < 0.86) return 1
  return 2
}

function resetParticleInPool(
  pool: ParticlePool,
  index: number,
  width: number,
  height: number,
  randomizeAge: boolean,
): void {
  const x = Math.random() * (width + MARGIN_PX * 2) - MARGIN_PX
  const y = Math.random() * (height + MARGIN_PX * 2) - MARGIN_PX
  const base = index * TRAIL_LENGTH
  pool.trailX[base] = x
  pool.trailY[base] = y
  pool.headPos[index] = 0
  pool.trailCount[index] = 1
  const maxAge = 3.6 + Math.random() * 4.4
  pool.maxAge[index] = maxAge
  pool.age[index] = randomizeAge ? Math.random() * maxAge * 0.75 : 0
  pool.speedScale[index] = 0.72 + Math.random() * 0.68
  pool.brightness[index] = 0.65 + Math.random() * 0.35
  pool.paletteIndex[index] = pickPaletteIndex()
}

function createParticlePool(count: number, width: number, height: number): ParticlePool {
  const pool: ParticlePool = {
    count,
    trailX: new Float32Array(count * TRAIL_LENGTH),
    trailY: new Float32Array(count * TRAIL_LENGTH),
    headPos: new Uint8Array(count),
    trailCount: new Uint8Array(count),
    age: new Float32Array(count),
    maxAge: new Float32Array(count),
    speedScale: new Float32Array(count),
    brightness: new Float32Array(count),
    paletteIndex: new Uint8Array(count),
    bucketLists: Array.from({ length: TOTAL_BUCKETS }, () => new Uint16Array(count)),
    bucketCounts: new Uint16Array(TOTAL_BUCKETS),
  }
  for (let i = 0; i < count; i += 1) {
    resetParticleInPool(pool, i, width, height, true)
  }
  return pool
}

function rescaleParticlePool(
  pool: ParticlePool,
  scaleX: number,
  scaleY: number,
): void {
  const { trailX, trailY } = pool
  for (let i = 0; i < trailX.length; i += 1) {
    trailX[i] = (trailX[i] ?? 0) * scaleX
    trailY[i] = (trailY[i] ?? 0) * scaleY
  }
}

function resolveAdaptiveDensityScale(width: number): number {
  const cores = typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency ?? 8) : 8
  if (cores <= 4 || width < 700) return 0.75
  return 1
}

function resolveActiveFps(width: number): number {
  const cores = typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency ?? 8) : 8
  if (cores <= 4 || width < 700) return Math.min(LOW_POWER_FPS, GLOBAL_MAX_FPS)
  return GLOBAL_MAX_FPS
}

function computeCanvasScale(width: number, height: number): number {
  // 柔和背景流光无需 2x 物理分辨率；封顶 DPR=1 且受总像素预算保护，降低 75%+ GPU 填充负载。
  const area = Math.max(width, 1) * Math.max(height, 1)
  if (area <= MAX_CANVAS_PIXELS) return 1
  return Math.sqrt(MAX_CANVAS_PIXELS / area)
}

/**
 * 2D 向量场星空流光背景（低功耗合批版）：
 * - 严格遵守全局 30 FPS 上限，长时无交互自动降频至 15 FPS
 * - 窗口失焦、标签页隐藏、模态弹窗遮挡或 prefers-reduced-motion 时立即定格
 * - 粗网格流场查表 + SoA 环形缓冲 + 透明度分桶合批描边，消除每帧高频三角函数与 GC
 */
export function useVectorFieldBackground(canvasRef: Ref<HTMLCanvasElement | null>) {
  let rafId: number | null = null
  let resizeTimer: ReturnType<typeof setTimeout> | null = null
  let ctx: CanvasRenderingContext2D | null = null
  let pool: ParticlePool | null = null
  let viewportWidth = 0
  let viewportHeight = 0
  let simTime = 0
  let lastRenderMs = 0
  let lastInteractionMs = 0
  let frameCounter = 0
  let activeFps = GLOBAL_MAX_FPS
  let prefersReducedMotion = false
  let budgetPaused = false

  const fieldGrid = createVectorFieldGrid()
  const k1: FieldVector = { vx: 0, vy: 0 }
  const k2: FieldVector = { vx: 0, vy: 0 }
  const pointer: PointerFieldInput = { x: 0, y: 0, strength: 0 }
  let pointerTargetStrength = 0

  function ensureContext(): CanvasRenderingContext2D | null {
    if (ctx) return ctx
    const canvas = canvasRef.value
    if (!canvas) return null
    ctx = canvas.getContext('2d', { alpha: false }) ?? canvas.getContext('2d')
    return ctx
  }

  function stepPool(dt: number, activePointer: PointerFieldInput | undefined): void {
    if (!pool) return
    const {
      count,
      trailX,
      trailY,
      headPos,
      trailCount,
      age,
      maxAge,
      speedScale,
    } = pool

    const minBoundX = -MARGIN_PX
    const maxBoundX = viewportWidth + MARGIN_PX
    const minBoundY = -MARGIN_PX
    const maxBoundY = viewportHeight + MARGIN_PX

    for (let i = 0; i < count; i += 1) {
      const base = i * TRAIL_LENGTH
      const head = headPos[i] ?? 0
      const headX = trailX[base + head] ?? 0
      const headY = trailY[base + head] ?? 0

      // RK2 中点积分配合网格双线性插值：保证流光贴合旋涡曲率且零对象分配。
      fieldGrid.sampleInto(headX, headY, viewportWidth, viewportHeight, activePointer, k1)
      const stepScale = BASE_SPEED_PX_PER_SEC * (speedScale[i] ?? 1) * dt
      const midX = headX + k1.vx * stepScale * 0.5
      const midY = headY + k1.vy * stepScale * 0.5
      fieldGrid.sampleInto(midX, midY, viewportWidth, viewportHeight, activePointer, k2)

      const nextX = headX + k2.vx * stepScale
      const nextY = headY + k2.vy * stepScale
      const nextAge = (age[i] ?? 0) + dt
      age[i] = nextAge

      const outOfBounds =
        nextX < minBoundX || nextX > maxBoundX || nextY < minBoundY || nextY > maxBoundY
      if (outOfBounds || nextAge >= (maxAge[i] ?? 4)) {
        resetParticleInPool(pool, i, viewportWidth, viewportHeight, false)
        continue
      }

      const nextHead = (head + 1) & TRAIL_MASK
      trailX[base + nextHead] = nextX
      trailY[base + nextHead] = nextY
      headPos[i] = nextHead
      const currentCount = trailCount[i] ?? 1
      if (currentCount < TRAIL_LENGTH) {
        trailCount[i] = currentCount + 1
      }
    }
  }

  function renderPool(context: CanvasRenderingContext2D): void {
    context.fillStyle = BACKGROUND_FILL
    context.fillRect(0, 0, viewportWidth, viewportHeight)
    if (!pool) return

    const {
      count,
      trailX,
      trailY,
      headPos,
      trailCount,
      age,
      maxAge,
      brightness,
      paletteIndex,
      bucketLists,
      bucketCounts,
    } = pool

    bucketCounts.fill(0)

    // 第一遍：按调色板 × 生命周期亮度分桶，过滤掉完全不可见或处于视口外缓冲带的粒子。
    for (let i = 0; i < count; i += 1) {
      const len = trailCount[i] ?? 0
      if (len < 2) continue

      const lifeRatio = Math.min(1, Math.max(0, (age[i] ?? 0) / (maxAge[i] ?? 1)))
      const alpha = Math.sin(Math.PI * lifeRatio) * (brightness[i] ?? 1)
      if (alpha < 0.03) continue

      const base = i * TRAIL_LENGTH
      const head = headPos[i] ?? 0
      const hx = trailX[base + head] ?? 0
      const hy = trailY[base + head] ?? 0
      const tailSlot = (head - (len - 1)) & TRAIL_MASK
      const tx = trailX[base + tailSlot] ?? 0
      const ty = trailY[base + tailSlot] ?? 0

      if (
        (hx < 0 && tx < 0) ||
        (hx > viewportWidth && tx > viewportWidth) ||
        (hy < 0 && ty < 0) ||
        (hy > viewportHeight && ty > viewportHeight)
      ) {
        continue
      }

      const alphaBucket = Math.min(ALPHA_BUCKETS - 1, (alpha * ALPHA_BUCKETS) | 0)
      const bucketIdx = (paletteIndex[i] ?? 0) * ALPHA_BUCKETS + alphaBucket
      const writeAt = bucketCounts[bucketIdx] ?? 0
      const list = bucketLists[bucketIdx]
      if (list) {
        list[writeAt] = i
        bucketCounts[bucketIdx] = writeAt + 1
      }
    }

    // 柔和 1px 星轨无需 round 端点圆弧细分，可显著减少 Skia 路径光栅化顶点数。
    context.lineCap = 'butt'
    context.lineJoin = 'bevel'

    // 第二遍：每桶合并为 3 次 stroke（尾/中/头），将单帧 draw call 从上千次降至 ≤ 36 次。
    for (let b = 0; b < TOTAL_BUCKETS; b += 1) {
      const bucketSize = bucketCounts[b] ?? 0
      if (bucketSize === 0) continue
      const list = bucketLists[b]
      if (!list) continue

      // 1. 深蓝/紫尾迹
      let hasTail = false
      context.beginPath()
      for (let j = 0; j < bucketSize; j += 1) {
        const idx = list[j] ?? 0
        const len = trailCount[idx] ?? 0
        const lastIdx = len - 1
        const headEnd = Math.min(lastIdx, 2)
        const midEnd = Math.min(Math.max((lastIdx * 0.62) | 0, headEnd + 2), lastIdx)
        if (lastIdx <= midEnd) continue

        hasTail = true
        const base = idx * TRAIL_LENGTH
        const head = headPos[idx] ?? 0
        const startSlot = (head - midEnd) & TRAIL_MASK
        context.moveTo(trailX[base + startSlot] ?? 0, trailY[base + startSlot] ?? 0)
        for (let k = midEnd + 1; k <= lastIdx; k += 1) {
          const slot = (head - k) & TRAIL_MASK
          context.lineTo(trailX[base + slot] ?? 0, trailY[base + slot] ?? 0)
        }
      }
      if (hasTail) {
        context.strokeStyle = TAIL_STYLES[b] ?? ''
        context.lineWidth = 0.95
        context.stroke()
      }

      // 2. 钴蓝/淡紫中段
      let hasMid = false
      context.beginPath()
      for (let j = 0; j < bucketSize; j += 1) {
        const idx = list[j] ?? 0
        const len = trailCount[idx] ?? 0
        const lastIdx = len - 1
        const headEnd = Math.min(lastIdx, 2)
        const midEnd = Math.min(Math.max((lastIdx * 0.62) | 0, headEnd + 2), lastIdx)
        if (midEnd <= headEnd) continue

        hasMid = true
        const base = idx * TRAIL_LENGTH
        const head = headPos[idx] ?? 0
        const startSlot = (head - headEnd) & TRAIL_MASK
        context.moveTo(trailX[base + startSlot] ?? 0, trailY[base + startSlot] ?? 0)
        for (let k = headEnd + 1; k <= midEnd; k += 1) {
          const slot = (head - k) & TRAIL_MASK
          context.lineTo(trailX[base + slot] ?? 0, trailY[base + slot] ?? 0)
        }
      }
      if (hasMid) {
        context.strokeStyle = MID_STYLES[b] ?? ''
        context.lineWidth = 1.15
        context.stroke()
      }

      // 3. 冰白高亮流光头
      context.beginPath()
      for (let j = 0; j < bucketSize; j += 1) {
        const idx = list[j] ?? 0
        const len = trailCount[idx] ?? 0
        const lastIdx = len - 1
        const headEnd = Math.min(lastIdx, 2)
        const base = idx * TRAIL_LENGTH
        const head = headPos[idx] ?? 0
        context.moveTo(trailX[base + head] ?? 0, trailY[base + head] ?? 0)
        for (let k = 1; k <= headEnd; k += 1) {
          const slot = (head - k) & TRAIL_MASK
          context.lineTo(trailX[base + slot] ?? 0, trailY[base + slot] ?? 0)
        }
      }
      context.strokeStyle = HEAD_STYLES[b] ?? ''
      context.lineWidth = 1.45
      context.stroke()
    }
  }

  function prewarmPool(): void {
    fieldGrid.update(viewportWidth, viewportHeight, simTime, MARGIN_PX)
    for (let step = 0; step < TRAIL_LENGTH - 1; step += 1) {
      stepPool(FIXED_SIM_STEP_SEC, undefined)
    }
  }

  function applyCanvasSize(): void {
    const canvas = canvasRef.value
    if (!canvas) return
    const width = window.innerWidth
    const height = window.innerHeight
    if (width <= 0 || height <= 0) return

    const prevWidth = viewportWidth
    const prevHeight = viewportHeight
    const scale = computeCanvasScale(width, height)
    viewportWidth = width
    viewportHeight = height
    activeFps = resolveActiveFps(width)

    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))

    const context = ensureContext()
    if (!context) return
    context.setTransform(scale, 0, 0, scale, 0, 0)

    const targetCount = Math.max(
      90,
      Math.round(computeParticleCount(width, height) * resolveAdaptiveDensityScale(width)),
    )

    if (pool && prevWidth > 0 && prevHeight > 0 && Math.abs(pool.count - targetCount) <= 40) {
      rescaleParticlePool(pool, width / prevWidth, height / prevHeight)
      fieldGrid.update(viewportWidth, viewportHeight, simTime, MARGIN_PX)
    } else {
      pool = createParticlePool(targetCount, width, height)
      prewarmPool()
    }

    // 静态/定格态同样绘制当前帧，避免调整窗口后画布闪黑。
    renderPool(context)
  }

  function handleResize(): void {
    if (resizeTimer !== null) {
      clearTimeout(resizeTimer)
    }
    resizeTimer = setTimeout(() => {
      resizeTimer = null
      applyCanvasSize()
    }, RESIZE_DEBOUNCE_MS)
  }

  function stopLoop(): void {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId)
      rafId = null
    }
  }

  function canRunLoop(): boolean {
    return !prefersReducedMotion && !budgetPaused
  }

  function tick(nowMs: number): void {
    rafId = null
    if (!canRunLoop()) return

    const context = ensureContext()
    if (!context) return

    const isIdle = nowMs - lastInteractionMs >= IDLE_DOWNSHIFT_MS && pointer.strength <= 0.001
    const targetFps = isIdle ? Math.min(IDLE_FPS, activeFps) : activeFps
    const frameIntervalMs = 1000 / targetFps

    // 预留 1ms 容差，避免 60/120Hz 硬件垂直同步抖动导致 30 FPS 掉成 20 FPS。
    if (lastRenderMs > 0 && nowMs - lastRenderMs < frameIntervalMs - 1) {
      rafId = window.requestAnimationFrame(tick)
      return
    }

    const elapsedSec = lastRenderMs > 0 ? (nowMs - lastRenderMs) / 1000 : FIXED_SIM_STEP_SEC
    lastRenderMs = nowMs

    // 闲置 15 FPS 时按定步推进使尾迹长度与曲率保持一致，流光自然放缓为轻柔漂移。
    const simDt = isIdle ? FIXED_SIM_STEP_SEC : Math.min(elapsedSec, FIXED_SIM_STEP_SEC * 1.5)
    simTime += simDt

    if (frameCounter % GRID_UPDATE_EVERY_N_FRAMES === 0) {
      fieldGrid.update(viewportWidth, viewportHeight, simTime, MARGIN_PX)
    }
    frameCounter += 1

    const blend = Math.min(1, simDt * 4.5)
    pointer.strength += (pointerTargetStrength - pointer.strength) * blend
    if (pointerTargetStrength === 0 && pointer.strength < 0.002) {
      pointer.strength = 0
    }

    stepPool(simDt, pointer.strength > 0.001 ? pointer : undefined)
    renderPool(context)

    rafId = window.requestAnimationFrame(tick)
  }

  function startLoop(): void {
    if (!canRunLoop() || rafId !== null) return
    lastRenderMs = 0
    rafId = window.requestAnimationFrame(tick)
  }

  function markInteraction(): void {
    lastInteractionMs = performance.now()
  }

  function handlePointerMove(event: PointerEvent): void {
    pointer.x = event.clientX
    pointer.y = event.clientY
    pointerTargetStrength = 1
    markInteraction()
  }

  function handlePointerLeave(): void {
    pointerTargetStrength = 0
  }

  function handleMotionBudgetChange(state: MotionBudgetState): void {
    budgetPaused = state.backgroundPaused
    if (budgetPaused) {
      pointerTargetStrength = 0
      stopLoop()
    } else {
      markInteraction()
      startLoop()
    }
  }

  let motionQuery: MediaQueryList | null = null
  let unsubscribeMotion: (() => void) | null = null

  function handleMotionChange(event: MediaQueryListEvent): void {
    prefersReducedMotion = event.matches
    if (prefersReducedMotion) {
      stopLoop()
      const context = ensureContext()
      if (context) {
        renderPool(context)
      }
    } else {
      markInteraction()
      startLoop()
    }
  }

  onMounted(() => {
    lastInteractionMs = performance.now()
    motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    prefersReducedMotion = motionQuery.matches
    motionQuery.addEventListener('change', handleMotionChange)

    applyCanvasSize()

    unsubscribeMotion = subscribeMotionState(handleMotionBudgetChange)
    window.addEventListener('resize', handleResize, { passive: true })
    window.addEventListener('pointermove', handlePointerMove, { passive: true })
    window.addEventListener('pointerleave', handlePointerLeave, { passive: true })
    window.addEventListener('pointerdown', markInteraction, { passive: true })
    window.addEventListener('wheel', markInteraction, { passive: true })
    window.addEventListener('keydown', markInteraction, { passive: true })

    startLoop()
  })

  onBeforeUnmount(() => {
    stopLoop()
    if (resizeTimer !== null) {
      clearTimeout(resizeTimer)
      resizeTimer = null
    }
    unsubscribeMotion?.()
    unsubscribeMotion = null
    motionQuery?.removeEventListener('change', handleMotionChange)
    window.removeEventListener('resize', handleResize)
    window.removeEventListener('pointermove', handlePointerMove)
    window.removeEventListener('pointerleave', handlePointerLeave)
    window.removeEventListener('pointerdown', markInteraction)
    window.removeEventListener('wheel', markInteraction)
    window.removeEventListener('keydown', markInteraction)
    ctx = null
    pool = null
  })
}
