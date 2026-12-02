/**
 * 引用计数页面滚动锁：彻底解决多弹层（如绑定遮罩 → 登录遮罩）切换时
 * 互相覆盖 `document.body.style.overflow` 的竞态问题。
 */

let lockCount = 0
let savedOverflow = ''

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
    if (lockCount === 0) {
      document.body.style.overflow = savedOverflow
    }
  }
}
