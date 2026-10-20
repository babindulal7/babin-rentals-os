// @vitest-environment jsdom
/**
 * The approvals queue page: the five states, who sees which button, and that an
 * in-row decision goes through `setExpenseStatus` as a compare-and-set. The read
 * and the write are controllable stubs; the engine under test is the real one.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import type { SystemRole } from '../../../types/database'
import type { ApprovalItem, ApprovalSource } from '../../../lib/approvals'
import { rupees } from '../../../lib/money'

const state = vi.hoisted(() => ({
  role: 'Manager' as SystemRole,
  userId: 'u-me',
  online: true,
  read: (() => Promise.resolve({ items: [], sources: [] })) as () => Promise<unknown>,
}))

vi.mock('../../../lib/supabase', () => ({ IS_MOCK: true, supabase: {} }))
vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({ user: { id: state.userId, name: 'Me', role: state.role } }),
}))
vi.mock('../../../lib/network', () => ({ useNetwork: () => state.online }))
vi.mock('../../../lib/queries/approvals', async (orig) => ({
  ...(await orig<typeof import('../../../lib/queries/approvals')>()),
  listPendingApprovals: vi.fn(() => state.read()),
}))
vi.mock('../../../lib/queries/finance', async (orig) => ({
  ...(await orig<typeof import('../../../lib/queries/finance')>()),
  setExpenseStatus: vi.fn(() => Promise.resolve({})),
}))

window.matchMedia = ((q: string) => ({
  matches: false, media: q, onchange: null,
  addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
})) as unknown as typeof window.matchMedia
;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

const { default: ApprovalsQueue } = await import('../ApprovalsQueue')
const { listPendingApprovals } = await import('../../../lib/queries/approvals')
const { setExpenseStatus } = await import('../../../lib/queries/finance')

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()

const mk = (over: Partial<ApprovalItem> & { source?: ApprovalSource } = {}): ApprovalItem => ({
  key: 'expense:e1',
  source: 'expense',
  id: 'e1',
  ref: 'EXP-1',
  title: 'Pump House — Diesel',
  detail: 'Fuel',
  raisedBy: 'Sita',
  raisedById: 'u-sita',
  raisedAtAd: hoursAgo(2),
  amount: rupees(4500),
  href: '/finance?tab=expenses',
  tier: 'Manager',
  ...over,
})

const own = mk({ key: 'expense:e-own', id: 'e-own', ref: 'EXP-2', raisedById: 'u-me', raisedBy: 'Me' })
const big = mk({ key: 'expense:e-big', id: 'e-big', ref: 'EXP-3', amount: rupees(25000), tier: 'Owner' })
const old = mk({ key: 'expense:e-old', id: 'e-old', ref: 'EXP-4', raisedAtAd: hoursAgo(30) })
const purchase = mk({ key: 'purchase:p1', id: 'p1', source: 'purchase', ref: 'PR-4', title: '2 × Atomos Ninja', detail: 'Demand · High', href: '/inventory/purchase-requests', amount: rupees(90000) })
const damage = mk({ key: 'damage:d1', id: 'd1', source: 'damage', ref: 'Cooke S4 · SN7', title: 'Scratch — Deep scratch', detail: 'Severity: Moderate', href: '/inventory?tab=maintenance', amount: null })

const queue = (items: ApprovalItem[], sources: ApprovalSource[] = ['expense', 'purchase', 'damage']) =>
  () => Promise.resolve({ items, sources })

let container: HTMLDivElement
let root: Root
async function render() {
  await act(async () => root.render(<MemoryRouter><ApprovalsQueue /></MemoryRouter>))
}
const text = () => container.textContent ?? ''
const buttons = () => [...container.querySelectorAll('button')]
const byLabel = (label: string) => buttons().find((b) => b.getAttribute('aria-label') === label)
const retry = () => buttons().find((b) => b.textContent?.trim() === 'Retry')

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  state.role = 'Manager'
  state.userId = 'u-me'
  state.online = true
  state.read = queue([])
  vi.mocked(listPendingApprovals).mockClear()
  vi.mocked(setExpenseStatus).mockClear()
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('restricted', () => {
  it.each(['Warehouse', 'Technician', 'Driver', 'Client', 'Coordinator'] as const)('%s is refused and the read is never sent', async (role) => {
    state.role = role
    await render()
    expect(text()).toContain('Access restricted')
    expect(listPendingApprovals).not.toHaveBeenCalled()
  })
})

describe('the five states', () => {
  it('loading', async () => {
    state.read = () => new Promise(() => {})
    await render()
    expect(text()).toContain('Loading approvals…')
  })

  it('a failing read draws banner + Retry — never "nothing is waiting" — and Retry recovers', async () => {
    state.read = () => Promise.reject(new Error('500 Internal Server Error'))
    await render()
    expect(text()).toContain('Could not load approvals')
    expect(text()).toContain('500 Internal Server Error')
    expect(text()).not.toContain('Nothing is waiting')

    state.read = queue([])
    await act(async () => retry()?.click())
    expect(text()).toContain('Nothing is waiting for approval')
  })

  it('nothing pending is the empty state', async () => {
    await render()
    expect(text()).toContain('Nothing is waiting for approval')
  })
})

describe('the list', () => {
  it('counts what is yours, what waits on someone else, and what is overdue', async () => {
    state.read = queue([mk(), own, big, old])
    await render()
    const kpi = (label: string) => {
      let el = [...container.querySelectorAll('*')].find((n) => n.children.length === 0 && n.textContent === label) ?? null
      // Climb to the card: the first ancestor that holds more than the label itself.
      while (el && el.textContent === label) el = el.parentElement
      return el?.textContent ?? ''
    }
    expect(kpi('Waiting for you')).toContain('2')
    expect(kpi('Waiting on others')).toContain('2')
    expect(kpi('Overdue (24 h+)')).toContain('1')
  })

  it('offers Approve and Reject on an expense that is yours to decide', async () => {
    state.read = queue([mk()])
    await render()
    expect(byLabel('Approve EXP-1')).toBeDefined()
    expect(byLabel('Reject EXP-1')).toBeDefined()
  })

  it('never offers a decision on your own submission, and says why', async () => {
    state.read = queue([own])
    await render()
    expect(byLabel('Approve EXP-2')).toBeUndefined()
    expect(text()).toContain('You raised this, so someone else has to approve it.')
  })

  it('an Owner-tier expense waits on the Owner for a Manager', async () => {
    state.read = queue([big])
    await render()
    expect(byLabel('Approve EXP-3')).toBeUndefined()
    expect(text()).toContain('Needs the Owner')
  })

  it('the Owner may decide that same expense', async () => {
    state.role = 'Owner'
    state.read = queue([big])
    await render()
    expect(byLabel('Approve EXP-3')).toBeDefined()
  })

  it('a purchase request and a damage charge open their own screen — no in-row decision', async () => {
    state.read = queue([purchase, damage])
    await render()
    expect(byLabel('Approve PR-4')).toBeUndefined()
    expect(byLabel('Approve Cooke S4 · SN7')).toBeUndefined()
    const links = [...container.querySelectorAll('a')].map((a) => [a.getAttribute('aria-label'), a.getAttribute('href'), a.textContent])
    expect(links).toContainEqual(['Open PR-4', '/inventory/purchase-requests', 'Review and decide'])
    expect(links).toContainEqual(['Open Cooke S4 · SN7', '/inventory?tab=maintenance', 'Review and decide'])
  })

  it('a damage finding with no figure yet says so instead of printing Rs 0', async () => {
    state.read = queue([damage])
    await render()
    expect(text()).toContain('Amount not entered')
    expect(text()).not.toContain('Rs 0')
  })

  it('offline, nothing is decidable and the page says so', async () => {
    state.online = false
    state.read = queue([mk()])
    await render()
    expect(byLabel('Approve EXP-1')).toBeUndefined()
    expect(text()).toContain('You are offline. Approvals need a connection.')
  })

  it('marks an overdue row in words, not colour alone', async () => {
    state.read = queue([old])
    await render()
    expect(text()).toMatch(/Overdue · raised 30 h ago/)
  })

  it('filters by source, and hides the chips when a role is shown only one source', async () => {
    state.read = queue([mk(), purchase])
    await render()
    const chip = (starts: string) => buttons().find((b) => b.textContent?.startsWith(starts))
    expect(chip('All 2')).toBeDefined()
    await act(async () => chip('Purchases')?.click())
    expect(text()).toContain('PR-4')
    expect(text()).not.toContain('EXP-1')

    act(() => root.unmount())
    root = createRoot(container)
    state.role = 'Accounts'
    state.read = queue([mk()], ['expense'])
    await render()
    expect(buttons().some((b) => b.textContent?.startsWith('All '))).toBe(false)
  })

  it('states plainly which approvals are not in the queue yet', async () => {
    state.read = queue([mk()])
    await render()
    expect(text()).toContain('Not in this queue yet: timesheets, late-fee waivers and stock transfers')
  })
})

describe('deciding an expense from the row', () => {
  it('Approve is one tap and is a compare-and-set from Pending Approval; the list reloads', async () => {
    state.read = queue([mk()])
    await render()
    await act(async () => byLabel('Approve EXP-1')?.click())
    expect(setExpenseStatus).toHaveBeenCalledWith('e1', 'Pending Approval', 'Approved')
    expect(listPendingApprovals).toHaveBeenCalledTimes(2)
  })

  it('Reject asks first, and only the confirm writes', async () => {
    state.read = queue([mk()])
    await render()
    await act(async () => byLabel('Reject EXP-1')?.click())
    expect(setExpenseStatus).not.toHaveBeenCalled()
    const dialog = document.querySelector('[role="dialog"]')!
    expect(dialog.textContent).toContain('Reject EXP-1?')
    const confirm = [...dialog.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Reject')!
    await act(async () => confirm.click())
    expect(setExpenseStatus).toHaveBeenCalledWith('e1', 'Pending Approval', 'Rejected')
  })

  it('a stale click shows the reason inline, keeps the list, and writes nothing else', async () => {
    vi.mocked(setExpenseStatus).mockRejectedValueOnce(new Error('This expense is no longer Pending Approval, so it was not changed.'))
    state.read = queue([mk()])
    await render()
    await act(async () => byLabel('Approve EXP-1')?.click())
    expect(text()).toContain('EXP-1 was not changed')
    expect(text()).toContain('no longer Pending Approval')
    expect(text()).toContain('Pump House — Diesel')
  })
})
