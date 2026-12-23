/**
 * settleDeposit.ts — Babin Rentals OS
 *
 * Immutable deposit release and charge application.
 *
 * ## Architecture & Guarantees (Audit G1 / Law 5 / Law 4)
 *
 * 1. Law 5 — Deposits are liabilities, never part of Rental Total.
 *    Held in `security_deposits` (booking liability account).
 *    All movements (cash-in, release, application) are recorded in `deposit_movements`.
 * 2. Law 4 — Immutable ledger rows: `deposit_movements` is append-only.
 *    The `sync_deposit_balances()` trigger on `deposit_movements` reconciles:
 *      - `received_amount = sum(Received)`
 *      - `refunded_amount = sum(Released)`
 *      - `applied_amount = sum(Applied)`
 *      - `pending_amount = greatest(0, required_amount - received_amount)`
 * 3. Law 1 — UI never computes or directly writes movements.
 * 4. RL-05 & Close Gate — Close rental requires `received_amount - refunded_amount - applied_amount === 0`.
 *    This action writes the `deposit_movements` rows (`Released` and/or `Applied`) that bring the held balance to zero.
 * 5. Capability: `deposit.release` (docs/PERMISSIONS.md §4.6), Owner only until an approved figure is set (RC-19.5, R-1220.5).
 * 6. Fail-closed: Never queued offline (`queueOnFailure: false`).
 */

import { createAction, type ActionConfig, type ActionContext } from '../core'
import { EVENT_TYPES } from '../../events/eventBus'
import { idempotentInsert } from '../../lib/dataAccess'
import { supabase } from '../../lib/supabase'
import { formatMoney, rupees, toRupees, type Paisa } from '../../lib/money'
import type { PaymentMethodLabel } from '../../lib/queries/finance'
import type { DepositChargeType, DepositMovementType } from '../../types/database'

/** Convert DB rupees amount (number or string) to whole Paisa */
function amountToPaisa(val: number | string | null | undefined): Paisa {
  return rupees(Number(val ?? 0))
}

