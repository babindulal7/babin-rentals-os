import { createAction, type ActionConfig, type ActionContext } from '../core'
import { EVENT_TYPES } from '../../events/eventBus'
import { supabase } from '../../lib/supabase'

/**
 * # EXTEND_RENTAL — Server-owned rental extension action
 *
 * ## Why direct table edits are guarded
 *
 * Extending a booking is not merely updating `bookings.return_at`:
 * - Increments `days` on active lines of `booking_lines`.
 * - Expands `period` on active `inventory_reservations`, triggering the
 *   GiST exclusion constraint (`no_double_booking`) and capacity ceiling.
 *   If another client booked the same gear during the extended dates, the
 *   database will refuse the extension with an exclusion violation.
 * - Recomputes `line_total` on any Draft invoice lines and fires
   *   `recalculate_invoice_totals` so the draft follows the booking.
 * - Stated reason of >= 10 characters required.
 * - Records an immutable entry in `audit_events`.
 *
 * Executes the `extend_booking` RPC (migration 0111).
 */

export type ExtendRentalInput = {
  /**
   * `bookings.id` (UUID) or `bookings.booking_no` (e.g. `BK-2026-0001`).
   */
  id: string
  /**
   * Number of days to extend the booking (integer >= 1, default 1).
   */
  days?: number | undefined
  /**
   * Stated extension reason (minimum 10 characters).
   */
  reason?: string | null | undefined
  /**
   * W41 pricing option for the extra days:
   * - 'same_rate': same rate & discount as original booking (default)
   * - 'standard_rate': full catalog standard rate without extra discount
   */
  pricingOption?: 'same_rate' | 'standard_rate' | undefined
  /** Law 8 idempotency key. */
  clientUuid?: string | undefined
  /** T3-29: Manager decision when an availability clash occurs */
  clashDecision?: {
    decision: 'move_next_booking' | 'mark_at_risk' | 'refuse'
    reason: string
    conflictingBookingId?: string | undefined
    /**
     * RULING 2026-12-22 (R-1222.12): one Manager decision for each clashing booking. Every distinct
     * id here gets its own decision row; the server matches each clash to its booking's row.
     */
    conflictingBookingIds?: readonly string[] | undefined
  } | undefined
}

