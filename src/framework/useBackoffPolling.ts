export interface BackoffPollingOptions {
  /** 退避间隔序列（毫秒）；若为单元素数组则退化为固定间隔轮询。 */
  delays: readonly number[]
  /** 每次触发前判断是否仍应继续轮询；返回 false 时自动停止。 */
  shouldContinue: () => boolean
  /** 轮询回调；页面处于后台（document.hidden）时自动休眠，回到前台后立即恢复调度。 */
  onTick: () => Promise<void> | void
}

export interface BackoffPoller {
  start: () => void
  stop: () => void
  /** 重置退避步数（下次调度从 delays[0] 重新开始）。 */
  resetStep: () => void
  isActive: () => boolean
}

/**
 * 统一的「页面隐藏休眠 + 退避/固定间隔」轮询控制器：
 * 供订单状态跟踪、奖励交付轮询与支付宝扫码查单复用。
 */
export function useBackoffPolling(options: BackoffPollingOptions): BackoffPoller {
  let timer: ReturnType<typeof setTimeout> | null = null
  let step = 0
  let running = false
  let waitingVisibility = false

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

  function detachVisibilityListener(): void {
    if (!waitingVisibility) return
    waitingVisibility = false
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }

  function handleVisibilityChange(): void {
    if (typeof document === 'undefined' || document.hidden) return
    detachVisibilityListener()
    if (!running || !options.shouldContinue()) {
      stop()
      return
    }
    schedule()
  }

  function waitUntilVisible(): void {
    if (waitingVisibility || typeof document === 'undefined') return
    waitingVisibility = true
    document.addEventListener('visibilitychange', handleVisibilityChange)
  }

  function schedule(): void {
    clearTimer()
    if (!running || !options.shouldContinue()) {
      stop()
      return
    }
    // 页面隐藏时挂起定时器避免后台空转唤醒，待回到前台后再恢复轮询。
    if (typeof document !== 'undefined' && document.hidden) {
      waitUntilVisible()
      return
    }
    const delay = nextDelay()
    step += 1
    timer = setTimeout(() => {
      timer = null
      if (!running || !options.shouldContinue()) {
        stop()
        return
      }
      if (typeof document !== 'undefined' && document.hidden) {
        waitUntilVisible()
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
    if (running && (timer !== null || waitingVisibility)) return
    running = true
    schedule()
  }

  function stop(): void {
    running = false
    step = 0
    clearTimer()
    detachVisibilityListener()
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
