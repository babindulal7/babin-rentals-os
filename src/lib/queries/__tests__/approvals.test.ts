import { describe, it, expect, vi, beforeEach } from 'vitest'
import { rupees } from '../../money'

/**
 * `listPendingApprovals` against a stubbed client: which reads are sent for
 * which role, that every failed read throws (Law 16 — never an empty queue that
 * only looks empty), and the shape each source maps to.
 */

type Result = { data: unknown[] | null; error: { message: string } | null }

const tables = vi.hoisted(() => ({
  results: {} as Record<string, Result>,
  requested: [] as string[],
  filters: [] as Array<{ table: string; op: string; args: unknown[] }>,
}))

vi.mock('../../supabase', () => ({
  IS_MOCK: false,
  supabase: {
    from: (table: string) => {
      tables.requested.push(table)
      const chain: Record<string, unknown> = {}
      for (const op of ['select', 'eq', 'is', 'in', 'order', 'limit']) {
        chain[op] = (...args: unknown[]) => {
          tables.filters.push({ table, op, args })
          return chain
        }
      }
      chain['then'] = (resolve: (v: Result) => unknown, reject?: (e: unknown) => unknown) =>
        Promise.resolve(tables.results[table] ?? { data: [], error: null }).then(resolve, reject)
      return chain
    },
  },
}))

const { listPendingApprovals } = await import('../approvals')

const ok = (data: unknown[]): Result => ({ data, error: null })
const fail = (message = 'permission denied'): Result => ({ data: null, error: { message } })

beforeEach(() => {
  tables.results = {}
  tables.requested = []
  tables.filters = []
})

describe('which reads are sent', () => {
  it('a role that decides nothing here sends no request at all', async () => {
    for (const role of ['Warehouse', 'Technician', 'Driver', 'Client', 'Coordinator'] as const) {
      const out = await listPendingApprovals(role)
      expect(out).toEqual({ items: [], sources: [] })
    }
    expect(tables.requested).toEqual([])
  })

  it('Admin and Accounts read expenses (and the names of who raised them), not purchases or damage', async () => {
    for (const role of ['Admin', 'Accounts'] as const) {
      tables.requested = []
      const out = await listPendingApprovals(role)
      expect(out.sources).toEqual(['expense'])
      expect(tables.requested).toEqual(['expenses'])
    }
  })

  it('Owner and Manager read all three sources', async () => {
    await listPendingApprovals('Manager')
    expect(tables.requested).toEqual(expect.arrayContaining(['expenses', 'purchase_requests_v', 'damage_findings_v']))
  })

  it('reads only the pending state of each source, and leaves voided damage findings out', async () => {
    await listPendingApprovals('Owner')
    const eq = (table: string) => tables.filters.filter((f) => f.table === table && f.op === 'eq').map((f) => f.args)
    expect(eq('expenses')).toEqual([['status', 'Pending Approval']])
    expect(eq('purchase_requests_v')).toEqual([['status', 'Submitted']])
    expect(eq('damage_findings_v')).toEqual([['approval_state', 'Pending Approval']])
    expect(tables.filters).toContainEqual({ table: 'damage_findings_v', op: 'is', args: ['voided_at', null] })
  })

  it('never touches a base table the migrations revoke (products, product_units)', async () => {
    tables.results['damage_findings_v'] = ok([
      { id: 'd1', unit_id: 'un1', damage_type: 'Crack', description: 'Cracked', severity: 'Minor', estimated_cost: null, created_at: '2026-10-18T00:00:00Z', created_by: 'u1' },
    ])
    tables.results['product_units_v'] = ok([{ id: 'un1', serial_no: 'SN102', product_id: 'p1' }])
    tables.results['products_v'] = ok([{ id: 'p1', name: 'Sony FX3' }])
    await listPendingApprovals('Owner')
    expect(tables.requested).not.toContain('products')
    expect(tables.requested).not.toContain('product_units')
    expect(tables.requested).toContain('product_units_v')
    expect(tables.requested).toContain('products_v')
  })
})

