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
  const scale = Math.max(width, height, 1) * 0.42
  const u = (x - width * 0.5) / scale
  const v = (y - height * 0.5) / scale
  const t = timeSeconds * 0.14

  // 三组不同尺度的谐波叠加，形成类似梵高星空的大旋涡 + 细波纹。
  const a1 = u * 2.15 + t * 0.7
  const b1 = v * 2.05 - t * 0.45
  const a2 = (u * 1.45 - v * 1.25) * 1.9 - t * 0.55
  const b2 = (u * 1.15 + v * 1.55) * 1.85 + t * 0.4
  const a3 = u * 3.8 - v * 2.9 + t * 0.85

  // ∂ψ/∂v 与 -∂ψ/∂u 的精确导数
  const dPsiDu =
    2.15 * Math.cos(a1) * Math.cos(b1) +
    0.58 * (1.45 * 1.9 * Math.cos(a2) * Math.sin(b2) + 1.15 * 1.85 * Math.sin(a2) * Math.cos(b2)) +
    0.22 * 3.8 * Math.cos(a3)

  const dPsiDv =
    -2.05 * Math.sin(a1) * Math.sin(b1) +
    0.58 * (-1.25 * 1.9 * Math.cos(a2) * Math.sin(b2) + 1.55 * 1.85 * Math.sin(a2) * Math.cos(b2)) -
    0.22 * 2.9 * Math.cos(a3)

  // 叠加极轻微的整体横流，使画面既有旋涡又有连贯的星河走势。
  let vx = dPsiDv + 0.32
  let vy = -dPsiDu + 0.06 * Math.sin(u * 1.6 + t)

  if (pointer && pointer.strength > 0.001) {
    const dx = x - pointer.x
    const dy = y - pointer.y
    const radius = Math.min(Math.max(width, height) * 0.18, 220)
    const invTwoSigmaSq = 1 / (2 * radius * radius)
    const distSq = dx * dx + dy * dy

    if (distSq < radius * radius * 9) {
      // 高斯势能旋涡：同样保持无散度，鼠标靠近时柔和卷曲附近流光。
      const falloff = Math.exp(-distSq * invTwoSigmaSq) * pointer.strength
      const swirlFactor = (falloff * 2.4) / Math.max(radius, 1)
      vx += -dy * swirlFactor
      vy += dx * swirlFactor
    }
  }

  return { vx, vy }
}

/**
 * 按视口面积计算合适的粒子数：桌面端有星空密度，移动端自动降载。
 */
export function computeParticleCount(width: number, height: number): number {
  const area = Math.max(width, 0) * Math.max(height, 0)
  const raw = Math.round(area / 5200)
  return Math.max(120, Math.min(440, raw))
}
