export interface BackoffPollingOptions {
  /** 退避间隔序列（毫秒）；若为单元素数组则退化为固定间隔轮询。 */
  delays: readonly number[]
  /** 每次触发前判断是否仍应继续轮询；返回 false 时自动停止。 */
  shouldContinue: () => boolean
  /** 轮询回调；页面处于后台（document.hidden）时自动跳过并顺延下一次调度。 */
  onTick: () => Promise<void> | void
}

export interface BackoffPoller {
  /** 启动或重置退避计数并安排下一次轮询。 */
  start: () => void
  /** 停止当前已排期的轮询并重置退避步数。 */
  stop: () => void
  /** 重置退避步数（下次调度从 delays[0] 重新开始）。 */
  resetStep: () => void
  /** 是否处于活动轮询状态。 */
  isActive: () => boolean
}

/**
 * 统一的「页面隐藏跳过 + 退避/固定间隔」轮询控制器：
 * 供订单状态跟踪、奖励交付轮询与支付宝扫码查单复用。
 */
export function useBackoffPolling(options: BackoffPollingOptions): BackoffPoller {
  let timer: ReturnType<typeof setTimeout> | null = null
  let step = 0
  let running = false

  function nextDelay(): number {
    const delays = options.delays
    if (!delays.length) return 2500
    const index = Math.min(step, delays.length - 1)
    return delays[index]
  }

  function clearTimer(): void {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  function schedule(): void {
    clearTimer()
    if (!running || !options.shouldContinue()) {
      running = false
      step = 0
      return
    }
    const delay = nextDelay()
    step += 1
    timer = setTimeout(() => {
      timer = null
      if (!running || !options.shouldContinue()) {
        running = false
        step = 0
        return
      }
      if (typeof document !== 'undefined' && document.hidden) {
        schedule()
        return
      }
      void Promise.resolve(options.onTick()).finally(() => {
        if (running) schedule()
      })
    }, delay)
  }

  function start(): void {
    if (!options.shouldContinue()) {
      stop()
      return
    }
    if (running && timer !== null) return
    running = true
    schedule()
  }

  function stop(): void {
    running = false
    step = 0
    clearTimer()
  }

  function resetStep(): void {
    step = 0
  }

  return {
    start,
    stop,
    resetStep,
    isActive: () => running,
  }
}
