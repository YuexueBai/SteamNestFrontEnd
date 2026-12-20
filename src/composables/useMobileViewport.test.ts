import { effectScope } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { MOBILE_VIEWPORT_QUERY, useMobileViewport } from './useMobileViewport'

type ChangeListener = (event: MediaQueryListEvent) => void

function installModernMatchMedia(initialMatches: boolean) {
  const listeners = new Set<ChangeListener>()
  const addEventListener = vi.fn((_type: string, listener: ChangeListener) => {
    listeners.add(listener)
  })
  const removeEventListener = vi.fn((_type: string, listener: ChangeListener) => {
    listeners.delete(listener)
  })
  const mediaQuery = {
    matches: initialMatches,
    media: MOBILE_VIEWPORT_QUERY,
    addEventListener,
    removeEventListener,
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }
  const matchMedia = vi.fn((query: string) => {
    expect(query).toBe(MOBILE_VIEWPORT_QUERY)
    return mediaQuery
  })
  vi.stubGlobal('window', { matchMedia })
  return {
    matchMedia,
    addEventListener,
    removeEventListener,
    setMatches(next: boolean): void {
      mediaQuery.matches = next
      for (const listener of [...listeners]) listener({ matches: next } as MediaQueryListEvent)
    },
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useMobileViewport', () => {
  it('没有 window 或 matchMedia 时安全返回 false', () => {
    vi.stubGlobal('window', undefined)
    expect(useMobileViewport().value).toBe(false)

    vi.stubGlobal('window', {})
    expect(useMobileViewport().value).toBe(false)
  })

  it('读取初始匹配结果并响应媒体查询 change 事件', () => {
    const mock = installModernMatchMedia(true)
    const matches = useMobileViewport()
    expect(mock.matchMedia).toHaveBeenCalledWith(MOBILE_VIEWPORT_QUERY)
    expect(matches.value).toBe(true)

    mock.setMatches(false)
    expect(matches.value).toBe(false)

    mock.setMatches(true)
    expect(matches.value).toBe(true)
  })

  it('作用域销毁时解绑监听器', () => {
    const mock = installModernMatchMedia(false)
    const scope = effectScope()
    let matches: Readonly<{ value: boolean }> | undefined
    scope.run(() => {
      matches = useMobileViewport()
    })
    const listener = mock.addEventListener.mock.calls[0]?.[1]
    expect(listener).toBeDefined()
    expect(mock.addEventListener).toHaveBeenCalledWith('change', listener)

    scope.stop()
    expect(mock.removeEventListener).toHaveBeenCalledWith('change', listener)
    mock.setMatches(true)
    expect(matches?.value).toBe(false)
  })

  it('仅提供 addListener/removeListener 的旧浏览器回退仍生效', () => {
    const listeners = new Set<ChangeListener>()
    const addListener = vi.fn((listener: ChangeListener) => listeners.add(listener))
    const removeListener = vi.fn((listener: ChangeListener) => listeners.delete(listener))
    const mediaQuery = { matches: false, media: MOBILE_VIEWPORT_QUERY, addListener, removeListener }
    vi.stubGlobal('window', { matchMedia: vi.fn(() => mediaQuery) })

    const scope = effectScope()
    let matches: Readonly<{ value: boolean }> | undefined
    scope.run(() => {
      matches = useMobileViewport()
    })
    const listener = addListener.mock.calls[0]?.[0]
    expect(listener).toBeDefined()
    for (const item of [...listeners]) item({ matches: true } as MediaQueryListEvent)
    expect(matches?.value).toBe(true)

    scope.stop()
    expect(removeListener).toHaveBeenCalledWith(listener)
  })
})
