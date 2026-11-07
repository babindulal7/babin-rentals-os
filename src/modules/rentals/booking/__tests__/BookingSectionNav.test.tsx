// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { BookingSectionNav } from '../BookingSectionNav'

let root: Root
let host: HTMLDivElement
;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
async function mount(canViewMoney = true, status = 'New booking') {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  const onJump = vi.fn()
  await act(async () => root.render(<BookingSectionNav canViewMoney={canViewMoney} onJump={onJump} status={status} />))
  return onJump
}
afterEach(async () => { if (root) await act(async () => root.unmount()); host?.remove() })

describe('shared booking sections', () => {
  it('keeps the same destinations while the booking changes from new to editing', async () => {
    const onJump = await mount()
    const labels = [...host.querySelectorAll('button')].map(button => button.textContent)
    await act(async () => root.render(<BookingSectionNav canViewMoney onJump={onJump} status="B-715 · Saved · Editing" />))
    expect([...host.querySelectorAll('button')].map(button => button.textContent)).toEqual(labels)
    expect(host.querySelector('[role="status"]')?.textContent).toBe('B-715 · Saved · Editing')
    const equipment = [...host.querySelectorAll('button')].find(button => button.textContent === 'Equipment')!
    await act(async () => equipment.click())
    expect(onJump).toHaveBeenCalledWith('section-2')
    expect(equipment.getAttribute('aria-current')).toBe('location')
  })

  it('omits pricing navigation for a money-blind role', async () => {
    await mount(false)
    const labels = [...host.querySelectorAll('button')].map(button => button.textContent)
    expect(labels).not.toContain('Pricing')
    expect(labels).toContain('Client & dates')
    expect(labels).toContain('Review')
  })
})
