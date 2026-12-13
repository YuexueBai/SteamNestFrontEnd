/**
 * 全局动效帧率与失焦定格控制中心：
 * - 统一 30 FPS 全局帧率上限（与 `graphite.css` 的 `--sn-motion-fps` 保持一致）；
 * - 页面隐藏或窗口失焦时立即定格（同步写入 `html[data-motion-paused="true"]` 暂停全部 CSS 动画）；
 * - 模态弹窗打开时通过引用计数仅暂停底层背景，不影响弹窗内部的加载动画。
 */

export const GLOBAL_MAX_FPS = 30

export interface MotionBudgetState {
  /** 窗口失焦或标签页隐藏：全局定格（含背景与全部 CSS 动画）。 */
  windowPaused: boolean
  /** 仅暂停全屏背景（窗口暂停或存在打开的模态弹窗）。 */
  backgroundPaused: boolean
}

type MotionListener = (state: MotionBudgetState) => void

let initialized = false
let documentHidden = false
let windowBlurred = false
let modalPauseCount = 0

const listeners = new Set<MotionListener>()

function computeState(): MotionBudgetState {
  const windowPaused = documentHidden || windowBlurred
  return {
    windowPaused,
    backgroundPaused: windowPaused || modalPauseCount > 0,
  }
}

function syncDocumentMotionAttribute(windowPaused: boolean): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (windowPaused) {
    root.dataset.motionPaused = 'true'
  } else {
    delete root.dataset.motionPaused
  }
}

function broadcast(): void {
  const next = computeState()
  syncDocumentMotionAttribute(next.windowPaused)
  for (const listener of listeners) {
    listener(next)
  }
}

function handleVisibilityChange(): void {
  if (typeof document === 'undefined') return
  documentHidden = document.hidden
  if (!documentHidden && typeof document.hasFocus === 'function' && document.hasFocus()) {
    windowBlurred = false
  }
  broadcast()
}

function handleWindowBlur(): void {
  // 点击页内 iframe（如支付宝内嵌扫码框）会触发 window blur，但焦点仍在当前页，不应定格弹窗动效。
  if (typeof document !== 'undefined' && document.activeElement?.tagName === 'IFRAME') {
    return
  }
  if (windowBlurred) return
  windowBlurred = true
  broadcast()
}

function handleWindowFocus(): void {
  if (typeof document !== 'undefined') {
    documentHidden = document.hidden
  }
  if (!windowBlurred) {
    syncDocumentMotionAttribute(documentHidden)
    return
  }
  windowBlurred = false
  broadcast()
}

function handleWindowPointerDown(): void {
  if (!windowBlurred) return
  if (typeof document !== 'undefined' && document.hidden) return
  windowBlurred = false
  broadcast()
}

/** 挂载全局窗口失焦与标签页隐藏监听；返回卸载函数供测试或热重载清理。 */
export function setupMotionBudget(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => undefined
  }
  if (initialized) {
    return () => teardownMotionBudget()
  }

  initialized = true
  documentHidden = document.hidden
  // 首次打开页面时即使尚未点击视口也应正常播放，仅在显式收到 blur 或页面隐藏时定格。
  windowBlurred = false
  syncDocumentMotionAttribute(documentHidden)

  document.addEventListener('visibilitychange', handleVisibilityChange)
  window.addEventListener('blur', handleWindowBlur, { passive: true })
  window.addEventListener('focus', handleWindowFocus, { passive: true })
  window.addEventListener('pointerdown', handleWindowPointerDown, { passive: true })

  return () => teardownMotionBudget()
}

function teardownMotionBudget(): void {
  if (!initialized) return
  initialized = false
  documentHidden = false
  windowBlurred = false
  modalPauseCount = 0

  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', handleVisibilityChange)
    delete document.documentElement.dataset.motionPaused
  }
  if (typeof window !== 'undefined') {
    window.removeEventListener('blur', handleWindowBlur)
    window.removeEventListener('focus', handleWindowFocus)
    window.removeEventListener('pointerdown', handleWindowPointerDown)
  }
}

export function getMotionBudgetState(): MotionBudgetState {
  return computeState()
}

export function subscribeMotionState(listener: MotionListener): () => void {
  if (!initialized) {
    setupMotionBudget()
  }
  listeners.add(listener)
  listener(computeState())
  return () => {
    listeners.delete(listener)
  }
}

/** 引用计数式暂停全屏背景（供模态框遮挡期间使用，不暂停弹窗内 CSS 动画）。 */
export function acquireBackgroundPause(): () => void {
  modalPauseCount += 1
  if (modalPauseCount === 1) {
    broadcast()
  }
  let released = false
  return () => {
    if (released) return
    released = true
    modalPauseCount = Math.max(0, modalPauseCount - 1)
    if (modalPauseCount === 0) {
      broadcast()
    }
  }
}
