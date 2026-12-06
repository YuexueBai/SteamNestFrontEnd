import { computed } from 'vue'

export interface RingDotLoaderProps {
  /** 环状加载器整体尺寸（px） */
  size?: number
  /** 单个圆点直径（px） */
  dotSize?: number
}

export const RING_DOT_INDICES = [0, 1, 2, 3, 4, 5, 6, 7] as const

export function useRingDotLoaderLogic(props: Readonly<RingDotLoaderProps>) {
  const containerStyle = computed<Record<string, string>>(() => {
    const size = props.size ?? 28
    const dotSize = props.dotSize ?? 5
    const radius = Math.max((size - dotSize) / 2 - 1, 4)

    return {
      '--ring-loader-size': `${size}px`,
      '--ring-loader-dot': `${dotSize}px`,
      '--ring-loader-radius': `${radius}px`,
    }
  })

  return {
    dotIndices: RING_DOT_INDICES,
    containerStyle,
  }
}
