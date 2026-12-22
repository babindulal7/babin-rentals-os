import { supabase } from '../supabase'
import { castRow } from './queryTypes'
import { completeReportRead, rowsOf } from './reportSupport'
import {
  EXPENSES,
  CATEGORIES,
  EXPENSE_STATUSES,
  PAYMENT_METHODS,
  BRANCHES,
  STATUS_TOKEN,
  PERIOD,
  RECURRING,
  SEED_ERRORS,
  QUICK_ACTIONS,
  QUICK_ACTIONS_MORE,
  totalsOf,
  budgetOf,
  byCategory,
  toSlices,
  type ExpenseRow,
} from '../../data/expenseReports'
import { parseMoney, type Paisa } from '../money'

export {
  EXPENSES,
  CATEGORIES,
  EXPENSE_STATUSES,
  PAYMENT_METHODS,
  BRANCHES,
  STATUS_TOKEN,
  PERIOD,
  RECURRING,
  SEED_ERRORS,
  QUICK_ACTIONS,
  QUICK_ACTIONS_MORE,
  totalsOf,
  budgetOf,
  byCategory,
  toSlices,
}

export type { ExpenseRow }

export interface ExpenseReportsSummary {
  rows: ExpenseRow[]
  categories: typeof CATEGORIES
  branches: typeof BRANCHES
  totalSpent: Paisa
  pendingApproval: Paisa
}

/**
 * Queries PostgreSQL database for expenses and financial reporting data.
 */
export async function getExpenseReportsSummary(): Promise<ExpenseReportsSummary> {
  // RULING 2026-10-15: a failed read throws, so Expense Reports draws Error +
  // Retry. It resolved to zero rows, which the page drew as "no expenses" — an
  // outage presented as an empty ledger. Revert = restore the try/catch and the
  // `if (error)` branch returning the empty summary.
  const result = await completeReportRead(
    supabase
      .from('expenses')
      .select('id, expense_no, amount, status, expense_date, description, vendor_name')
      .order('expense_date', { ascending: false }),
    'getExpenseReportsSummary failed',
  )
  const data = rowsOf<{
    id: string
    expense_no: string | null
    amount: number | string | null
    status: string | null
    expense_date: string
    description: string | null
    vendor_name: string | null
  }>(result, 'getExpenseReportsSummary failed')

  const rows: ExpenseRow[] = data.map((d) => {
    const rawAmount = String(d.amount ?? '')
    if (!/^\d+(?:\.\d{1,2})?$/.test(rawAmount)) throw new Error('Invalid expense amount in report source')
    const amountPaisa = parseMoney(rawAmount)
    if (amountPaisa === null || !Number.isSafeInteger(amountPaisa)) throw new Error('Expense amount exceeds safe paisa range')
    const r: ExpenseRow = {
      id: d.expense_no || d.id,
      // Fields not yet in the DB query — stubs, not seed values.
      // Extend the select() above when the DB columns are ready.
      billNo: null,
      date: new Date(d.expense_date),
      category: 'Miscellaneous',
      subCategory: 'Other',
      vendor: d.vendor_name || '-',
      vendorPan: null,
      description: d.description || '-',
      amount: amountPaisa,
      vat: null,
      method: 'Cash',
      methodDetail: '',
      status: (d.status as ExpenseRow['status']) || 'Draft',
      paidBy: null,
      submittedBy: '-',
      branch: 'Boudha (Head Office)',
      recurring: false,
      attachments: 0,
    }
    return r
  })

  const totals = totalsOf(rows)
  return {
    rows,
    categories: CATEGORIES,
    branches: BRANCHES,
    totalSpent: castRow<Paisa>(totals.paid),
    pendingApproval: castRow<Paisa>(totals.pending),
  }
}
