/**
 * OS-BUG-04 — a live dashboard figure is read from the database or it is marked unavailable.
 *
 * `fetchRoleTaskMetrics` used to assign hand-typed numbers (collected 142,500, owed 182,000, late 2,
 * blocked 3, utilisation 84%, 14 pickups …) to the Coordinator, Accounts, Manager, Owner, Driver and
 * Client cockpits, in live mode as well as mock mode, and presented them as measured.
 *
 * The test needs no inventory of those numbers. The database edge is faked with DISTINCTIVE answers
 * (11 bookings per stage, 13 low-stock alerts, 17 at-risk, 19 pending approvals — none equal to any typed figure). In live mode every number
 * anywhere in a role's metrics must be one of those answers; any other number was typed, not measured.
 * Booleans are not allowed either: "closing signed" has no source.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SystemRole } from '../../../types/database'

const replies = {
  atRisk: { count: 17, error: null as null | { message: string } },
  bookings: { count: 11, error: null as null | { message: string } },
  lowStock: { data: Array.from({ length: 13 }, (_, i) => ({ id: i })) as unknown, error: null as null | { message: string } },
}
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

const MEASURED = new Set([11, 13, 17, 19])

/** Every number (and boolean) reachable in a value, with its path. */
function leaves(value: unknown, path = ''): Array<{ path: string; value: number | boolean }> {
  if (typeof value === 'number' || typeof value === 'boolean') return [{ path, value }]
  if (Array.isArray(value)) return value.flatMap((v, i) => leaves(v, `${path}[${i}]`))
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => leaves(v, path ? `${path}.${k}` : k))
  return []
}

const ROLES: SystemRole[] = ['Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts', 'Warehouse', 'Technician', 'Driver', 'Client']

describe('live cockpit figures are measured or unavailable (OS-BUG-04)', () => {
  beforeEach(() => vi.stubEnv('VITE_DATA_SOURCE', 'live'))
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
    expect(owner?.todayMoney).toBeNull()
    expect(owner?.businessPulse).toBeNull()
    expect(owner?.lateCount).toBeNull()
    expect(owner?.blockedCount).toBeNull()
    expect(owner?.damagedCount).toBeNull()
    const acc = (await fetchRoleTaskMetrics('Accounts')).accounts
    expect(acc).toMatchObject({ paymentsDueCount: null, paymentsDuePaisa: null, whoOwesCount: null, totalOwedPaisa: null, isDailyClosingSigned: null })
    const wh = (await fetchRoleTaskMetrics('Warehouse')).warehouse
    expect(wh?.earlyMorningReturnCount).toBeNull()
    expect(wh?.resetCount).toBeNull()
  })

  it('mock mode still shows its demo figures (the demo build is unchanged)', async () => {
    vi.stubEnv('VITE_DATA_SOURCE', 'mock')
    const { fetchRoleTaskMetrics } = await import('../roleTasks')
    const owner = await fetchRoleTaskMetrics('Owner')
    expect(owner.owner?.todayMoney).not.toBeNull()
    expect((await fetchRoleTaskMetrics('Accounts')).accounts?.paymentsDueCount).toBeGreaterThan(0)
  })
})
