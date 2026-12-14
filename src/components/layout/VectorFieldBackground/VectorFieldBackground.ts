import { onBeforeUnmount, onMounted, type Ref } from 'vue'

import { GLOBAL_MAX_FPS, type MotionBudgetState, subscribeMotionState } from '@/framework/motionBudget'
import { computeParticleCount, createVectorFieldGrid, type FieldVector, type PointerFieldInput } from '@/utils/vectorField'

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
// 与 graphite.css --sn-bg 一致：不透明 Canvas 跳过整屏 Alpha 混合；预乘 opacity 保持观感。
const BACKGROUND_FILL = '#141415'
const AMBIENT_ALPHA_SCALE = 0.76
interface PaletteColors { tail: readonly [number, number, number]; mid: readonly [number, number, number]; head: readonly [number, number, number] }
const PALETTES: readonly PaletteColors[] = [
  { tail: [38, 86, 214], mid: [104, 174, 255], head: [228, 244, 255] },
  { tail: [26, 62, 176], mid: [76, 138, 246], head: [188, 226, 255] },
  { tail: [108, 64, 188], mid: [178, 108, 228], head: [244, 198, 240] },
] as const
const ALPHA_BUCKETS = 4
const ALPHA_LEVELS: readonly number[] = [0.22, 0.46, 0.72, 0.94] as const
const TOTAL_BUCKETS = PALETTES.length * ALPHA_BUCKETS
const bandStyles = (scale: number, rgbOf: (palette: PaletteColors) => readonly [number, number, number]): string[] =>
  PALETTES.flatMap((palette) => ALPHA_LEVELS.map((level) =>
    `rgba(${rgbOf(palette).join(', ')}, ${(level * scale * AMBIENT_ALPHA_SCALE).toFixed(3)})`))
