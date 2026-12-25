import { effectScope } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { MOBILE_VIEWPORT_QUERY, useMobileViewport } from './useMobileViewport'

type ChangeListener = (event: MediaQueryListEvent) => void

function installMatchMedia(initialMatches: boolean, options: { modern?: boolean } = {}) {
  const listeners = new Set<ChangeListener>()
  const modern = options.modern ?? true
  const mediaQuery = {
    matches: initialMatches,
    media: MOBILE_VIEWPORT_QUERY,
    addEventListener: vi.fn((_type: string, listener: ChangeListener) => listeners.add(listener)),
    removeEventListener: vi.fn((_type: string, listener: ChangeListener) => listeners.delete(listener)),
    addListener: vi.fn((listener: ChangeListener) => listeners.add(listener)),
    removeListener: vi.fn((listener: ChangeListener) => listeners.delete(listener)),
  }
  const matchMedia = vi.fn(() => mediaQuery)
  const queryWindow = modern
    ? { matchMedia }
    : { matchMedia: vi.fn(() => ({ matches: initialMatches, media: MOBILE_VIEWPORT_QUERY, addListener: mediaQuery.addListener, removeListener: mediaQuery.removeListener })) }
  vi.stubGlobal('window', queryWindow)
  return {
    matchMedia: queryWindow.matchMedia,
    mediaQuery,
    setMatches(next: boolean) {
      mediaQuery.matches = next
      for (const listener of [...listeners]) listener({ matches: next } as MediaQueryListEvent)
    },
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('useMobileViewport', () => {
  it('falls back to false without a browser matchMedia implementation', () => {
    vi.stubGlobal('window', undefined)
    expect(useMobileViewport().value).toBe(false)
    vi.stubGlobal('window', {})
    expect(useMobileViewport().value).toBe(false)
  })

  it('reacts to modern change events and removes the listener when its scope stops', () => {
    const mock = installMatchMedia(true)
    const scope = effectScope()
    let matches: Readonly<{ value: boolean }> | undefined
    scope.run(() => {
      matches = useMobileViewport()
    })
    expect(mock.matchMedia).toHaveBeenCalledWith(MOBILE_VIEWPORT_QUERY)
    expect(matches?.value).toBe(true)
    mock.setMatches(false)
    expect(matches?.value).toBe(false)

    scope.stop()
    mock.setMatches(true)
    expect(matches?.value).toBe(false)
    expect(mock.mediaQuery.removeEventListener).toHaveBeenCalledTimes(1)
  })

  it('supports legacy addListener/removeListener implementations', () => {
    const mock = installMatchMedia(false, { modern: false })
    const scope = effectScope()
    let matches: Readonly<{ value: boolean }> | undefined
    scope.run(() => {
      matches = useMobileViewport()
    })
    expect(matches?.value).toBe(false)
    expect(mock.mediaQuery.addListener).toHaveBeenCalledTimes(1)
    mock.setMatches(true)
    expect(matches?.value).toBe(true)
    scope.stop()
    expect(mock.mediaQuery.removeListener).toHaveBeenCalledTimes(1)
  })
})
