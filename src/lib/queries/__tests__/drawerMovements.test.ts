import { beforeEach, describe, expect, it, vi } from 'vitest'
import { rupees } from '../../money'

const tables = vi.hoisted(() => ({ rows: {} as Record<string, unknown[]>, error: null as string | null, calls: [] as unknown[][] }))
vi.mock('../../supabase', () => ({
  supabase: {
    from: (table: string) => {
      const q: Record<string, unknown> = {}
      for (const m of ['select', 'in', 'eq', 'gte', 'lte', 'order']) q[m] = (...args: unknown[]) => { tables.calls.push([table, m, ...args]); return q }
      q['range'] = async (from: number, to: number) => tables.error === table
        ? { data: null, error: { message: 'JWT expired' } }
        : { data: (tables.rows[table] ?? []).slice(from, to + 1), error: null }
      return q
    },
  },
}))
const { fetchDrawerMovements } = await import('../drawerMovements')

const cash = { notes: 'Method: Cash', bank_accounts: null }
beforeEach(() => { tables.rows = {}; tables.error = null; tables.calls = [] })

describe('fetchDrawerMovements (R-1223.5, O-108)', () => {
  it('adds up only cash, by account or by the method chosen', async () => {
    tables.rows = {
      deposit_movements: [
        { id: '1', movement_type: 'Received', amount: '5000.00', ...cash },
        { id: '2', movement_type: 'Received', amount: 700, notes: null, bank_accounts: { channel_group: 'Cash' } },
        { id: '3', movement_type: 'Received', amount: 900, notes: 'Method: Fonepay', bank_accounts: null },
        { id: '4', movement_type: 'Released', amount: 1000.5, ...cash },
        { id: '5', movement_type: 'Released', amount: 40, notes: null, bank_accounts: null },
      ],
      payments: [{ id: '6', amount: 200, ...cash }, { id: '7', amount: 999, notes: 'Method: Card', bank_accounts: null }],
      payment_reversals: [{ id: '8', amount: 100, payments: cash }, { id: '9', amount: 999, payments: null }],
    }
    expect(await fetchDrawerMovements('2026-12-23')).toEqual({
      depositCashIn: rupees(5700), depositCashOut: rupees(1000.5), refundCashOut: rupees(300), withoutMethod: rupees(1039),
    })
  })

  it('reads every row of a busy day, over the Kathmandu calendar day', async () => {
    tables.rows = { deposit_movements: Array.from({ length: 1001 }, (_, i) => ({ id: String(i), movement_type: 'Received', amount: 1, ...cash })) }
    expect((await fetchDrawerMovements('2026-12-23')).depositCashIn).toBe(rupees(1001))
    const from = tables.calls.find((c) => c[0] === 'deposit_movements' && c[1] === 'gte')!
    expect(new Date(String(from[3])).toISOString()).toBe('2026-12-22T18:15:00.000Z')
  })

  it.each(['deposit_movements', 'payments', 'payment_reversals'])('refuses a closing when %s cannot be read', async (table) => {
    tables.error = table
    await expect(fetchDrawerMovements('2026-12-23')).rejects.toThrow(/Daily closing cannot be computed/)
  })
})