const TAIL_STYLES = bandStyles(0.22, (palette) => palette.tail)
const MID_STYLES = bandStyles(0.5, (palette) => palette.mid)
const HEAD_STYLES = bandStyles(0.84, (palette) => palette.head)
const INTERACTION_EVENTS = ['pointerdown', 'wheel', 'keydown'] as const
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
  return r < 0.56 ? 0 : r < 0.86 ? 1 : 2
}
function resetParticleInPool(pool: ParticlePool, index: number, width: number, height: number, randomizeAge: boolean): void {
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
    count, trailX: new Float32Array(count * TRAIL_LENGTH), trailY: new Float32Array(count * TRAIL_LENGTH),
    headPos: new Uint8Array(count), trailCount: new Uint8Array(count), age: new Float32Array(count),
    maxAge: new Float32Array(count), speedScale: new Float32Array(count), brightness: new Float32Array(count),
    paletteIndex: new Uint8Array(count),
    bucketLists: Array.from({ length: TOTAL_BUCKETS }, () => new Uint16Array(count)),
    bucketCounts: new Uint16Array(TOTAL_BUCKETS),
  }
  for (let i = 0; i < count; i += 1) resetParticleInPool(pool, i, width, height, true)
  return pool
}
function rescaleParticlePool(pool: ParticlePool, scaleX: number, scaleY: number): void {
  for (let i = 0; i < pool.trailX.length; i += 1) {
    pool.trailX[i] = (pool.trailX[i] ?? 0) * scaleX
    pool.trailY[i] = (pool.trailY[i] ?? 0) * scaleY
  }
}
function hardwareCores(): number { return typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency ?? 8) : 8 }
function resolveAdaptiveDensityScale(width: number): number { return hardwareCores() <= 4 || width < 700 ? 0.75 : 1 }
function resolveActiveFps(width: number): number { return hardwareCores() <= 4 || width < 700 ? Math.min(LOW_POWER_FPS, GLOBAL_MAX_FPS) : GLOBAL_MAX_FPS }
function computeCanvasScale(width: number, height: number): number {
  // 柔和背景流光无需 2x 物理分辨率；封顶 DPR=1 且受总像素预算保护，降低 75%+ GPU 填充负载。
  const area = Math.max(width, 1) * Math.max(height, 1)
  return area <= MAX_CANVAS_PIXELS ? 1 : Math.sqrt(MAX_CANVAS_PIXELS / area)
}
/** 2D 向量场星空流光背景（低功耗合批版）：30 FPS 上限，闲置降频 15 FPS，失焦/遮挡/减少动态时定格。 */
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
  let pointerTargetStrength = 0
  let motionQuery: MediaQueryList | null = null
  let unsubscribeMotion: (() => void) | null = null
  const fieldGrid = createVectorFieldGrid()
  const k1: FieldVector = { vx: 0, vy: 0 }
  const k2: FieldVector = { vx: 0, vy: 0 }
  const pointer: PointerFieldInput = { x: 0, y: 0, strength: 0 }
  function ensureContext(): CanvasRenderingContext2D | null {
    if (!ctx) {
      const canvas = canvasRef.value
      if (!canvas) return null
      ctx = canvas.getContext('2d', { alpha: false }) ?? canvas.getContext('2d')
    }
    return ctx
  }
  function stepPool(dt: number, activePointer: PointerFieldInput | undefined): void {
    if (!pool) return
    const { count, trailX, trailY, headPos, trailCount, age, maxAge, speedScale } = pool
    const maxBoundX = viewportWidth + MARGIN_PX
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
      if (nextX < -MARGIN_PX || nextX > maxBoundX || nextY < -MARGIN_PX || nextY > maxBoundY || nextAge >= (maxAge[i] ?? 4)) {
        resetParticleInPool(pool, i, viewportWidth, viewportHeight, false)
        continue
      }
      const nextHead = (head + 1) & TRAIL_MASK
      trailX[base + nextHead] = nextX
      trailY[base + nextHead] = nextY
      headPos[i] = nextHead
      const currentCount = trailCount[i] ?? 1
      if (currentCount < TRAIL_LENGTH) trailCount[i] = currentCount + 1
    }
  }
  function strokeBand(context: CanvasRenderingContext2D, list: Uint16Array, bucketSize: number, band: 'tail' | 'mid' | 'head', style: string, width: number): void {
    if (!pool) return
    const activePool = pool
    let hasStroke = band === 'head'
    context.beginPath()
    for (let j = 0; j < bucketSize; j += 1) {
      const idx = list[j] ?? 0
      const lastIdx = (activePool.trailCount[idx] ?? 0) - 1
      const headEnd = Math.min(lastIdx, 2)
      const midEnd = Math.min(Math.max((lastIdx * 0.62) | 0, headEnd + 2), lastIdx)
      let start = 0
      let end = headEnd
      if (band === 'tail') {
        if (lastIdx <= midEnd) continue
        start = midEnd
        end = lastIdx
      } else if (band === 'mid') {
        if (midEnd <= headEnd) continue
        start = headEnd
        end = midEnd
      }
      hasStroke = true
      const base = idx * TRAIL_LENGTH
      const head = activePool.headPos[idx] ?? 0
      const startSlot = (head - start) & TRAIL_MASK
      context.moveTo(activePool.trailX[base + startSlot] ?? 0, activePool.trailY[base + startSlot] ?? 0)
      for (let k = start + 1; k <= end; k += 1) {
        const slot = (head - k) & TRAIL_MASK
        context.lineTo(activePool.trailX[base + slot] ?? 0, activePool.trailY[base + slot] ?? 0)
      }
    }
    if (!hasStroke) return
    context.strokeStyle = style
    context.lineWidth = width
    context.stroke()
  }
  function renderPool(context: CanvasRenderingContext2D): void {
    context.fillStyle = BACKGROUND_FILL
    context.fillRect(0, 0, viewportWidth, viewportHeight)
    if (!pool) return
    const { count, trailX, trailY, headPos, trailCount, age, maxAge, brightness, paletteIndex, bucketLists, bucketCounts } = pool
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
      if ((hx < 0 && tx < 0) || (hx > viewportWidth && tx > viewportWidth) || (hy < 0 && ty < 0) || (hy > viewportHeight && ty > viewportHeight)) continue
      const bucketIdx = (paletteIndex[i] ?? 0) * ALPHA_BUCKETS + Math.min(ALPHA_BUCKETS - 1, (alpha * ALPHA_BUCKETS) | 0)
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
      const list = bucketLists[b]
      if (bucketSize === 0 || !list) continue
      strokeBand(context, list, bucketSize, 'tail', TAIL_STYLES[b] ?? '', 0.95)
      strokeBand(context, list, bucketSize, 'mid', MID_STYLES[b] ?? '', 1.15)
      strokeBand(context, list, bucketSize, 'head', HEAD_STYLES[b] ?? '', 1.45)
    }
  }
  function prewarmPool(): void {
    fieldGrid.update(viewportWidth, viewportHeight, simTime, MARGIN_PX)
    for (let step = 0; step < TRAIL_LENGTH - 1; step += 1) stepPool(FIXED_SIM_STEP_SEC, undefined)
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
    const targetCount = Math.max(90, Math.round(computeParticleCount(width, height) * resolveAdaptiveDensityScale(width)))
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
    if (resizeTimer !== null) clearTimeout(resizeTimer)
    resizeTimer = setTimeout(() => {
      resizeTimer = null
      applyCanvasSize()
    }, RESIZE_DEBOUNCE_MS)
  }
  function stopLoop(): void {
    if (rafId !== null) window.cancelAnimationFrame(rafId)
    rafId = null
  }
  function canRunLoop(): boolean { return !prefersReducedMotion && !budgetPaused }
  function startLoop(): void {
    if (!canRunLoop() || rafId !== null) return
    lastRenderMs = 0
    rafId = window.requestAnimationFrame(tick)
  }
  function markInteraction(): void { lastInteractionMs = performance.now() }
  function tick(nowMs: number): void {
    rafId = null
    if (!canRunLoop()) return
    const context = ensureContext()
    if (!context) return
    const isIdle = nowMs - lastInteractionMs >= IDLE_DOWNSHIFT_MS && pointer.strength <= 0.001
    const frameIntervalMs = 1000 / (isIdle ? Math.min(IDLE_FPS, activeFps) : activeFps)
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
    if (frameCounter % GRID_UPDATE_EVERY_N_FRAMES === 0) fieldGrid.update(viewportWidth, viewportHeight, simTime, MARGIN_PX)
    frameCounter += 1
    pointer.strength += (pointerTargetStrength - pointer.strength) * Math.min(1, simDt * 4.5)
    if (pointerTargetStrength === 0 && pointer.strength < 0.002) pointer.strength = 0
    stepPool(simDt, pointer.strength > 0.001 ? pointer : undefined)
    renderPool(context)
    rafId = window.requestAnimationFrame(tick)
  }
  function handlePointerMove(event: PointerEvent): void {
    pointer.x = event.clientX
    pointer.y = event.clientY
    pointerTargetStrength = 1
    markInteraction()
  }
  function handlePointerLeave(): void { pointerTargetStrength = 0 }
  function resumeMotion(): void {
    markInteraction()
    startLoop()
  }
  function handleMotionBudgetChange(state: MotionBudgetState): void {
    budgetPaused = state.backgroundPaused
    if (budgetPaused) {
      pointerTargetStrength = 0
      stopLoop()
    } else resumeMotion()
  }
  function handleMotionChange(event: MediaQueryListEvent): void {
    prefersReducedMotion = event.matches
    if (!prefersReducedMotion) return void resumeMotion()
    stopLoop()
    const context = ensureContext()
    if (context) renderPool(context)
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
    for (const type of INTERACTION_EVENTS) window.addEventListener(type, markInteraction, { passive: true })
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
    for (const type of INTERACTION_EVENTS) window.removeEventListener(type, markInteraction)
    ctx = null
    pool = null
  })
}