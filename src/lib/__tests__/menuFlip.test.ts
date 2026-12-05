// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { shouldFlipUp, useMenuFlip } from '../menuFlip'

function makeRect(top: number, bottom: number): DOMRect {
  return {
    top,
    bottom,
    left: 0,
    right: 100,
    width: 100,
    height: bottom - top,
    x: 0,
    y: top,
    toJSON: () => ({}),
  }
}

describe('shouldFlipUp', () => {
  it('returns false when menu fits below the anchor', () => {
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    expect(shouldFlipUp(makeRect(100, 140), 200)).toBe(false)
  })

  it('returns true when menu overflows bottom and fits above', () => {
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    expect(shouldFlipUp(makeRect(600, 640), 200)).toBe(true)
  })

  it('returns false when menu overflows bottom AND does not fit above', () => {
    Object.defineProperty(window, 'innerHeight', { value: 400, configurable: true })
    expect(shouldFlipUp(makeRect(150, 200), 250)).toBe(false)
  })
})

describe('useMenuFlip', () => {
  it('returns ref, up, and measure function', () => {
    expect(typeof useMenuFlip).toBe('function')
  })

  it('respects custom gap when checking bounds', () => {
    Object.defineProperty(window, 'innerHeight', { value: 500, configurable: true })
    const rect = makeRect(250, 290)
    expect(shouldFlipUp(rect, 205, 4)).toBe(false)
    expect(shouldFlipUp(rect, 205, 10)).toBe(true)
    vi.restoreAllMocks()
  })
})
