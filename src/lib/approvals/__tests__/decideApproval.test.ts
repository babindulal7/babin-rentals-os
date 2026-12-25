import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rupees } from '../../money'

/**
 * T12-07 — live mode. The bug was that a decision changed a list in memory, and
 * that a failed read showed sample approvals as if they were real.
 */
const db = vi.hoisted(() => ({
  tables: {} as Record<string, { data: unknown; error: { message: string } | null }>,
  reads: [] as string[],
}))

vi.mock('../../supabase', () => {
  const from = (table: string) => {
    db.reads.push(table)
    const result = () => db.tables[table] ?? { data: [], error: null }
    const chain: Record<string, unknown> = {
      then: (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(result()).then(ok, bad),
      maybeSingle: () => {
        const r = result()
        return Promise.resolve({ ...r, data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data })
      },
    }
    for (const m of ['select', 'eq', 'in', 'is', 'order', 'limit']) chain[m] = () => chain
    return chain
  }
  return { supabase: { from } }
})

const safeUpdate = vi.hoisted(() => vi.fn())
vi.mock('../../dataAccess', () => ({ safeUpdate, generateClientUuid: () => 'generated' }))
vi.mock('../../audit', () => ({ logAuditEvent: vi.fn().mockResolvedValue({ ok: true, error: null }) }))

const { decideApproval } = await import('../decideApproval')
const { fetchApprovals, canUserApprove } = await import('../../queries/approvals')

const UUID = '11111111-1111-4111-8111-111111111111'
const owner = { id: 'owner-1', name: 'Babin', role: 'Owner' as const }
const manager = { id: 'mgr-1', name: 'Pradeep', role: 'Manager' as const }
const finding = {
  id: 'f1', description: 'Cracked collar', estimated_cost: 8000, approval_state: 'Pending Approval',
  created_at: '2026-12-10T04:00:00Z', created_by: 'wh-1', approved_by: null, approved_at: null,
  declined_at: null as string | null, declined_by: null as string | null, decline_reason: null as string | null,
}
const purchase = {
  id: 'p1', pr_no: 'PR-2026-0012', product_id: 'prod-1', quantity: 2, total_estimated_cost: 49999,
  reason_type: 'Manual', status: 'Submitted', requested_by: 'co-1', approved_by: null, rejection_reason: null,
  created_at: '2026-12-11T04:00:00Z',
}
const WHY = 'Above the repair quote'

beforeEach(() => {
  vi.stubEnv('VITE_DATA_SOURCE', 'live')
  db.reads.length = 0
  db.tables = {
    damage_findings_v: { data: [finding], error: null },
    purchase_requests_v: { data: [purchase], error: null },
    purchase_requests: { data: [purchase], error: null },
    products_v: { data: [{ id: 'prod-1', name: 'Sony FX3' }], error: null },
    users: { data: [{ id: 'wh-1', full_name: 'Sagar', primary_role: 'Warehouse' }], error: null },
  }
  safeUpdate.mockReset()
})
afterEach(() => vi.unstubAllEnvs())

const load = async (type: string) => (await fetchApprovals()).find((i) => i.type === type)!

describe('live read', () => {
  it('reads real rows from the masked views, never the base table', async () => {
    const items = await fetchApprovals()
    expect(items.map((i) => i.entityId)).toEqual(['p1', 'f1'])
    // RULING 2026-12-23: Rs 8,000 is below the Rs 25,000 threshold, so a Manager decides it.
    expect(items[1]).toMatchObject({ amountPaisa: rupees(8000), requiredLevel: 'Manager', status: 'Pending' })
    expect(items[1]!.submittedBy).toEqual({ id: 'wh-1', name: 'Sagar', role: 'Warehouse' })
    expect(db.reads).not.toContain('damage_findings')
  })

  it('throws when a read fails, and shows no sample rows', async () => {
    db.tables['damage_findings_v'] = { data: null, error: { message: 'permission denied' } }
    await expect(fetchApprovals()).rejects.toThrow(/permission denied/)
  })

  it('an uncosted finding needs the Owner; a declined one is not pending', async () => {
    db.tables['damage_findings_v']!.data = [
      { ...finding, estimated_cost: null },
      { ...finding, id: 'f2', declined_at: '2026-12-12T04:00:00Z', declined_by: 'wh-1', decline_reason: WHY },
    ]
    const items = (await fetchApprovals()).filter((i) => i.type === 'damage_charge')
    expect(items[0]).toMatchObject({ amountPaisa: null, requiredLevel: 'Owner' })
    expect(items[1]).toMatchObject({ status: 'Declined', decisionReason: WHY })
  })

  it('purchases need the Owner from Rs 50,000', async () => {
    expect((await load('purchase_request')).requiredLevel).toBe('Manager')
    db.tables['purchase_requests_v']!.data = [{ ...purchase, total_estimated_cost: 50000 }]
    expect((await load('purchase_request')).requiredLevel).toBe('Owner')
  })
})

describe('a request once priced at Rs 50,000 or more (O-98)', () => {
  it('needs the Owner even after the price is lowered', async () => {
    db.tables['purchase_requests_v']!.data = [{ ...purchase, total_estimated_cost: 40000, owner_decision_required: true }]
    expect((await load('purchase_request')).requiredLevel).toBe('Owner')
  })
})

describe('who may decide matches the database', () => {
  it.each(['Admin', 'Accounts', 'Coordinator'] as const)('%s is not offered damage or purchases', async (role) => {
    for (const item of await fetchApprovals()) expect(canUserApprove(item, role, 'x').allowed).toBe(false)
  })
})

describe('decisions change the record', () => {
  it('approving damage writes the entered charge and the approver', async () => {
    safeUpdate.mockResolvedValue({ data: { approved_at: 'now', approved_by: 'owner-1' }, error: null })
    await decideApproval(await load('damage_charge'), owner, { decision: 'approve', note: '', chargePaisa: rupees(5000), clientUuid: UUID })
    expect(safeUpdate).toHaveBeenCalledWith('damage_findings', 'f1',
      expect.objectContaining({ approval_state: 'Approved', estimated_cost: 5000, approved_by: 'owner-1' }), UUID, expect.anything())
  })

  it('approving damage without a charge saves nothing', async () => {
    await expect(decideApproval(await load('damage_charge'), owner, { decision: 'approve', note: '', clientUuid: UUID }))
      .rejects.toThrow(/Enter the charge/)
    expect(safeUpdate).not.toHaveBeenCalled()
  })

  it('a Manager cannot raise the charge past the Owner threshold in the dialog', async () => {
    const item = { ...(await load('damage_charge')), requiredLevel: 'Manager' as const }
    await expect(decideApproval(item, manager, { decision: 'approve', note: '', chargePaisa: rupees(25000), clientUuid: UUID }, 'standard'))
      .rejects.toThrow(/requires Owner/)
    expect(safeUpdate).not.toHaveBeenCalled()
  })

  it('declining damage writes the reason only and confirms it by reading back', async () => {
    const item = await load('damage_charge')
    safeUpdate.mockImplementation(async () => {
      db.tables['damage_findings_v']!.data = [{ ...finding, declined_at: 'now', decline_reason: WHY }]
      return { data: { id: 'f1' }, error: null }
    })
    await decideApproval(item, owner, { decision: 'decline', note: ` ${WHY} `, clientUuid: UUID })
    expect(safeUpdate).toHaveBeenCalledWith('damage_findings', 'f1', { decline_reason: WHY }, UUID, expect.anything())
  })

  it('a decline the database did not keep is an error, never a success', async () => {
    safeUpdate.mockResolvedValue({ data: { id: 'f1' }, error: null })
    await expect(decideApproval(await load('damage_charge'), owner, { decision: 'decline', note: WHY, clientUuid: UUID }))
      .rejects.toThrow(/did not confirm/)
  })

  it('a database refusal reaches the caller', async () => {
    safeUpdate.mockResolvedValue({ data: null, error: new Error('GATE:gate.damage.decline_rank') })
    await expect(decideApproval(await load('damage_charge'), owner, { decision: 'decline', note: WHY, clientUuid: UUID }))
      .rejects.toThrow(/decline_rank/)
  })

  it('a finding somebody else decided meanwhile is not overwritten', async () => {
    const item = await load('damage_charge')
    db.tables['damage_findings_v']!.data = [{ ...finding, approval_state: 'Approved' }]
    await expect(decideApproval(item, owner, { decision: 'approve', note: '', chargePaisa: rupees(1), clientUuid: UUID }))
      .rejects.toThrow(/already decided/)
    expect(safeUpdate).not.toHaveBeenCalled()
  })

  it('declining a purchase writes Rejected with the reason', async () => {
    safeUpdate.mockResolvedValue({ data: { id: 'p1', pr_no: 'PR-2026-0012', status: 'Rejected' }, error: null })
    await decideApproval(await load('purchase_request'), manager, { decision: 'decline', note: WHY, clientUuid: UUID }, 'standard')
    expect(safeUpdate).toHaveBeenCalledWith('purchase_requests', 'p1',
      expect.objectContaining({ status: 'Rejected', rejection_reason: WHY }), UUID, expect.anything())
  })

  it('Owner routing and the short-reason rule both refuse before any write', async () => {
    const item = await load('damage_charge')
    await expect(decideApproval(item, manager, { decision: 'decline', note: WHY, clientUuid: UUID }, 'owner_only')).rejects.toThrow(/Owner/)
    await expect(decideApproval(item, owner, { decision: 'decline', note: 'too short', clientUuid: UUID })).rejects.toThrow(/10 characters/)
    expect(safeUpdate).not.toHaveBeenCalled()
  })

  it('a type with no database record says nothing was saved', async () => {
    const item = { ...(await load('damage_charge')), type: 'write_off' as const }
    await expect(decideApproval(item, owner, { decision: 'approve', note: '', clientUuid: UUID })).rejects.toThrow(/Nothing was saved/)
  })
})
