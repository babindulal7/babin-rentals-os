// @vitest-environment jsdom
/**
 * Today's one approvals line: absent for a role that decides nothing (and its
 * read never sent), absent when nothing waits, present with the right words when
 * something does, and an honest inline error when the read fails.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import type { SystemRole } from '../../../types/database'
import type { ApprovalItem } from '../../../lib/approvals'
import { rupees } from '../../../lib/money'

const state = vi.hoisted(() => ({
  role: 'Manager' as SystemRole,
  online: true,
  read: (() => Promise.resolve({ items: [], sources: [] })) as () => Promise<unknown>,
}))

vi.mock('../../../lib/supabase', () => ({ IS_MOCK: true, supabase: {} }))
vi.mock('../../../lib/auth', () => ({ useAuth: () => ({ user: { id: 'u-me', name: 'Me', role: state.role } }) }))
vi.mock('../../../lib/network', () => ({ useNetwork: () => state.online }))
vi.mock('../../../lib/queries/approvals', async (orig) => ({
  ...(await orig<typeof import('../../../lib/queries/approvals')>()),
  listPendingApprovals: vi.fn(() => state.read()),
}))
;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

const { default: ApprovalsWaitingRow } = await import('../ApprovalsWaitingRow')
const { listPendingApprovals } = await import('../../../lib/queries/approvals')

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()
const mk = (key: string, over: Partial<ApprovalItem> = {}): ApprovalItem => ({
  key, source: 'expense', id: key, ref: key.toUpperCase(), title: 't', detail: 'd',
  raisedBy: 'Sita', raisedById: 'u-sita', raisedAtAd: hoursAgo(2), amount: rupees(100),
  href: '/finance?tab=expenses', tier: 'Manager', ...over,
})

let container: HTMLDivElement
let root: Root
async function render() {
  await act(async () => root.render(<MemoryRouter><ApprovalsWaitingRow /></MemoryRouter>))
}
const text = () => container.textContent ?? ''

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  state.role = 'Manager'
  state.online = true
  state.read = () => Promise.resolve({ items: [], sources: [] })
  vi.mocked(listPendingApprovals).mockClear()
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('ApprovalsWaitingRow', () => {
  it.each(['Warehouse', 'Technician', 'Driver', 'Client', 'Coordinator'] as const)('%s sees nothing and sends no read', async (role) => {
    state.role = role
    await render()
    expect(container.innerHTML).toBe('')
    expect(listPendingApprovals).not.toHaveBeenCalled()
  })

  it('draws nothing when nothing is waiting for this person', async () => {
    await render()
    expect(container.innerHTML).toBe('')
  })

  it('does not count what the viewer raised, or what is above their rank', async () => {
    state.read = () => Promise.resolve({ items: [mk('own', { raisedById: 'u-me' }), mk('big', { tier: 'Owner' })], sources: ['expense'] })
    await render()
    expect(container.innerHTML).toBe('')
  })

  it('says how many are waiting, one tap from the queue', async () => {
    state.read = () => Promise.resolve({ items: [mk('a'), mk('b'), mk('c', { tier: 'Owner' })], sources: ['expense'] })
    await render()
    expect(text()).toContain('2 approvals are waiting for you')
    expect(container.querySelector('a')?.getAttribute('href')).toBe('/approvals')
  })

  it('uses the singular for one, and names the overdue ones', async () => {
    state.read = () => Promise.resolve({ items: [mk('a', { raisedAtAd: hoursAgo(30) })], sources: ['expense'] })
    await render()
    expect(text()).toContain('1 approval is waiting for you')
    expect(text()).toContain('1 overdue')
  })

  it('a failed read is an inline error with Retry, not a missing row that reads as "nothing waiting"', async () => {
    state.read = () => Promise.reject(new Error('503 Service Unavailable'))
    await render()
    expect(text()).toContain('Could not check approvals')
    expect(text()).toContain('503 Service Unavailable')
    const retry = [...container.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Retry')
    expect(retry).toBeDefined()

    state.read = () => Promise.resolve({ items: [mk('a')], sources: ['expense'] })
    await act(async () => retry?.click())
    expect(text()).toContain('1 approval is waiting for you')
  })
})
