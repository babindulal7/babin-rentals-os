// @vitest-environment jsdom
// @ts-expect-error test env flag
globalThis.IS_REACT_ACT_ENVIRONMENT = true
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { DriverPaymentWarning } from '../DriverPaymentWarning'

const readFlag = vi.fn()
vi.mock('../../../lib/deliveryPaymentFlag', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/deliveryPaymentFlag')>()
  return { ...actual, fetchDeliveryPaymentOutstanding: (...args: unknown[]) => readFlag(...args) }
})

/* RULING 2026-11-09 (R-9.8): the warning reaches the driver with no amount shown. */
describe('DriverPaymentWarning (R-9.8)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    readFlag.mockReset()
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  async function mount(): Promise<void> {
    await act(async () => {
      root.render(<DriverPaymentWarning jobId="job-1" />)
    })
    await act(async () => {
      await Promise.resolve()
    })
  }

  it('shows the warning, with no figure, when payment is outstanding', async () => {
    readFlag.mockResolvedValue(true)
    await mount()
    expect(container.textContent).toContain('Payment outstanding on this booking.')
    expect(container.textContent).not.toMatch(/\d/)
    expect(container.textContent).not.toMatch(/Rs|NPR/i)
  })

  it('shows nothing when no payment is owed', async () => {
    readFlag.mockResolvedValue(false)
    await mount()
    expect(container.textContent).toBe('')
  })

  it('states that the status could not be read; a read error never reads as nothing owed', async () => {
    readFlag.mockRejectedValue(new Error('network'))
    await mount()
    expect(container.textContent).toContain('Payment status could not be read')
    expect(container.textContent).not.toContain('Payment outstanding')
  })
})
