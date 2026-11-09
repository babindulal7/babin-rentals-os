// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CopyIntelValue } from '../CopyIntelValue'

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true
const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard')

afterEach(() => {
  if (clipboardDescriptor) Object.defineProperty(navigator, 'clipboard', clipboardDescriptor)
  else Reflect.deleteProperty(navigator, 'clipboard')
})

describe('copy preview values', () => {
  it('copies the displayed value and confirms success', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const container = document.createElement('div')
    const root = createRoot(container)
    await act(async () => root.render(<CopyIntelValue value="BK-123" label="Booking number" />))
    expect(container.querySelector('button')?.getAttribute('aria-label')).toBe('Copy booking number')
    await act(async () => container.querySelector('button')?.click())
    expect(writeText).toHaveBeenCalledWith('BK-123')
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Booking number copied.')
    await act(async () => root.unmount())
  })

  it('offers a manual fallback when clipboard access is unavailable', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
    const container = document.createElement('div')
    const root = createRoot(container)
    await act(async () => root.render(<CopyIntelValue value="123" label="Phone number" />))
    await act(async () => container.querySelector('button')?.click())
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Select the text to copy it.')
    await act(async () => root.unmount())
  })
})
