/**
 * OS-BUG-04 — a live dashboard figure is read from the database or it is marked unavailable.
 *
 * `fetchRoleTaskMetrics` used to assign hand-typed numbers (collected 142,500, owed 182,000, late 2,
 * blocked 3, utilisation 84%, 14 pickups …) to the Coordinator, Accounts, Manager, Owner, Driver and
 * Client cockpits, in live mode as well as mock mode, and presented them as measured.
 *
 * The test needs no inventory of those numbers. The database edge is faked with DISTINCTIVE answers
 * (11 bookings per stage, 13 low-stock alerts, 17 at-risk, 19 pending approvals — none equal to any typed figure). In live mode every number
 * anywhere in a role's metrics must be one of those answers or a deterministic sum of them; any other number was typed, not measured.
 * Booleans are not allowed either: "closing signed" has no source.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SystemRole } from '../../../types/database'

const replies = {
  atRisk: { count: 17, error: null as null | { message: string } },
  bookings: { count: 11, error: null as null | { message: string } },
  lowStock: { data: Array.from({ length: 13 }, (_, i) => ({ id: i })) as unknown, error: null as null | { message: string } },
  closingError: null as string | null,
  revenueError: null as string | null,
}
const queueCalls: unknown[][] = []
vi.mock('../../supabase', () => {
  const builder = (reply: () => unknown) => {
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'is', 'eq', 'in', 'order', 'limit']) b[m] = () => b
    b['then'] = (resolve: (v: unknown) => unknown) => Promise.resolve(reply()).then(resolve)
    return b
  }
  return {
    supabase: {
      from: (table: string) => builder(() => (table === 'booking_at_risk' ? replies.atRisk : replies.bookings)),
      rpc: () => Promise.resolve(replies.lowStock),
    },
  }
})
vi.mock('../approvals', () => ({ fetchApprovals: async () => Array.from({ length: 19 }, (_, i) => ({ id: i })) }))
vi.mock('../closing', () => ({
  fetchDailyClosing: async () => {
    if (replies.closingError) throw new Error(replies.closingError)
    return {
      collected: { total: 11 },
      receivablesTotal: 17,
      depositsHeld: 13,
      receivablesInvoiceCount: 11,
      clientsOwingCount: 13,
    }
  },
}))
vi.mock('../reportRevenueTrend', () => ({
  getIssuedRevenueTrend: async () => {
    if (replies.revenueError) throw new Error(replies.revenueError)
    return { totalPaisa: 19 }
  },
}))
vi.mock('../bookings', () => ({
  listBookings: async () => ({ total: 11 }),
  overdue: () => ({}),
  operationalToday: () => '2026-12-21',
  operationQueue: (...args: unknown[]) => { queueCalls.push(args); return {} },
  todaysIncoming: () => ({}),
  todaysOutgoing: () => ({}),
}))

// 22 is the Manager movement total derived from two independently measured 11-booking counts.
const MEASURED = new Set([11, 13, 17, 19, 22])

/** Every number (and boolean) reachable in a value, with its path. */
function leaves(value: unknown, path = ''): Array<{ path: string; value: number | boolean }> {
  if (typeof value === 'number' || typeof value === 'boolean') return [{ path, value }]
  if (Array.isArray(value)) return value.flatMap((v, i) => leaves(v, `${path}[${i}]`))
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => leaves(v, path ? `${path}.${k}` : k))
  return []
}

const ROLES: SystemRole[] = ['Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts', 'Warehouse', 'Technician', 'Driver', 'Client']

describe('floor queue counts keep carried-over work', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('counts each queue with no lower date bound, like the list the card opens', async () => {
    vi.stubEnv('VITE_DATA_SOURCE', 'live')
    vi.resetModules()
    queueCalls.length = 0
    const { fetchRoleTaskMetrics } = await import('../roleTasks')
    await fetchRoleTaskMetrics('Warehouse')
    expect(queueCalls).toEqual(['packing', 'handover', 'return', 'reset'].map((q) => [q, undefined, '2026-12-21']))
  })
})

