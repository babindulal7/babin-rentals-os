// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stateStore: unknown[] = []
const effectCleanups: Array<() => void> = []

vi.mock('react', () => ({
  useState: (init: unknown) => {
    const val = typeof init === 'function' ? (init as () => unknown)() : init
    stateStore.push(val)
    return [val, vi.fn()]
  },
  useEffect: (fn: () => void | (() => void)) => {
    const cleanup = fn()
    if (typeof cleanup === 'function') effectCleanups.push(cleanup)
  },
}))

import { BREAKPOINT, FLOOR_UI_SCALE, useCapability, useTabularLayout, useViewport } from '../device'

describe('device capability & viewport hooks', () => {
  beforeEach(() => {
    stateStore.length = 0
    effectCleanups.length = 0
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: vi.fn((query: string) => ({
        matches: query === '(hover: hover)',
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
      })),
    })
  })

  it('exports shared BREAKPOINT and FLOOR_UI_SCALE constants', () => {
    expect(BREAKPOINT.phone).toBe(768)
    expect(BREAKPOINT.desktop).toBe(1280)
    expect(FLOOR_UI_SCALE).toBe(1.1)
  })

  it('reads viewport band from window.innerWidth', () => {
    Object.defineProperty(window, 'innerWidth', { value: 500, configurable: true })
    expect(useViewport()).toBe('phone')
    expect(useTabularLayout()).toBe(false)

    Object.defineProperty(window, 'innerWidth', { value: 1300, configurable: true })
    expect(useViewport()).toBe('desktop')
    expect(useTabularLayout()).toBe(true)
    effectCleanups.forEach((fn) => fn())
  })

  it('reads device capabilities from matchMedia', () => {
    const cap = useCapability()
    expect(cap).toEqual({
      coarsePointer: false,
      hasHover: true,
      standalone: false,
      reducedMotion: false,
    })
    effectCleanups.forEach((fn) => fn())
  })
})