export type ExtendRentalResult = {
  success: boolean
  bookingId: string
  bookingNo?: string | undefined
  oldReturnAt: string
  newReturnAt: string
  daysAdded: number
  pricingOption: 'same_rate' | 'standard_rate'
  refused?: boolean | undefined
  decision?: 'move_next_booking' | 'mark_at_risk' | 'refuse' | undefined
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Distinct clashing booking ids, in order, from the list and the single-id field. */
export function clashingBookingIds(
  decision: NonNullable<ExtendRentalInput['clashDecision']>,
): string[] {
  const out: string[] = []
  for (const id of [...(decision.conflictingBookingIds ?? []), decision.conflictingBookingId]) {
    if (typeof id === 'string' && UUID_RE.test(id) && !out.includes(id)) out.push(id)
  }
  return out
}

export const extendRentalConfig: ActionConfig<ExtendRentalInput, ExtendRentalResult> = {
  name: 'EXTEND_RENTAL',
  permissions: ['rental.extend'],
  implemented: true,

  validate: (input) => {
    if (!input.id || input.id.trim() === '') {
      throw new Error('Booking ID is required.')
    }
    if (input.days !== undefined) {
      if (!Number.isInteger(input.days) || input.days < 1) {
        throw new Error('Extension days must be a whole number of at least 1.')
      }
    }
    if (!input.reason || input.reason.trim().length < 10) {
      throw new Error('Extension reason of at least ten characters is required.')
    }
    if (input.clashDecision) {
      if (!['move_next_booking', 'mark_at_risk', 'refuse'].includes(input.clashDecision.decision)) {
        throw new Error('Invalid manager clash decision.')
      }
      if (!input.clashDecision.reason || input.clashDecision.reason.trim().length < 10) {
        throw new Error('Manager clash decision reason must be at least 10 characters.')
      }
    }
  },

  execute: async (input, ctx: ActionContext) => {
    const rawId = input.id.trim()
    const days = input.days ?? 1
    const reason = input.reason!.trim()

    let bookingId = rawId
    if (!UUID_RE.test(rawId)) {
      const { data, error } = await supabase
        .from('bookings')
        .select('id')
        .eq('booking_no', rawId)
        .maybeSingle()

      if (error || !data) {
        throw new Error(
          `Could not resolve booking number ${rawId} for extension: ${error?.message ?? 'no matching row'}`,
        )
      }
      bookingId = data.id
    }

    const pricingOption = input.pricingOption ?? 'same_rate'

    // If Manager decision was provided, record it first
    if (input.clashDecision) {
      const clashIds = clashingBookingIds(input.clashDecision)
      // RULING 2026-12-22 (R-1222.12): one decision row per clashing booking. The same client_uuid
      // is safe across rows: the server replays on (client_uuid, booking, clashing booking).
      for (const conflictingId of clashIds.length > 0 ? clashIds : [null]) {
        const { error: decisionErr } = await supabase.rpc('record_extension_clash_decision', {
          p_payload: {
            booking_id: bookingId,
            conflicting_booking_id: conflictingId,
            days,
            decision: input.clashDecision.decision,
            reason: input.clashDecision.reason.trim(),
            client_uuid: input.clientUuid ?? null,
          },
        })

        if (decisionErr) {
          throw new Error(`Failed to record manager clash decision: ${decisionErr.message.replace(/^GATE:[^|]*\|/, '')}`)
        }
      }

      // If decision was 'refuse', stop here and do not extend
      if (input.clashDecision.decision === 'refuse') {
        const { data: bData } = await supabase
          .from('bookings')
          .select('booking_no, return_at')
          .eq('id', bookingId)
          .maybeSingle()

        return {
          result: {
            success: true,
            refused: true,
            decision: 'refuse',
            bookingId,
            bookingNo: bData?.booking_no,
            oldReturnAt: bData?.return_at ?? '',
            newReturnAt: bData?.return_at ?? '',
            daysAdded: 0,
            pricingOption,
          },
          events: [],
        }
      }
    }

    const rpcPayload: Record<string, unknown> = {
      booking_id: bookingId,
      days,
      reason,
      pricing_option: pricingOption,
      actor_id: ctx.userId ?? null,
      client_uuid: input.clientUuid ?? null,
    }

    if (input.clashDecision) {
      rpcPayload.clash_decision = input.clashDecision.decision
      rpcPayload.clash_decision_reason = input.clashDecision.reason
    }

    const { data: rpcResult, error: rpcError } = await supabase.rpc('extend_booking', {
      p_payload: rpcPayload,
    })

    if (rpcError) {
      throw new Error(`Failed to extend booking: ${rpcError.message}`)
    }

    const res = rpcResult as {
      success: boolean
      booking_id: string
      booking_no?: string
      old_return_at: string
      new_return_at: string
      days_added: number
      pricing_option?: 'same_rate' | 'standard_rate'
    }

    const events = [
      {
        type: EVENT_TYPES.RENTAL_EXTENDED,
        payload: {
          id: bookingId,
          bookingNo: res.booking_no,
          daysAdded: res.days_added,
          oldReturnAt: res.old_return_at,
          newReturnAt: res.new_return_at,
          pricingOption,
          reason,
          timestamp: new Date().toISOString(),
          userId: ctx.userId,
        },
      },
    ]

    return {
      result: {
        success: true,
        bookingId,
        bookingNo: res.booking_no,
        oldReturnAt: res.old_return_at,
        newReturnAt: res.new_return_at,
        daysAdded: res.days_added,
        pricingOption,
      },
      events,
    }
  },
}

export const extendRental = createAction<ExtendRentalInput, ExtendRentalResult>(extendRentalConfig)