describe('live cockpit figures are measured or unavailable (OS-BUG-04)', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_DATA_SOURCE', 'live')
    replies.closingError = null
    replies.revenueError = null
  })
  afterEach(() => vi.unstubAllEnvs())

  it.each(ROLES)('%s: every number in the live metrics came from the database', async (role) => {
    const { fetchRoleTaskMetrics } = await import('../roleTasks')
    const metrics = await fetchRoleTaskMetrics(role)
    const typed = leaves({ ...metrics, role: undefined }).filter((l) => typeof l.value === 'boolean' || !MEASURED.has(l.value))
    expect(typed, `typed (not measured) figures for ${role}: ${typed.map((t) => `${t.path}=${t.value}`).join(', ')}`).toEqual([])
  })

  it('the measured figures are still reported (the guard is not satisfied by deleting everything)', async () => {
    const { fetchRoleTaskMetrics } = await import('../roleTasks')
    const owner = await fetchRoleTaskMetrics('Owner')
    expect(owner.owner?.approvalsWaitingCount).toBe(19)
    expect(owner.owner?.lowStockCount).toBe(13)
    expect(owner.owner?.atRiskCount).toBe(17)
    const wh = await fetchRoleTaskMetrics('Warehouse')
    expect(wh.warehouse).toMatchObject({ packCount: 11, handoverCount: 11, returnCount: 11 })
    const co = await fetchRoleTaskMetrics('Coordinator')
    expect(co.coordinator?.atRiskCount).toBe(17)
  })

  it('an unsourced figure is null, so the card can say "not measured" (never 0)', async () => {
    const { fetchRoleTaskMetrics } = await import('../roleTasks')
    const owner = (await fetchRoleTaskMetrics('Owner')).owner
    expect(owner?.todayMoney).toEqual({ collectedPaisa: 11, owedPaisa: 17, depositsHeldPaisa: 13 })
    expect(owner?.businessPulse).toEqual({ revenueTodayPaisa: 19, fleetUtilizationPct: null })
    expect(owner?.lateCount).toBe(11)
    expect(owner?.blockedCount).toBeNull()
    expect(owner?.damagedCount).toBeNull()
    const acc = (await fetchRoleTaskMetrics('Accounts')).accounts
    expect(acc).toMatchObject({ paymentsDueCount: 11, paymentsDuePaisa: 17, whoOwesCount: 13, totalOwedPaisa: 17, isDailyClosingSigned: null })
    const wh = (await fetchRoleTaskMetrics('Warehouse')).warehouse
    expect(wh?.earlyMorningReturnCount).toBeNull()
    expect(wh?.resetCount).toBe(11)
  })

  it('a failed financial source stays unavailable and reports the read failure', async () => {
    replies.closingError = 'closing read failed'
    replies.revenueError = 'revenue read failed'
    const { fetchRoleTaskMetrics } = await import('../roleTasks')
    const accounts = await fetchRoleTaskMetrics('Accounts')
    expect(accounts.accounts).toMatchObject({ paymentsDueCount: null, paymentsDuePaisa: null, whoOwesCount: null, totalOwedPaisa: null })
    expect(accounts.unavailable?.financial).toContain('closing read failed')

    const owner = await fetchRoleTaskMetrics('Owner')
    expect(owner.owner?.todayMoney).toBeNull()
    expect(owner.owner?.businessPulse).toBeNull()
    expect(owner.unavailable?.financial).toContain('closing read failed')
    expect(owner.unavailable?.financial).toContain('revenue read failed')
  })

  it('mock mode still shows its demo figures (the demo build is unchanged)', async () => {
    vi.stubEnv('VITE_DATA_SOURCE', 'mock')
    const { fetchRoleTaskMetrics } = await import('../roleTasks')
    const owner = await fetchRoleTaskMetrics('Owner')
    expect(owner.owner?.todayMoney).not.toBeNull()
    expect((await fetchRoleTaskMetrics('Accounts')).accounts?.paymentsDueCount).toBeGreaterThan(0)
  })
})
