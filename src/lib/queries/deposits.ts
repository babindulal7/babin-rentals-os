import { supabase } from '../supabase'
import { rupees, type Paisa } from '../money'
import type { DepositMovementType } from '../../types/database'

/**
 * The refundable deposit of one booking and its movements. Law 5: a deposit is the client's money, held apart from the
 * invoice, so nothing here is ever added to Rental Total, Paid or Outstanding.
 * Money-blind roles read zero rows (RLS); callers ask only when the viewer may see booking money.
 */
export interface DepositMovementRow {
  id: string
  movementNo: string
  type: DepositMovementType
  amount: Paisa
  /** "Cash", "Fonepay"… as chosen when it was recorded; null on older rows. */
  method: string | null
  reference: string | null
  createdAt: string
}

export interface BookingDeposit {
  received: Paisa
  refunded: Paisa
  applied: Paisa
  held: Paisa
  movements: DepositMovementRow[]
}

const toPaisa = (value: number | string | null | undefined): Paisa => rupees(Number(value ?? 0))

export async function readBookingDeposit(bookingId: string): Promise<BookingDeposit> {
  const deposits = await supabase.from('security_deposits')
    .select('id, received_amount, refunded_amount, applied_amount').eq('booking_id', bookingId).limit(1)
  if (deposits.error) throw new Error(`Could not read the deposit: ${deposits.error.message}`)
  const row = deposits.data?.[0]
  if (!row) return { received: 0 as Paisa, refunded: 0 as Paisa, applied: 0 as Paisa, held: 0 as Paisa, movements: [] }

  const moves = await supabase.from('deposit_movements')
    .select('id, movement_no, movement_type, amount, notes, transaction_ref, created_at')
    .eq('security_deposit_id', row.id).order('created_at', { ascending: true })
  if (moves.error) throw new Error(`Could not read the deposit movements: ${moves.error.message}`)

  const received = toPaisa(row.received_amount)
  const refunded = toPaisa(row.refunded_amount)
  const applied = toPaisa(row.applied_amount)
  return {
    received, refunded, applied,
    held: Math.max(0, received - refunded - applied) as Paisa,
    movements: (moves.data ?? []).map((m) => ({
      id: m.id,
      movementNo: m.movement_no,
      type: m.movement_type,
      amount: toPaisa(m.amount),
      method: /^Method: ([^\n]+)/.exec(m.notes ?? '')?.[1]?.trim() ?? null,
      reference: m.transaction_ref,
      createdAt: m.created_at,
    })),
  }
}

/**
 * What may still be taken. The same rule as record_security_deposit (0362), which has the last word: money given back
 * before the return can be taken again; after the return a refund ends the deposit.
 */
export function depositStillDue(required: number | null, deposit: BookingDeposit, stage: string): Paisa {
  const givenBack = stage === 'Returned' || stage === 'Closed' ? 0 : deposit.refunded
  return Math.max(0, (required ?? 0) - (deposit.received - givenBack)) as Paisa
}

/** A deposit is taken on a confirmed rental that is neither cancelled nor closed (0362). */
export function canTakeDepositAt(stage: string, isCancelled: boolean): boolean {
  return !isCancelled && stage !== 'Quote' && stage !== 'Closed'
}
