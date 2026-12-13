import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  acquireBackgroundPause,
  GLOBAL_MAX_FPS,
  getMotionBudgetState,
  setupMotionBudget,
  subscribeMotionState,
} from './motionBudget'

interface FakeEmitter {
  addEventListener: (event: string, cb: () => void) => void
  removeEventListener: (event: string, cb: () => void) => void
  emit: (event: string) => void
}

function createFakeEmitter(): FakeEmitter {
  const map = new Map<string, Set<() => void>>()
  return {
    addEventListener(event, cb) {
      let set = map.get(event)
      if (!set) {
        set = new Set()
        map.set(event, set)
      }
      set.add(cb)
    },
    removeEventListener(event, cb) {
      map.get(event)?.delete(cb)
    },
    emit(event) {
      for (const cb of map.get(event) ?? []) {
        cb()
      }
    },
  }
}

describe('motionBudget', () => {
  let fakeWindow: FakeEmitter
  let fakeDocument: FakeEmitter & {
    hidden: boolean
    activeElement: { tagName: string } | null
    documentElement: { dataset: Record<string, string | undefined> }
    hasFocus: () => boolean
  }
  let disposeBudget: (() => void) | null = null

  beforeEach(() => {
    fakeWindow = createFakeEmitter()
    fakeDocument = {
      ...createFakeEmitter(),
      hidden: false,
      activeElement: null,
      documentElement: { dataset: {} },
      hasFocus: () => true,
    }
    vi.stubGlobal('window', fakeWindow)
    vi.stubGlobal('document', fakeDocument)
    disposeBudget = setupMotionBudget()
  })

  afterEach(() => {
    disposeBudget?.()
    disposeBudget = null
    vi.unstubAllGlobals()
  })

  it('锁定全局最大帧率为 30 FPS', () => {
    expect(GLOBAL_MAX_FPS).toBe(30)
  })

  it('窗口失焦立即定格全局动效并同步 html[data-motion-paused]，重获焦点后恢复', () => {
    const snapshots: boolean[] = []
    const unsubscribe = subscribeMotionState((state) => {
      snapshots.push(state.windowPaused)
    })

    expect(getMotionBudgetState()).toEqual({ windowPaused: false, backgroundPaused: false })
    expect(fakeDocument.documentElement.dataset.motionPaused).toBeUndefined()

    fakeWindow.emit('blur')
    expect(getMotionBudgetState()).toEqual({ windowPaused: true, backgroundPaused: true })
    expect(fakeDocument.documentElement.dataset.motionPaused).toBe('true')

    fakeWindow.emit('focus')
    expect(getMotionBudgetState()).toEqual({ windowPaused: false, backgroundPaused: false })
    expect(fakeDocument.documentElement.dataset.motionPaused).toBeUndefined()
    expect(snapshots).toEqual([false, true, false])

    unsubscribe()
  })

  it('焦点进入页内 iframe（如支付宝内嵌扫码框）触发 blur 时不误冻弹窗动效', () => {
    fakeDocument.activeElement = { tagName: 'IFRAME' }
    fakeWindow.emit('blur')
    expect(getMotionBudgetState()).toEqual({ windowPaused: false, backgroundPaused: false })
    expect(fakeDocument.documentElement.dataset.motionPaused).toBeUndefined()
  })

  it('模态框引用计数仅暂停全屏背景，不冻结弹窗内 CSS 动画', () => {
    const releaseA = acquireBackgroundPause()
    const releaseB = acquireBackgroundPause()

    expect(getMotionBudgetState()).toEqual({ windowPaused: false, backgroundPaused: true })
    expect(fakeDocument.documentElement.dataset.motionPaused).toBeUndefined()

    releaseA()
    expect(getMotionBudgetState().backgroundPaused).toBe(true)

    releaseB()
    expect(getMotionBudgetState()).toEqual({ windowPaused: false, backgroundPaused: false })
  })
})
