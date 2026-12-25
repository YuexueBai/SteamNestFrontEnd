import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  acquireBackgroundPause,
  GLOBAL_MAX_FPS,
  getMotionBudgetState,
  setupMotionBudget,
  subscribeMotionState,
} from './motionBudget'

type Listener = () => void
function createEmitter() {
  const listeners = new Map<string, Set<Listener>>()
  return {
    addEventListener(event: string, listener: Listener) {
      const bucket = listeners.get(event) ?? new Set<Listener>()
      bucket.add(listener)
      listeners.set(event, bucket)
    },
    removeEventListener(event: string, listener: Listener) {
      listeners.get(event)?.delete(listener)
    },
    emit(event: string) {
      for (const listener of [...(listeners.get(event) ?? [])]) listener()
    },
  }
}

describe('motionBudget', () => {
  let fakeWindow: ReturnType<typeof createEmitter>
  let fakeDocument: ReturnType<typeof createEmitter> & {
    hidden: boolean
    activeElement: { tagName: string } | null
    documentElement: { dataset: Record<string, string | undefined> }
    hasFocus: () => boolean
  }
  let dispose: (() => void) | null = null

  beforeEach(() => {
    fakeWindow = createEmitter()
    fakeDocument = {
      ...createEmitter(),
      hidden: false,
      activeElement: null,
      documentElement: { dataset: {} },
      hasFocus: () => true,
    }
    vi.stubGlobal('window', fakeWindow)
    vi.stubGlobal('document', fakeDocument)
    dispose = setupMotionBudget()
  })

  afterEach(() => {
    dispose?.()
    dispose = null
    vi.unstubAllGlobals()
  })

  it('caps global motion at 30 FPS', () => {
    expect(GLOBAL_MAX_FPS).toBe(30)
  })

  it('pauses global motion on blur and restores it on focus', () => {
    const snapshots: boolean[] = []
    const unsubscribe = subscribeMotionState((state) => snapshots.push(state.windowPaused))
    fakeWindow.emit('blur')
    expect(getMotionBudgetState()).toEqual({ windowPaused: true, backgroundPaused: true })
    expect(fakeDocument.documentElement.dataset.motionPaused).toBe('true')
    fakeWindow.emit('focus')
    expect(getMotionBudgetState()).toEqual({ windowPaused: false, backgroundPaused: false })
    expect(fakeDocument.documentElement.dataset.motionPaused).toBeUndefined()
    expect(snapshots).toEqual([false, true, false])
    unsubscribe()
  })

  it('ignores blur caused by focusing an in-page iframe', () => {
    fakeDocument.activeElement = { tagName: 'IFRAME' }
    fakeWindow.emit('blur')
    expect(getMotionBudgetState()).toEqual({ windowPaused: false, backgroundPaused: false })
  })

  it('pauses only the background for nested modal layers', () => {
    const releaseA = acquireBackgroundPause()
    const releaseB = acquireBackgroundPause()
    expect(getMotionBudgetState()).toEqual({ windowPaused: false, backgroundPaused: true })
    expect(fakeDocument.documentElement.dataset.motionPaused).toBeUndefined()
    releaseA()
    releaseA()
    expect(getMotionBudgetState().backgroundPaused).toBe(true)
    releaseB()
    expect(getMotionBudgetState()).toEqual({ windowPaused: false, backgroundPaused: false })
  })
})
