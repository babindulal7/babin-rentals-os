/**
 * refundDeposit.ts — Babin Rentals OS
 * RULING 2026-12-24 (RC-23, O-114 Option A):
 * - Default blocks deposit refund while unresolved rental dues remain.
 * - Owner-only override requires `overrideUnresolvedDues: true`, a reason >= 10 chars,
 *   and explicit confirmation displaying deposit held, refund amount, and outstanding dues.
 * - Admin and Manager may request an exception via `request_deposit_refund_exception`
 *   with a mandatory reason >= 10 chars, but cannot execute the refund.
 */

import { createAction, type ActionConfig, type ActionContext } from '../core'
import { EVENT_TYPES } from '../../events/eventBus'
import { supabase } from '../../lib/supabase'
import { formatMoney, rupees, toRupees, type Paisa } from '../../lib/money'

export interface DepositRefundOverrideConfirmation {
  depositHeldPaisa: Paisa
  refundPaisa: Paisa
  outstandingDuesPaisa: Paisa
  confirmedExplicitly: boolean
}

export interface RefundDepositInput {
  bookingId: string
  clientUuid: string
  amountPaisa: Paisa
  method: 'Bank Transfer' | 'Cash' | 'Fonepay' | 'eSewa' | 'Khalti' | 'Card' | 'Cheque'
  bankAccountId?: string | null
  transactionRef?: string | null
  overrideUnresolvedDues?: boolean
  reason?: string | null
  overrideConfirmation?: DepositRefundOverrideConfirmation
}

export interface RefundDepositResult {
  movementId: string
  movementNo: string
  depositId: string
  bookingNo: string
  refundPaisa: Paisa
  depositHeldBeforePaisa: Paisa
  remainingHeldPaisa: Paisa
  outstandingDuesPaisa: Paisa
  overrideUnresolvedDues: boolean
  overrideAuditEventId: string | null
  alreadyRecorded: boolean
}

export function formatOverrideConfirmationSummary(c: DepositRefundOverrideConfirmation): string {
  return `Deposit held: ${formatMoney(c.depositHeldPaisa)} · Refund: ${formatMoney(c.refundPaisa)} · Outstanding rental dues: ${formatMoney(c.outstandingDuesPaisa)}`
}

export const refundDepositConfig: ActionConfig<RefundDepositInput, RefundDepositResult> = {
  name: 'REFUND_DEPOSIT',
  permissions: ['deposit.release'],
  implemented: true,

  validate: (input) => {
    if (!input.bookingId?.trim()) throw new Error('A booking ID is required.')
    if (!input.clientUuid?.trim()) throw new Error('This deposit refund carries no idempotency key (Law 8).')
    if (!Number.isInteger(input.amountPaisa) || input.amountPaisa <= 0) {
      throw new Error('Enter a deposit refund amount above zero, in whole paisa.')
    }
    if (input.overrideUnresolvedDues) {
      const trimmed = (input.reason ?? '').trim()
      if (trimmed.length < 10) {
        throw new Error('Owner override for unresolved rental dues requires a reason of at least 10 characters.')
      }
      if (!input.overrideConfirmation || !input.overrideConfirmation.confirmedExplicitly) {
        throw new Error('Explicit confirmation displaying deposit held, refund amount, and outstanding dues is required.')
      }
    }
  },

  execute: async (input: RefundDepositInput, _ctx: ActionContext) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase.rpc as any)('refund_security_deposit', {
      p_booking_id: input.bookingId,
      p_client_uuid: input.clientUuid,
      p_amount: toRupees(input.amountPaisa),
      p_method: input.method,
      p_bank_account_id: input.bankAccountId ?? null,
      p_transaction_ref: input.transactionRef ?? null,
      p_override_unresolved_dues: Boolean(input.overrideUnresolvedDues),
      p_reason: input.reason?.trim() || null,
    })

    if (error) {
      throw new Error(error.message || 'Could not refund security deposit.')
    }

    const row = data as Record<string, unknown>
    const result: RefundDepositResult = {
      movementId: String(row.movement_id),
      movementNo: String(row.movement_no),
      depositId: String(row.deposit_id),
      bookingNo: String(row.booking_no),
      refundPaisa: rupees(Number(row.refund_amount ?? 0)),
      depositHeldBeforePaisa: rupees(Number(row.deposit_held_before ?? 0)),
      remainingHeldPaisa: rupees(Number(row.remaining_held ?? 0)),
      outstandingDuesPaisa: rupees(Number(row.outstanding_dues ?? 0)),
      overrideUnresolvedDues: Boolean(row.override_unresolved_dues),
      overrideAuditEventId: row.override_audit_event_id ? String(row.override_audit_event_id) : null,
      alreadyRecorded: Boolean(row.already_recorded),
    }
    return {
      result,
      events: [
        {
          type: EVENT_TYPES.DEPOSIT_SETTLED,
          payload: {
            depositId: result.depositId,
            bookingNo: result.bookingNo,
            refundPaisa: result.refundPaisa,
            overrideUnresolvedDues: result.overrideUnresolvedDues,
          },
        },
      ],
    }
  },
}

export const refundDeposit = createAction(refundDepositConfig)

export interface RequestDepositRefundExceptionInput {
  bookingId: string
  clientUuid: string
  amountPaisa: Paisa
  reason: string
}

export interface RequestDepositRefundExceptionResult {
  status: 'requested' | 'replayed'
  auditEventId: string
  depositId: string
  bookingNo: string
  requestedPaisa: Paisa
  depositHeldPaisa: Paisa
  outstandingDuesPaisa: Paisa
  ownersNotified: number
}

export async function requestDepositRefundException(
  input: RequestDepositRefundExceptionInput,
): Promise<RequestDepositRefundExceptionResult> {
  if (!input.bookingId?.trim()) throw new Error('A booking ID is required.')
  if (!input.clientUuid?.trim()) throw new Error('An idempotency key (clientUuid) is required.')
  if (!Number.isInteger(input.amountPaisa) || input.amountPaisa <= 0) {
    throw new Error('Requested refund amount must be above zero in whole paisa.')
  }
  if (!input.reason || input.reason.trim().length < 10) {
    throw new Error('Deposit refund exception reason must be at least 10 characters.')
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.rpc as any)('request_deposit_refund_exception', {
    p_client_uuid: input.clientUuid,
    p_booking_id: input.bookingId,
    p_amount: toRupees(input.amountPaisa),
    p_reason: input.reason.trim(),
  })

  if (error) {
    throw new Error(error.message || 'Could not request deposit refund exception.')
  }

  const row = data as Record<string, unknown>
  return {
    status: row.status === 'replayed' ? 'replayed' : 'requested',
    auditEventId: String(row.audit_event_id),
    depositId: String(row.deposit_id),
    bookingNo: String(row.booking_no),
    requestedPaisa: rupees(Number(row.requested_amount ?? 0)),
    depositHeldPaisa: rupees(Number(row.deposit_held ?? 0)),
    outstandingDuesPaisa: rupees(Number(row.outstanding_dues ?? 0)),
    ownersNotified: Number(row.owners_notified ?? 0),
  }
}
