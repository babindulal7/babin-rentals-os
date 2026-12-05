// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { applyTextSize, readTextSize, scaleOf, TEXT_SIZE_KEY, TEXT_SIZES } from '../textSize'

describe('textSize', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.style.removeProperty('--ui-scale')
  })

  it('maps each TextSize key to its configured scale', () => {
    expect(scaleOf('compact')).toBe(0.9)
    expect(scaleOf('default')).toBe(1)
    expect(scaleOf('large')).toBe(1.15)
    expect(TEXT_SIZES).toHaveLength(3)
  })

  it('reads default when storage is empty or invalid', () => {
    expect(readTextSize()).toBe('default')
    localStorage.setItem(TEXT_SIZE_KEY, 'giant')
    expect(readTextSize()).toBe('default')
  })

  it('reads valid stored text size', () => {
    localStorage.setItem(TEXT_SIZE_KEY, 'large')
    expect(readTextSize()).toBe('large')
  })

  it('applies --ui-scale CSS variable and persists to localStorage', () => {
    applyTextSize('compact')
    expect(document.documentElement.style.getPropertyValue('--ui-scale')).toBe('0.9')
    expect(localStorage.getItem(TEXT_SIZE_KEY)).toBe('compact')
  })
})
