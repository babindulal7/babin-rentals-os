import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  getExpenseReportsSummary,
  EXPENSES,
  CATEGORIES,
  BRANCHES,
  totalsOf,
} from '../expenseReports'
import { fakeSupabase, type FakeCall, type TableAnswer } from './fakeSupabase'

const state = vi.hoisted(() => ({ client: null as unknown as { from: (table: string) => unknown } }))
vi.mock('../../supabase', () => ({
  supabase: { from: (table: string) => state.client.from(table) },
}))

let calls: FakeCall[] = []
function useExpenses(answer: TableAnswer) {
  const fake = fakeSupabase({ expenses: answer })
  state.client = fake.client
  calls = fake.calls
}

describe('expenseReports queries', () => {
  beforeEach(() => {
    useExpenses([])
  })

  it('re-exports canonical categories and branches', () => {
    expect(CATEGORIES.length).toBeGreaterThan(0)
    expect(BRANCHES.length).toBeGreaterThan(0)
    expect(EXPENSES.length).toBeGreaterThan(0)
  })

  it('calculates totals of canonical expenses correctly', () => {
    const totals = totalsOf(EXPENSES)
    expect(totals.paid).toBeGreaterThan(0)
    expect(totals.pending).toBeGreaterThanOrEqual(0)
    expect(totals.total).toBe(totals.paid + totals.pending)
  })

  it('loads an empty expense summary with 0 spend when the read returns no rows', async () => {
    const summary = await getExpenseReportsSummary()
    expect(summary.rows).toEqual([])
    expect(summary.categories).toEqual(CATEGORIES)
    expect(summary.branches).toEqual(BRANCHES)
    expect(summary.totalSpent).toBe(0)
    expect(summary.pendingApproval).toBe(0)
  })

  it('throws on a failed read rather than reporting an empty ledger', async () => {
    useExpenses({ error: 'permission denied for table expenses' })
    await expect(getExpenseReportsSummary()).rejects.toThrow('permission denied for table expenses')
  })

  it('maps expenses and computes totals when rows present', async () => {
    useExpenses([
      {
        id: 'exp-1',
        expense_no: 'EXP-2026-0001',
        amount: 5000,
        status: 'Paid',
        expense_date: '2026-08-01',
        description: 'Office supplies',
        vendor_name: 'Stationery Hub',
      },
    ])

    const summary = await getExpenseReportsSummary()
    expect(summary.rows.length).toBe(1)
    expect(summary.rows[0]?.id).toBe('EXP-2026-0001')
    expect(summary.totalSpent).toBe(500000)
  })

  it('reads every expense beyond the PostgREST page boundary before summing', async () => {
    useExpenses(Array.from({ length: 501 }, (_, index) => ({
      expense_no: `EXP-${index}`,
      amount: '10.25',
      status: 'Paid',
      expense_date: '2026-08-01',
      description: 'Synthetic expense',
      vendor_name: 'Synthetic vendor',
    })))

    const summary = await getExpenseReportsSummary()
    expect(summary.rows).toHaveLength(501)
    expect(summary.totalSpent).toBe(513525)
    expect(calls.filter((call) => call.method === 'range').map((call) => call.args)).toEqual([
      [0, 499],
      [500, 999],
      [501, 1000],
    ])
  })

  it.each([null, 'not-money', '90071992547409.92'])('refuses invalid or unsafe source amounts: %s', async (amount) => {
    useExpenses([{
      expense_no: 'EXP-invalid',
      amount,
      status: 'Paid',
      expense_date: '2026-08-01',
      description: 'Synthetic expense',
      vendor_name: 'Synthetic vendor',
    }])
    await expect(getExpenseReportsSummary()).rejects.toThrow(/expense amount/i)
  })
})
