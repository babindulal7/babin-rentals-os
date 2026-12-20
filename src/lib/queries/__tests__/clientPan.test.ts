import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchClientPanVatMap } from '../clientPan'
import { listInvoices } from '../finance'

/**
 * The client PAN read (0324). The `supabase` module is replaced wholesale, as
 * `finance.test.ts` does. The fake answers per table, so the invoice list and
 * the PAN read can be told apart in one test.
 */
const db = vi.hoisted(() => {
  const state = {
    table: '',
    columns: '',
    calls: [] as Array<[string, ...unknown[]]>,
    rowsByTable: {} as Record<string, unknown[]>,
    error: null as { message: string } | null,
  }

  function reset(): void {
    state.table = ''
    state.columns = ''
    state.calls = []
    state.rowsByTable = {}
    state.error = null
  }

  const builder = {
    select(columns: string, options?: unknown) {
      state.columns = columns
      state.calls.push(['select', columns, options])
      return builder
    },
    in(column: string, values: readonly unknown[]) {
      state.calls.push(['in', column, [...values]])
      return builder
    },
    or(filters: string) {
      state.calls.push(['or', filters])
      return builder
    },
    gte(column: string, value: unknown) {
      state.calls.push(['gte', column, value])
      return builder
    },
    lte(column: string, value: unknown) {
      state.calls.push(['lte', column, value])
      return builder
    },
    is(column: string, value: unknown) {
      state.calls.push(['is', column, value])
      return builder
    },
    not(column: string, operator: string, value: unknown) {
      state.calls.push(['not', column, operator, value])
      return builder
    },
    order(column: string, options?: unknown) {
      state.calls.push(['order', column, options])
      return builder
    },
    range(from: number, to: number) {
      state.calls.push(['range', from, to])
      return builder
    },
    then(onFulfilled: (value: { data: unknown[] | null; error: { message: string } | null; count: number | null }) => unknown): void {
      onFulfilled({ data: state.rowsByTable[state.table] ?? [], error: state.error, count: null })
    },
  }

  const supabase = {
    from(table: string) {
      state.table = table
      return builder
    },
  }

  return { state, reset, supabase }
})

vi.mock('../../supabase', () => ({
  supabase: db.supabase,
}))

beforeEach(() => {
  db.reset()
})

const CLIENT_A = '11111111-1111-4111-8111-111111111111'
const CLIENT_B = '22222222-2222-4222-8222-222222222222'

describe('fetchClientPanVatMap', () => {
  it('reads client_directory_v, de-duplicates the ids, and returns each PAN keyed by client', async () => {
    db.state.rowsByTable.client_directory_v = [
      { id: CLIENT_A, pan_vat: '623587106' },
      { id: CLIENT_B, pan_vat: null },
    ]
    const map = await fetchClientPanVatMap([CLIENT_A, CLIENT_B, CLIENT_A])
    expect(db.state.table).toBe('client_directory_v')
    expect(db.state.calls).toContainEqual(['in', 'id', [CLIENT_A, CLIENT_B]])
    expect(map.get(CLIENT_A)).toBe('623587106')
    expect(map.get(CLIENT_B)).toBeNull()
  })

  it('asks in batches of at most 100 ids, so a long register stays a short request', async () => {
    db.state.rowsByTable.client_directory_v = []
    const ids = Array.from({ length: 250 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`)
    await fetchClientPanVatMap(ids)
    const batches = db.state.calls.filter((c) => c[0] === 'in').map((c) => (c[2] as string[]).length)
    expect(batches).toEqual([100, 100, 50])
  })

  it('makes no request for an empty list', async () => {
    const map = await fetchClientPanVatMap([])
    expect(map.size).toBe(0)
    expect(db.state.table).toBe('')
  })

  it('throws when the read fails, rather than printing a document with no PAN', async () => {
    db.state.error = { message: 'permission denied for table clients' }
    await expect(fetchClientPanVatMap([CLIENT_A])).rejects.toThrow('client PAN read failed: permission denied for table clients')
  })
})

describe('listInvoices attaches the PAN per client', () => {
  it('gives each invoice its own client PAN, and null where the view withholds it', async () => {
    db.state.rowsByTable.invoices = [
      {
        id: 'inv-1',
        invoice_no: 'INV-1',
        booking_id: 'bk-1',
        client_id: CLIENT_A,
        status: 'Issued',
        issue_date: '2026-12-01',
        due_date: '2026-12-15',
        currency: 'NPR',
        subtotal: 1000,
        discount_amount: 0,
        discount_percent: 0,
        taxable_amount: 1000,
        vat_rate: 13,
        vat_amount: 130,
        total_amount: 1130,
        paid_amount: 0,
        outstanding_amount: 1130,
        voided_at: null,
        void_reason: null,
        credit_note_no: null,
        notes: null,
        created_at: '2026-12-01T00:00:00+00:00',
        clients: { name: 'Himalaya Films' },
        bookings: { booking_no: 'B-1' },
      },
      {
        id: 'inv-2',
        invoice_no: 'INV-2',
        booking_id: 'bk-2',
        client_id: CLIENT_B,
        status: 'Issued',
        issue_date: '2026-12-02',
        due_date: '2026-12-16',
        currency: 'NPR',
        subtotal: 500,
        discount_amount: 0,
        discount_percent: 0,
        taxable_amount: 500,
        vat_rate: 13,
        vat_amount: 65,
        total_amount: 565,
        paid_amount: 0,
        outstanding_amount: 565,
        voided_at: null,
        void_reason: null,
        credit_note_no: null,
        notes: null,
        created_at: '2026-12-02T00:00:00+00:00',
        clients: { name: 'Sagarmatha Pictures' },
        bookings: { booking_no: 'B-2' },
      },
    ]
    db.state.rowsByTable.client_directory_v = [{ id: CLIENT_A, pan_vat: '623587106' }]

    const { rows } = await listInvoices()
    const byId = new Map(rows.map((r) => [r.id, r]))
    expect(byId.get('inv-1')?.clientPanVat).toBe('623587106')
    expect(byId.get('inv-2')?.clientPanVat).toBeNull()
  })
})

describe('no select string embeds clients.pan_vat (0324 revokes it from the API roles)', () => {
  it.each(['src/lib/queries/finance.ts', 'src/lib/bookingQuery.ts'])('%s', (file) => {
    const source = readFileSync(new URL(`../../../../${file}`, import.meta.url), 'utf8')
    // An embed of the base table names pan_vat inside the parentheses after `clients`.
    expect(source).not.toMatch(/clients\s*\([^)]*\bpan_vat\b/)
  })
})