describe('a failed read throws — it never becomes an empty queue', () => {
  it.each([
    ['expenses', 'could not read expenses'],
    ['purchase_requests_v', 'could not read purchase requests'],
    ['damage_findings_v', 'could not read damage findings'],
  ])('%s', async (table, message) => {
    tables.results[table] = fail('JWT expired')
    await expect(listPendingApprovals('Owner')).rejects.toThrow(new RegExp(`${message}: JWT expired`))
  })

  it('a failed name lookup throws too — an unnamed row is allowed, an unread one is not', async () => {
    tables.results['expenses'] = ok([
      { id: 'e1', expense_no: 'EXP-1', amount: 100, vendor_name: 'V', description: 'd', created_at: '2026-10-18T00:00:00Z', created_by: 'u1', expense_categories: null },
    ])
    tables.results['users'] = fail('denied')
    await expect(listPendingApprovals('Admin')).rejects.toThrow(/could not read who raised these: denied/)
  })
})

describe('mapping', () => {
  it('maps each source, sets the tier from the amount, and sorts oldest first across sources', async () => {
    tables.results['expenses'] = ok([
      { id: 'e-big', expense_no: 'EXP-9', amount: 25000, vendor_name: 'Rental House', description: 'Generator hire', created_at: '2026-10-18T10:00:00Z', created_by: 'u-sita', expense_categories: { name: 'Hire' } },
      { id: 'e-small', expense_no: 'EXP-8', amount: 4500.5, vendor_name: 'Pump', description: 'Diesel', created_at: '2026-10-19T10:00:00Z', created_by: null, expense_categories: null },
    ])
    tables.results['purchase_requests_v'] = ok([
      { id: 'p1', pr_no: 'PR-4', product_id: 'prod1', quantity: 2, total_estimated_cost: 90000, reason_type: 'Demand', urgency: 'High', requested_by: 'u-ram', created_at: '2026-10-17T10:00:00Z' },
    ])
    tables.results['damage_findings_v'] = ok([
      { id: 'd1', unit_id: 'un1', damage_type: 'Scratch', description: 'Deep scratch on barrel', severity: 'Moderate', estimated_cost: 12000, created_at: '2026-10-19T00:00:00Z', created_by: 'u-ram' },
    ])
    tables.results['products_v'] = ok([
      { id: 'prod1', name: 'Atomos Ninja' },
      { id: 'p-lens', name: 'Cooke S4' },
    ])
    tables.results['product_units_v'] = ok([{ id: 'un1', serial_no: 'SN7', product_id: 'p-lens' }])
    tables.results['users'] = ok([
      { id: 'u-sita', full_name: 'Sita' },
      { id: 'u-ram', full_name: 'Ram' },
    ])

    const { items } = await listPendingApprovals('Owner')

    expect(items.map((i) => i.key)).toEqual(['purchase:p1', 'expense:e-big', 'damage:d1', 'expense:e-small'])

    const big = items.find((i) => i.key === 'expense:e-big')!
    expect(big).toMatchObject({ ref: 'EXP-9', tier: 'Owner', amount: rupees(25000), raisedBy: 'Sita', raisedById: 'u-sita', detail: 'Hire' })

    const small = items.find((i) => i.key === 'expense:e-small')!
    expect(small).toMatchObject({ tier: 'Manager', amount: rupees(4500.5), raisedBy: null, raisedById: null, detail: 'Uncategorised' })

    expect(items.find((i) => i.key === 'purchase:p1')).toMatchObject({
      ref: 'PR-4',
      title: '2 × Atomos Ninja',
      tier: 'Manager',
      amount: rupees(90000),
      raisedBy: 'Ram',
      href: '/inventory/purchase-requests',
    })

    expect(items.find((i) => i.key === 'damage:d1')).toMatchObject({
      ref: 'Cooke S4 · SN7',
      tier: 'Manager',
      amount: rupees(12000),
      href: '/inventory?tab=maintenance',
    })
  })

  it('a damage finding with no figure yet keeps a null amount, not Rs 0', async () => {
    tables.results['damage_findings_v'] = ok([
      { id: 'd1', unit_id: 'un1', damage_type: 'Dent', description: 'Dented hood', severity: 'Minor', estimated_cost: null, created_at: '2026-10-19T00:00:00Z', created_by: 'u1' },
    ])
    const { items } = await listPendingApprovals('Manager')
    expect(items.find((i) => i.source === 'damage')?.amount).toBeNull()
  })

  it('a unit or product this session cannot read is named, never blank', async () => {
    tables.results['damage_findings_v'] = ok([
      { id: 'd1', unit_id: 'gone', damage_type: 'Dent', description: 'x', severity: 'Minor', estimated_cost: 1, created_at: '2026-10-19T00:00:00Z', created_by: 'u1' },
    ])
    const { items } = await listPendingApprovals('Manager')
    expect(items.find((i) => i.source === 'damage')?.ref).toBe('Unreadable unit')
  })
})
