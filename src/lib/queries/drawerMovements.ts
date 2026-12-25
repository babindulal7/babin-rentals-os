import { supabase } from '../supabase'
import { rupees, type Paisa } from '../money'
import { moneyChannel, paymentsInPeriod } from './finance'
import type { Database } from '../../types/supabase'

type Channel = Database['public']['Enums']['payment_channel_group']

/** Cash that entered or left the drawer on one calendar day and is not a rental payment (R-1223.5, O-108). */
export interface DrawerMovements {
  depositCashIn: Paisa
  depositCashOut: Paisa
  /** Cash rental payments given back or corrected that day. */
  refundCashOut: Paisa
  /** Deposits, refunds and corrections with neither a method nor an account, so not counted as cash. */
  withoutMethod: Paisa
}

interface MoneyRow {
  id: string
  amount: number | string
  notes: string | null
  bank_accounts: { channel_group: Channel } | null
}
type DepositRow = MoneyRow & { movement_type: string }
interface ReversalRow {
  id: string
  amount: number | string
  payments: Pick<MoneyRow, 'notes' | 'bank_accounts'> | null
}

const PAGE = 1000

/** Every row, or an error: a signed figure is never a sum over part of the day. */
async function readAll<T>(what: string, page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1)
    if (error || !Array.isArray(data)) throw new Error(`Daily closing cannot be computed: ${what} could not be read. ${error?.message ?? ''}`.trim())
    rows.push(...(data as T[]))
    if (data.length < PAGE) return rows
  }
}

export async function fetchDrawerMovements(dayAd: string): Promise<DrawerMovements> {
  // The ledger's own calendar day, the same bounds as the payments beside it.
  const { fromAd, toAd } = paymentsInPeriod(dayAd, dayAd).dateRange as { fromAd: string; toAd: string }
  const [deposits, refunds, reversals] = await Promise.all([
    readAll<DepositRow>('deposits', (from, to) =>
      supabase.from('deposit_movements').select('id, movement_type, amount, notes, bank_accounts ( channel_group )')
        .in('movement_type', ['Received', 'Released']).gte('created_at', fromAd).lte('created_at', toAd).order('id').range(from, to)),
    readAll<MoneyRow>('refunds', (from, to) =>
      supabase.from('payments').select('id, amount, notes, bank_accounts ( channel_group )')
        .eq('payment_type', 'Refund').eq('status', 'Received').gte('payment_date', fromAd).lte('payment_date', toAd).order('id').range(from, to)),
    readAll<ReversalRow>('payment corrections', (from, to) =>
      supabase.from('payment_reversals').select('id, amount, payments ( notes, bank_accounts ( channel_group ) )')
        .gte('reversed_at', fromAd).lte('reversed_at', toAd).order('id').range(from, to)),
  ])

  const channel = (row: Pick<MoneyRow, 'notes' | 'bank_accounts'> | null) => moneyChannel(row?.bank_accounts?.channel_group, row?.notes)
  const total = (rows: readonly { amount: number | string }[]) => rows.reduce((sum, row) => sum + rupees(Number(row.amount)), 0) as Paisa
  const cash = deposits.filter((d) => channel(d) === 'Cash')
  return {
    depositCashIn: total(cash.filter((d) => d.movement_type === 'Received')),
    depositCashOut: total(cash.filter((d) => d.movement_type === 'Released')),
    refundCashOut: total([...refunds.filter((r) => channel(r) === 'Cash'), ...reversals.filter((r) => channel(r.payments) === 'Cash')]),
    withoutMethod: total([
      ...deposits.filter((d) => channel(d) === null),
      ...refunds.filter((r) => channel(r) === null),
      ...reversals.filter((r) => channel(r.payments) === null),
    ]),
  }
}
