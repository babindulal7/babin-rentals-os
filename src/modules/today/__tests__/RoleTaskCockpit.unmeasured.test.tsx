// @vitest-environment jsdom
/**
 * OS-BUG-04 (UI half) — a figure with no live source renders as "—" with a "not measured" note.
 * It does not render as a number, a money amount, a status claim or an urgency badge.
 */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import RoleTaskCockpit from '../RoleTaskCockpit'
import type { RoleTaskMetrics } from '../../../lib/queries/roleTasks'

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

const auth = vi.hoisted(() => ({ role: 'Owner' as string }))
const fetchMetrics = vi.hoisted(() => vi.fn())
vi.mock('../../../lib/auth', () => ({ useAuth: () => ({ user: { id: 'u-1', name: 'Test User', role: auth.role }, logout: vi.fn() }) }))
vi.mock('../../../lib/queries/roleTasks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/queries/roleTasks')>()),
  fetchRoleTaskMetrics: (...a: unknown[]) => fetchMetrics(...a),
}))

const LIVE: Record<string, RoleTaskMetrics> = {
  Owner: {
    role: 'Owner',
    owner: { approvalsWaitingCount: 4, todayMoney: null, lateCount: null, blockedCount: null, damagedCount: null, businessPulse: null },
  },
  Accounts: {
    role: 'Accounts',
    accounts: { paymentsDueCount: null, paymentsDuePaisa: null, whoOwesCount: null, totalOwedPaisa: null, isDailyClosingSigned: null },
  },
  Manager: {
    role: 'Manager',
    manager: { approvalsWaitingCount: 4, lateCount: null, blockedGearCount: null, todayMovementsCount: null },
  },
  Coordinator: {
    role: 'Coordinator',
    coordinator: { onlineRequestsCount: null, quotesWaitingCount: null, todayPickupsCount: null, todayReturnsCount: null, lateReturnsCount: null },
  },
  Warehouse: {
    role: 'Warehouse',
    warehouse: { packCount: 11, handoverCount: 11, returnCount: 11, earlyMorningReturnCount: null, resetCount: null, items: { urgentPacks: [], urgentReturns: [] } },
  },
  Driver: { role: 'Driver', driver: { scheduledDeliveriesCount: null, pendingPickupsCount: null, activeDropOffsCount: null } },
  Client: { role: 'Client', client: { activeRentalsCount: null, pendingRequestsCount: null, quotesToConfirmCount: null } },
}

describe('RoleTaskCockpit — unmeasured figures (OS-BUG-04)', () => {
  let container: HTMLDivElement
  let root: Root
  beforeEach(() => {
    fetchMetrics.mockReset()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })
  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })
  const mount = async (role: string) => {
    auth.role = role
    fetchMetrics.mockResolvedValue(LIVE[role])
    await act(async () => { root.render(<MemoryRouter><RoleTaskCockpit /></MemoryRouter>) })
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    return container.textContent ?? ''
  }

  it.each(['Owner', 'Accounts', 'Manager', 'Coordinator', 'Driver', 'Client'])('%s: unsourced figures show "—" and the note, never a number', async (role) => {
    const text = await mount(role)
    expect(text).toContain('Not measured yet')
    // No rupee amount of any kind, and no "null" / "NaN" leaking through string templates.
    expect(text).not.toMatch(/Rs\.?\s?[0-9]|रू|NPR\s?[0-9]/)
    expect(text).not.toMatch(/\bnull\b|NaN|undefined/)
    for (const card of container.querySelectorAll('.task-cockpit-card')) {
      if (/Not measured yet/.test(card.textContent ?? '')) expect(card.textContent).toContain('—')
    }
  })

  it('Accounts: an unknown closing state is not "Awaiting" or "Signed", and carries no action badge', async () => {
    const text = await mount('Accounts')
    expect(text).not.toMatch(/Awaiting|Signed|Action Needed|Complete/)
  })

  it('Owner: the measured approvals count still shows next to the unmeasured cards', async () => {
    await mount('Owner')
    const approvals = [...container.querySelectorAll('.task-cockpit-card')].find((c) => /Approvals Waiting/.test(c.textContent ?? ''))
    expect(approvals?.textContent).toContain('4')
    expect(approvals?.textContent).not.toContain('Not measured yet')
  })

  it('Warehouse: real queue counts show; the early-return note and the reset count are "—", not typed numbers', async () => {
    const text = await mount('Warehouse')
    expect(text).toContain('11')
    expect(text).not.toMatch(/due before 06:00|Early \(<6 AM\)/)
    const reset = [...container.querySelectorAll('.task-cockpit-card')].find((c) => /Reset/.test(c.textContent ?? ''))
    expect(reset?.textContent).toContain('—')
  })
})
