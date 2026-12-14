export interface BackoffPollingOptions {
  delays: readonly number[]
  shouldContinue: () => boolean
  onTick: () => Promise<void> | void
}
export interface BackoffPoller {
  start: () => void
  stop: () => void
  resetStep: () => void
  isActive: () => boolean
}
/** 统一的「页面隐藏休眠 + 退避/固定间隔」轮询控制器。 */
export function useBackoffPolling(options: BackoffPollingOptions): BackoffPoller {
  let timer: ReturnType<typeof setTimeout> | null = null
  let step = 0
  let running = false
  let waitingVisibility = false
  function nextDelay(): number { return options.delays.length === 0 ? 2500 : (options.delays[Math.min(step, options.delays.length - 1)] ?? 2500) }
  function clearTimer(): void {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }
  function detachVisibilityListener(): void {
    if (!waitingVisibility) return
    waitingVisibility = false
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', handleVisibilityChange)
  }
  function handleVisibilityChange(): void {
    if (typeof document === 'undefined' || document.hidden) return
    detachVisibilityListener()
    if (!running || !options.shouldContinue()) stop()
    else schedule()
  }
  function waitUntilVisible(): void {
    if (waitingVisibility || typeof document === 'undefined') return
    waitingVisibility = true
    document.addEventListener('visibilitychange', handleVisibilityChange)
  }
  function schedule(): void {
    clearTimer()
    if (!running || !options.shouldContinue()) return void (stop())
    // 页面隐藏时挂起定时器避免后台空转唤醒，待回到前台后再恢复轮询。
    if (typeof document !== 'undefined' && document.hidden) return void (waitUntilVisible())
    const delay = nextDelay()
    step += 1
    timer = setTimeout(() => {
      timer = null
      if (!running || !options.shouldContinue()) return void (stop())
      if (typeof document !== 'undefined' && document.hidden) return void (waitUntilVisible())
      void Promise.resolve(options.onTick()).finally(() => {
        if (running) schedule()
      })
    }, delay)
  }
  function stop(): void {
    running = false
    step = 0
    clearTimer()
    detachVisibilityListener()
  }
  return {
    start: () => {
      if (!options.shouldContinue()) return void (stop())
      if (running && (timer !== null || waitingVisibility)) return
      running = true
      schedule()
    },
    stop,
    resetStep: () => {
      step = 0
    },
    isActive: () => running,
  }
}