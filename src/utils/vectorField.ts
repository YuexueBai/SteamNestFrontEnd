export interface FieldVector {
  vx: number
  vy: number
}

export interface PointerFieldInput {
  x: number
  y: number
  /** 0..1 之间，用于指针移入/移出时的平滑淡入淡出 */
  strength: number
}

export interface VectorFieldGrid {
  /** 更新低频基础流场网格（不含瞬时指针扰动），按需调用以分摊三角函数开销。 */
  update: (width: number, height: number, timeSeconds: number, margin?: number) => void
  /** 双线性插值采样基础流场，并在指针影响圈内实时叠加无散度旋涡，零堆分配写入 `out`。 */
  sampleInto: (
    x: number,
    y: number,
    width: number,
    height: number,
    pointer: PointerFieldInput | undefined,
    out: FieldVector,
  ) => void
}

const DEFAULT_GRID_COLS = 28
const DEFAULT_GRID_ROWS = 16

function writeBaseField(
  x: number,
  y: number,
  width: number,
  height: number,
  t: number,
  out: FieldVector,
): void {
  const scale = Math.max(width, height, 1) * 0.42
  const u = (x - width * 0.5) / scale
  const v = (y - height * 0.5) / scale

  // 三组不同尺度的谐波叠加，形成类似梵高星空的大旋涡 + 细波纹。
  const a1 = u * 2.15 + t * 0.7
  const b1 = v * 2.05 - t * 0.45
  const a2 = (u * 1.45 - v * 1.25) * 1.9 - t * 0.55
  const b2 = (u * 1.15 + v * 1.55) * 1.85 + t * 0.4
  const a3 = u * 3.8 - v * 2.9 + t * 0.85

  const cosA1 = Math.cos(a1)
  const sinA1 = Math.sin(a1)
  const cosB1 = Math.cos(b1)
  const sinB1 = Math.sin(b1)
  const cosA2 = Math.cos(a2)
  const sinA2 = Math.sin(a2)
  const cosB2 = Math.cos(b2)
  const sinB2 = Math.sin(b2)
  const cosA3 = Math.cos(a3)
  const cosA2SinB2 = cosA2 * sinB2
  const sinA2CosB2 = sinA2 * cosB2

  // ∂ψ/∂v 与 -∂ψ/∂u 的精确导数
  const dPsiDu =
    2.15 * cosA1 * cosB1 +
    0.58 * (1.45 * 1.9 * cosA2SinB2 + 1.15 * 1.85 * sinA2CosB2) +
    0.22 * 3.8 * cosA3

  const dPsiDv =
    -2.05 * sinA1 * sinB1 +
    0.58 * (-1.25 * 1.9 * cosA2SinB2 + 1.55 * 1.85 * sinA2CosB2) -
    0.22 * 2.9 * cosA3

  // 叠加极轻微的整体横流，使画面既有旋涡又有连贯的星河走势。
  out.vx = dPsiDv + 0.32
  out.vy = -dPsiDu + 0.06 * Math.sin(u * 1.6 + t)
}

function addPointerSwirl(
  x: number,
  y: number,
  width: number,
  height: number,
  pointer: PointerFieldInput | undefined,
  out: FieldVector,
): void {
  if (!pointer || pointer.strength <= 0.001) return
  const dx = x - pointer.x
  const dy = y - pointer.y
  const radius = Math.min(Math.max(width, height) * 0.18, 220)
  const radiusSq = radius * radius
  const distSq = dx * dx + dy * dy
  if (distSq >= radiusSq * 9) return

  // 高斯势能旋涡：同样保持无散度，鼠标靠近时柔和卷曲附近流光。
  const falloff = Math.exp(-distSq / (2 * radiusSq)) * pointer.strength
  const swirlFactor = (falloff * 2.4) / Math.max(radius, 1)
  out.vx += -dy * swirlFactor
  out.vy += dx * swirlFactor
}

/**
 * 2D 不可压缩流函数 ψ(u, v, t) 的解析旋度场：
 * v = (∂ψ/∂v, -∂ψ/∂u) 保证 ∇·v = 0，粒子自然形成星空般的旋涡与长河，
 * 不会在局部汇点聚集成团。
 */
