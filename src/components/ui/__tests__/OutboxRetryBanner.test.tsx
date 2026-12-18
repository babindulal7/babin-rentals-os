// @vitest-environment jsdom
/**
 * bug-review #12 — failed offline work had no screen and no way back to
 * pending. The banner names how much of the operator's own work is stuck,
 * offers one verb-first action, and shows a failed retry inline.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

const queue = vi.hoisted(() => ({ failed: [] as Array<{ id: number }> }))
vi.mock('../../../lib/offlineQueue', () => ({
  getRetryableFailedMutations: vi.fn(async () => queue.failed),
  onQueueChange: vi.fn(() => () => {}),
}))
const retryFailedWork = vi.hoisted(() => vi.fn())
vi.mock('../../../lib/syncEngine', () => ({ syncEngine: { retryFailedWork } }))

import { OutboxRetryBanner } from '../OutboxRetryBanner'

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  queue.failed = []
  retryFailedWork.mockReset()
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

describe('OutboxRetryBanner (bug-review #12)', () => {
  it('renders nothing when no failed work is waiting', async () => {
    await act(async () => root.render(<OutboxRetryBanner />))
    expect(container.querySelector('[data-testid="outbox-retry-banner"]')).toBeNull()
  })

  it('names the stuck work and sends it again on Retry sync', async () => {
    queue.failed = [{ id: 1 }, { id: 2 }]
    retryFailedWork.mockImplementation(async () => {
      queue.failed = []
      return { retried: 2 }
    })
    await act(async () => root.render(<OutboxRetryBanner />))
    const banner = container.querySelector('[data-testid="outbox-retry-banner"]')
    expect(banner?.textContent).toContain('2 saved offline changes could not sync.')
    const button = container.querySelector<HTMLButtonElement>('[data-testid="outbox-retry-btn"]')
    expect(button?.textContent).toContain('Retry sync')
    await act(async () => button?.click())
    expect(retryFailedWork).toHaveBeenCalledTimes(1)
    expect(container.querySelector('[data-testid="outbox-retry-banner"]')).toBeNull()
  })

  it('shows a failed retry inline, next to the work', async () => {
    queue.failed = [{ id: 1 }]
    retryFailedWork.mockResolvedValue({ retried: 1, error: 'Sign in to synchronize saved work.' })
    await act(async () => root.render(<OutboxRetryBanner />))
    await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="outbox-retry-btn"]')?.click())
    expect(container.querySelector('[data-testid="outbox-retry-error"]')?.textContent)
      .toBe('Retry did not finish: Sign in to synchronize saved work.')
  })
})
