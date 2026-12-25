/**
 * RULING 2026-12-23 (R-1223.2, O-107): record a refundable security deposit received for a booking.
 *
 * The database function does the work in one transaction: role, branch, stage, the amount still due, duplicates, the
 * number and the audit entry. This action never writes a payment or an invoice (Law 5), and is never queued offline.
 */
import { createAction } from '../core'
import { EVENT_TYPES } from '../../events/eventBus'
import { supabase } from '../../lib/supabase'
import { rupees, toRupees, type Paisa } from '../../lib/money'
import type { PaymentMethodLabel } from '../../lib/queries/finance'

export type RecordDepositInput = {
  bookingId: string
  amountPaisa: Paisa
  method: PaymentMethodLabel
  bankAccountId?: string | undefined
  reference?: string | undefined
  /** Law 8: made once when the form opens and reused by every retry. */
  clientUuid: string
}

export type RecordDepositResult = {
  movementId: string
  movementNo: string
  bookingNo: string
  amountPaisa: Paisa
  heldPaisa: Paisa
  createdAt: string
}

export const recordDeposit = createAction<RecordDepositInput, RecordDepositResult>({
  name: 'RECORD_DEPOSIT',
  permissions: ['payment.create'],
  implemented: true,

  validate: (input) => {
    if (!input.bookingId) throw new Error('A deposit must name its booking.')
    if (!input.clientUuid) {
      throw new Error('This deposit carries no idempotency key, so a retry could record it twice. Nothing was sent.')
    }
    if (!Number.isInteger(input.amountPaisa) || input.amountPaisa <= 0) {
      throw new Error('Enter a deposit amount above zero, in whole paisa.')
    }
    if (!input.method) throw new Error('Choose how the deposit was paid.')
  },

  execute: async (input) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error('This device is offline. A deposit is not saved for later. Record it once you are back online.')
    }
    const { data, error, status } = await supabase.rpc('record_security_deposit', {
      p_booking_id: input.bookingId,
      p_client_uuid: input.clientUuid,
      p_amount: toRupees(input.amountPaisa),
      p_method: input.method,
      p_bank_account_id: input.bankAccountId || null,
      p_transaction_ref: input.reference?.trim() || null,
    })
    if (error) {
      // No database code means no answer arrived, so the deposit may or may not be stored.
      if (!error.code || status === 0) {
        throw new Error('No answer came back, so it is not known whether the deposit was saved. Press Record Deposit again: the same deposit is never stored twice.')
      }
      throw new Error(error.message.replace(/^GATE:[^|]*\|/, ''))
    }
    const row = data as { movement_id?: string; movement_no?: string; booking_no?: string; amount?: number; held?: number; created_at?: string } | null
    if (!row?.movement_id || !row.movement_no || !row.booking_no || !row.created_at) {
      throw new Error('The database did not confirm the deposit. Check the deposit on this booking before trying again.')
    }
    const result: RecordDepositResult = {
      movementId: row.movement_id,
      movementNo: row.movement_no,
      bookingNo: row.booking_no,
      amountPaisa: rupees(Number(row.amount)),
      heldPaisa: rupees(Number(row.held)),
      createdAt: row.created_at,
    }
    return { result, events: [{ type: EVENT_TYPES.DEPOSIT_RECORDED, payload: { bookingNo: result.bookingNo, movementNo: result.movementNo } }] }
  },
})
