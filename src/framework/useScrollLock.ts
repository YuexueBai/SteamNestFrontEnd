let lockCount = 0
let savedOverflow = ''
/** 引用计数页面滚动锁：解决多弹层切换时互相覆盖 `document.body.style.overflow` 的竞态。 */
export function acquireScrollLock(): () => void {
  let released = false
  if (lockCount === 0) {
    savedOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  lockCount += 1
  return () => {
    if (released) return
    released = true
    lockCount = Math.max(0, lockCount - 1)
    if (lockCount === 0) document.body.style.overflow = savedOverflow
  }
}