export function sampleVectorField(
  x: number,
  y: number,
  width: number,
  height: number,
  timeSeconds: number,
  pointer?: PointerFieldInput,
): FieldVector {
  const out: FieldVector = { vx: 0, vy: 0 }
  writeBaseField(x, y, width, height, timeSeconds * 0.14, out)
  addPointerSwirl(x, y, width, height, pointer, out)
  return out
}

/**
 * 粗网格双线性插值流场采样器：
 * 流场 ψ(u, v, t) 仅包含低频谐波且时间演进缓慢，用 28×16 网格缓存基础速度场，
 * 将粒子步进从每帧上万次三角函数降至纯浮点乘加与零堆分配，同时保留指针旋涡的即时解析响应。
 */
export function createVectorFieldGrid(
  cols = DEFAULT_GRID_COLS,
  rows = DEFAULT_GRID_ROWS,
): VectorFieldGrid {
  const safeCols = Math.max(4, Math.floor(cols))
  const safeRows = Math.max(4, Math.floor(rows))
  const stride = safeCols + 1
  const total = stride * (safeRows + 1)

  const gridVx = new Float32Array(total)
  const gridVy = new Float32Array(total)
  const scratch: FieldVector = { vx: 0, vy: 0 }

  let minX = 0
  let minY = 0
  let invSpanX = 1
  let invSpanY = 1
  let hasData = false

  function update(width: number, height: number, timeSeconds: number, margin = 0): void {
    const safeWidth = Math.max(width, 1)
    const safeHeight = Math.max(height, 1)
    minX = -margin
    minY = -margin
    const spanX = safeWidth + margin * 2
    const spanY = safeHeight + margin * 2
    invSpanX = safeCols / spanX
    invSpanY = safeRows / spanY

    const stepX = spanX / safeCols
    const stepY = spanY / safeRows
    const t = timeSeconds * 0.14

    let idx = 0
    for (let row = 0; row <= safeRows; row += 1) {
      const py = minY + row * stepY
      for (let col = 0; col <= safeCols; col += 1) {
        const px = minX + col * stepX
        writeBaseField(px, py, safeWidth, safeHeight, t, scratch)
        gridVx[idx] = scratch.vx
        gridVy[idx] = scratch.vy
        idx += 1
      }
    }
    hasData = true
  }

  function sampleInto(
    x: number,
    y: number,
    width: number,
    height: number,
    pointer: PointerFieldInput | undefined,
    out: FieldVector,
  ): void {
    if (!hasData) {
      update(width, height, 0)
    }

    const gx = Math.min(safeCols, Math.max(0, (x - minX) * invSpanX))
    const gy = Math.min(safeRows, Math.max(0, (y - minY) * invSpanY))
    const c0 = Math.min(safeCols - 1, gx | 0)
    const r0 = Math.min(safeRows - 1, gy | 0)
    const tx = gx - c0
    const ty = gy - r0
    const itx = 1 - tx
    const ity = 1 - ty

    const i00 = r0 * stride + c0
    const i10 = i00 + 1
    const i01 = i00 + stride
    const i11 = i01 + 1

    const w00 = itx * ity
    const w10 = tx * ity
    const w01 = itx * ty
    const w11 = tx * ty

    out.vx =
      (gridVx[i00] ?? 0) * w00 +
      (gridVx[i10] ?? 0) * w10 +
      (gridVx[i01] ?? 0) * w01 +
      (gridVx[i11] ?? 0) * w11
    out.vy =
      (gridVy[i00] ?? 0) * w00 +
      (gridVy[i10] ?? 0) * w10 +
      (gridVy[i01] ?? 0) * w01 +
      (gridVy[i11] ?? 0) * w11

    addPointerSwirl(x, y, width, height, pointer, out)
  }

  return { update, sampleInto }
}

/**
 * 按视口面积计算合适的粒子数：桌面端有星空密度，移动端自动降载。
 */
export function computeParticleCount(width: number, height: number): number {
  const area = Math.max(width, 0) * Math.max(height, 0)
  const raw = Math.round(area / 5200)
  return Math.max(120, Math.min(440, raw))
}
