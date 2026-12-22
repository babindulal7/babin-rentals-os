/**
 * OS-BUG-03 — one failed Today section must not hide the others, and must never
 * read as a zero.
 *
 * Reported: "Task cockpit could not be loaded: Could not load damage approvals:
 * column damage_findings_v.declined_at does not exist". The approvals read threw
 * out of `fetchRoleTaskMetrics`, so the WHOLE cockpit for a Manager / Owner / Admin
 * collapsed into one red line. Worse, three other reads swallowed their errors and
 * showed a confident 0 (a failed at-risk or low-stock read looked like "nothing
 * at risk"), and an empty approvals list was shown as 3.
 *
 * Live path only: `VITE_DATA_SOURCE` is stubbed to `live` and the database edge is a
 * fake that returns exactly what PostgREST returns for each case.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Reply = { data?: unknown; count?: number | null; error?: { message: string } | null }
const replies: { atRisk: Reply; bookings: Reply; lowStock: Reply } = {
  atRisk: { count: 0, error: null },
  bookings: { count: 4, error: null },
  lowStock: { data: [], error: null },
}
const fetchApprovals = vi.fn()

vi.mock('../../supabase', () => {
  const builder = (reply: () => Reply) => {
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'is', 'eq', 'in', 'gte', 'lte', 'not', 'or', 'order', 'range', 'limit']) b[m] = () => b
    b['then'] = (resolve: (v: Reply) => unknown) => Promise.resolve(reply()).then(resolve)
    return b
  }
  return {
    supabase: {
      from: (table: string) => builder(() => (table === 'booking_at_risk' ? replies.atRisk : replies.bookings)),
      rpc: (name: string) => Promise.resolve(name === 'get_low_stock_alerts' ? replies.lowStock : { data: null, error: null }),
    },
  }
})
vi.mock('../approvals', () => ({ fetchApprovals: (...a: unknown[]) => fetchApprovals(...a) }))

const APPROVALS_READ_ERROR = 'Could not load damage approvals: request timed out'

describe('fetchRoleTaskMetrics — live sections fail independently (OS-BUG-03)', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_DATA_SOURCE', 'live')
    replies.atRisk = { count: 0, error: null }
    replies.bookings = { count: 4, error: null }
    replies.lowStock = { data: [{ id: 1 }, { id: 2 }], error: null }
    fetchApprovals.mockReset()
  })
  afterEach(() => vi.unstubAllEnvs())

  it.each(['Owner', 'Admin', 'Manager'] as const)('%s: a failing approvals read leaves the rest of the cockpit and names the failure', async (role) => {
    fetchApprovals.mockRejectedValue(new Error(APPROVALS_READ_ERROR))
    const { fetchRoleTaskMetrics } = await import('../roleTasks')
    const metrics = await fetchRoleTaskMetrics(role)
    const section = role === 'Manager' ? metrics.manager : metrics.owner
    expect(section).toBeDefined()
    expect(section?.approvalsWaitingCount).toBeNull()
    expect(metrics.unavailable?.approvals).toBe(APPROVALS_READ_ERROR)
    // The unrelated, healthy section still carries its real value.
    expect(section?.lowStockCount).toBe(2)
    expect(metrics.unavailable?.lowStock).toBeUndefined()
  })

  it.each(['Owner', 'Manager'] as const)('%s: no pending approvals is 0, not a made-up 3', async (role) => {
    fetchApprovals.mockResolvedValue([])
    const { fetchRoleTaskMetrics } = await import('../roleTasks')
    const metrics = await fetchRoleTaskMetrics(role)
    const section = role === 'Manager' ? metrics.manager : metrics.owner
    expect(section?.approvalsWaitingCount).toBe(0)
    expect(metrics.unavailable?.approvals).toBeUndefined()
  })

  it('counts the pending approvals it was given', async () => {
    fetchApprovals.mockResolvedValue([{ id: 'a' }, { id: 'b' }])
    const { fetchRoleTaskMetrics } = await import('../roleTasks')
    expect((await fetchRoleTaskMetrics('Owner')).owner?.approvalsWaitingCount).toBe(2)
  })

  it('a failed at-risk read is "unavailable", never a confident 0', async () => {
    fetchApprovals.mockResolvedValue([])
    replies.atRisk = { count: null, error: { message: 'permission denied for table booking_at_risk' } }
    const { fetchRoleTaskMetrics } = await import('../roleTasks')
    const metrics = await fetchRoleTaskMetrics('Coordinator')
    expect(metrics.unavailable?.atRisk).toContain('permission denied')
    expect(metrics.coordinator?.atRiskCount).toBeUndefined()
  })

  it('a failed low-stock read is "unavailable", never a confident 0', async () => {
    fetchApprovals.mockResolvedValue([])
    replies.lowStock = { data: null, error: { message: 'function get_low_stock_alerts() does not exist' } }
    const { fetchRoleTaskMetrics } = await import('../roleTasks')
    const metrics = await fetchRoleTaskMetrics('Owner')
    expect(metrics.unavailable?.lowStock).toContain('does not exist')
    expect(metrics.owner?.lowStockCount).toBeUndefined()
  })

  it('Warehouse: a failed queue count is "unavailable", not 0 packs / 0 handovers / 0 returns', async () => {
    replies.bookings = { count: null, error: { message: 'JWT expired' } }
    const { fetchRoleTaskMetrics } = await import('../roleTasks')
    const metrics = await fetchRoleTaskMetrics('Warehouse')
    expect(metrics.unavailable?.queues).toContain('JWT expired')
  })

  it('Warehouse: healthy counts are reported as read', async () => {
    const { fetchRoleTaskMetrics } = await import('../roleTasks')
    const metrics = await fetchRoleTaskMetrics('Warehouse')
    expect(metrics.unavailable).toBeUndefined()
    expect(metrics.warehouse?.packCount).toBe(4)
  })
})