async function deriveMovementUuid(rootKey: string, kind: 'applied' | 'release'): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${rootKey}:${kind}`)),
    )
    digest[6] = (digest[6]! & 15) | 80
    digest[8] = (digest[8]! & 63) | 128
    const hex = Array.from(digest.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('')
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  }
  return `${rootKey}-${kind}`
}

export type SettleDepositInput = {
  /** The booking number (e.g. 'B-715') or booking UUID */
  bookingRef: string
  /**
   * Amount in whole Paisa to release (refund back) to the client.
   * Can be 0 if entire deposit is applied to damages/penalties.
   */
  releasePaisa: Paisa
  /**
   * Optional amount in whole Paisa to apply against damage/missing/late penalties.
   */
  appliedPaisa?: Paisa | undefined
  /**
   * Penalty charge type if appliedPaisa > 0 ('Damage', 'Missing', or 'Late').
   */
  chargeType?: DepositChargeType | undefined
  /**
   * Reason for applying deposit (required and >= 5 chars if appliedPaisa > 0).
   */
  appliedReason?: string | undefined
  /** How the refund was paid. Required for a release, so Daily Closing knows what left the drawer (R-1223.5). */
  refundMethod?: PaymentMethodLabel | undefined
  /** The Owner's written reason for refunding while the rental still owes money (R-1223.4, O-114). At least 10 characters. */
  owedReason?: string | undefined
  /**
   * Optional bank account UUID used for the release/refund payment.
   */
  bankAccountId?: string | null | undefined
  /**
   * Optional external transaction reference for the release payment.
   */
  transactionRef?: string | null | undefined
  /**
   * Law 8 client idempotency key for this settlement operation.
   */
  clientUuid: string
}

export type SettleDepositResult = {
  success: true
  depositId: string
  bookingNo: string
  releasedPaisa: Paisa
  appliedPaisa: Paisa
  movementNos: string[]
  remainingHeldPaisa: Paisa
}

export const settleDepositConfig: ActionConfig<SettleDepositInput, SettleDepositResult> = {
  name: 'SETTLE_DEPOSIT',
  permissions: ['deposit.release'],
  implemented: true,

  validate: (input) => {
    if (!input.bookingRef || input.bookingRef.trim() === '') {
      throw new Error('A booking reference is required to settle a deposit.')
    }
    if (!input.clientUuid || input.clientUuid.trim() === '') {
      throw new Error('This settlement carries no idempotency key (Law 8).')
    }

    if (!Number.isFinite(input.releasePaisa) || input.releasePaisa < 0) {
      throw new Error('Release amount cannot be negative.')
    }
    const applied = input.appliedPaisa ?? (0 as Paisa)
    if (!Number.isFinite(applied) || applied < 0) {
      throw new Error('Applied amount cannot be negative.')
    }
    // numeric(14,2) rounds a fraction of a paisa on write while the action's own
    // remaining-held figure keeps it, so the ledger and the report disagree.
    if (!Number.isInteger(input.releasePaisa) || !Number.isInteger(applied)) {
      throw new Error('Deposit amounts must be whole paisa.')
    }
    if (input.releasePaisa === 0 && applied === 0) {
      throw new Error('Settlement must specify a non-zero release or applied amount.')
    }

    if (input.releasePaisa > 0 && !input.refundMethod) {
      throw new Error('Choose how the deposit is given back.')
    }

    if (applied > 0) {
      if (!input.chargeType) {
        throw new Error('A charge type (Damage, Missing, or Late) is required when applying a deposit.')
      }
      if (!input.appliedReason || input.appliedReason.trim().length < 10) {
        throw new Error('A detailed reason (at least 10 characters) is required when applying deposit to charges.')
      }
    }
  },

  execute: async (input, ctx: ActionContext) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error('This device is offline. Deposit settlement cannot be queued offline and is refused.')
    }

    // 1. Resolve security_deposit record for the booking
    const bookingRef = input.bookingRef.trim()
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bookingRef)

    let bookingId: string | null = null
    let bookingNo: string = ''

    if (isUuid) {
      const { data: bRow, error: bErr } = await supabase
        .from('bookings')
        .select('id, booking_no')
        .eq('id', bookingRef)
        .maybeSingle()
      if (bErr || !bRow) {
        throw new Error(`Booking ${bookingRef} not found.`)
      }
      bookingId = bRow.id
      bookingNo = bRow.booking_no
    } else {
      const { data: bRow, error: bErr } = await supabase
        .from('bookings')
        .select('id, booking_no')
        .eq('booking_no', bookingRef)
        .maybeSingle()
      if (bErr || !bRow) {
        throw new Error(`Booking ${bookingRef} not found.`)
      }
      bookingId = bRow.id
      bookingNo = bRow.booking_no
    }

    const { data: depositRow, error: depErr } = await supabase
      .from('security_deposits')
      .select('id, deposit_no, received_amount, refunded_amount, applied_amount')
      .eq('booking_id', bookingId)
      .maybeSingle()

    if (depErr) {
      throw new Error(`Could not read deposit for ${bookingNo}: ${depErr.message}`)
    }
    if (!depositRow) {
      throw new Error(`No security deposit record exists for booking ${bookingNo}.`)
    }

    const currentHeldPaisa = (
      amountToPaisa(depositRow.received_amount) -
      amountToPaisa(depositRow.refunded_amount) -
      amountToPaisa(depositRow.applied_amount)
    ) as Paisa

    const appliedPaisa = input.appliedPaisa ?? (0 as Paisa)
    const totalToSettle = (input.releasePaisa + appliedPaisa) as Paisa

    /*
     * Bug-review #7 — a retry of the same settlement (same `clientUuid`) must
     * account for the movements it already wrote. The two movement keys are
     * derived from the settlement key, so a first attempt whose `Applied` row
     * landed and whose `Released` row failed has already moved part of the
     * deposit out of "held". Without this, the retry measured the full
     * settlement against the reduced balance and refused itself.
     */
    const appliedUuid = await deriveMovementUuid(input.clientUuid, 'applied')
    const releaseUuid = await deriveMovementUuid(input.clientUuid, 'release')
    const { data: priorRows, error: priorErr } = await supabase
      .from('deposit_movements')
      .select('client_uuid, movement_type, amount, movement_no')
      .in('client_uuid', [appliedUuid, releaseUuid])

    if (priorErr) {
      throw new Error(`Could not check earlier movements of this settlement: ${priorErr.message}`)
    }

    const prior = (priorRows ?? []) as Array<{
      client_uuid: string
      movement_type: DepositMovementType
      amount: number | string
      movement_no: string
    }>
    const priorApplied = prior.find((r) => r.client_uuid === appliedUuid) ?? null
    const priorRelease = prior.find((r) => r.client_uuid === releaseUuid) ?? null
    for (const [row, wanted, label] of [
      [priorApplied, appliedPaisa, 'charge'],
      [priorRelease, input.releasePaisa, 'release'],
    ] as const) {
      if (row && amountToPaisa(row.amount) !== wanted) {
        throw new Error(
          `This settlement already recorded a ${label} of ${formatMoney(amountToPaisa(row.amount))} under the same key, ` +
            `not ${formatMoney(wanted)}. Nothing more was written; start a new settlement.`,
        )
      }
    }

    // What this attempt still has to write, and what was held before the first attempt.
    const alreadyWrittenPaisa = (
      (priorApplied ? amountToPaisa(priorApplied.amount) : 0) +
      (priorRelease ? amountToPaisa(priorRelease.amount) : 0)
    ) as Paisa
    const heldBeforeSettlement = (currentHeldPaisa + alreadyWrittenPaisa) as Paisa

    if (totalToSettle > heldBeforeSettlement) {
      throw new Error(
        `Cannot settle ${formatMoney(totalToSettle)}; only ${formatMoney(heldBeforeSettlement)} is currently held.`,
      )
    }

    // 2. Fetch existing movements count to mint deterministic unique movement_nos
    const { count: existingCount, error: countErr } = await supabase
      .from('deposit_movements')
      .select('id', { count: 'exact', head: true })
      .eq('security_deposit_id', depositRow.id)

    if (countErr) {
      throw new Error(`Could not count deposit movements for ${depositRow.deposit_no}: ${countErr.message}`)
    }

    let movementIndex = (existingCount ?? 0) + 1
    const movementNos: string[] = []

    // 3. Insert 'Applied' movement if applicable (and not already written by an earlier attempt)
    if (priorApplied) {
      movementNos.push(priorApplied.movement_no)
    } else if (appliedPaisa > 0) {
      const appliedNo = `${depositRow.deposit_no}-M${movementIndex++}`
      const result = await idempotentInsert('deposit_movements', {
        client_uuid: appliedUuid,
        movement_no: appliedNo,
        security_deposit_id: depositRow.id,
        movement_type: 'Applied' as DepositMovementType,
        amount: toRupees(appliedPaisa),
        charge_type: input.chargeType ?? null,
        applied_reason: input.appliedReason?.trim() ?? null,
        handled_by: ctx.userId,
      }, { queueOnFailure: false })

      const persisted = result.data as { id?: string } | null
      if (result.error || !persisted || typeof persisted.id !== 'string') {
        throw new Error(
          `Failed to record deposit charge application: ${result.error?.message ?? 'row was not persisted'}`,
        )
      }
      movementNos.push(appliedNo)
    }

    // 4. Insert 'Released' movement if applicable (and not already written by an earlier attempt)
    if (priorRelease) {
      movementNos.push(priorRelease.movement_no)
    } else if (input.releasePaisa > 0) {
      const releaseNo = `${depositRow.deposit_no}-M${movementIndex++}`
      const result = await idempotentInsert('deposit_movements', {
        client_uuid: releaseUuid,
        movement_no: releaseNo,
        security_deposit_id: depositRow.id,
        movement_type: 'Released' as DepositMovementType,
        amount: toRupees(input.releasePaisa),
        bank_account_id: input.bankAccountId ?? null,
        transaction_ref: input.transactionRef?.trim() ?? null,
        notes: `Method: ${input.refundMethod}`,
        // The database refuses this while the rental owes money unless a reason is written (0364).
        applied_reason: input.owedReason?.trim() || null,
        handled_by: ctx.userId,
      }, { queueOnFailure: false })

      const persisted = result.data as { id?: string } | null
      if (result.error || !persisted || typeof persisted.id !== 'string') {
        throw new Error(
          `The refund was not recorded. ${(result.error?.message ?? 'The database did not confirm it.').replace(/^.*GATE:[^|]*\|/, '')}`,
        )
      }
      movementNos.push(releaseNo)
    }

    const remainingHeld = (heldBeforeSettlement - totalToSettle) as Paisa

    const events = [
      {
        type: EVENT_TYPES.DEPOSIT_SETTLED,
        payload: {
          depositId: depositRow.id,
          bookingNo,
          releasedPaisa: input.releasePaisa,
          appliedPaisa,
          remainingHeldPaisa: remainingHeld,
          settledBy: ctx.userId,
        },
      },
    ]

    return {
      result: {
        success: true,
        depositId: depositRow.id,
        bookingNo,
        releasedPaisa: input.releasePaisa,
        appliedPaisa,
        movementNos,
        remainingHeldPaisa: remainingHeld,
      },
      events,
    }
  },
}

export const settleDeposit = createAction<SettleDepositInput, SettleDepositResult>(settleDepositConfig)
