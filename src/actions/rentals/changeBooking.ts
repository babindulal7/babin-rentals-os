import { createAction, type ActionConfig } from '../core'
import { supabase } from '../../lib/supabase'
import { quoteUpdatePayload, type QuoteSnapshot } from '../../lib/queries/quoteEditor'
import type { UpdateRentalQuoteInput } from './updateRentalQuote'

export const changeBookingConfig: ActionConfig<UpdateRentalQuoteInput, QuoteSnapshot> = {
  name: 'CHANGE_BOOKING',
  implemented: true,
  permissions: ['rental.change'],
  validate(input) {
    if (!input.bookingId || !input.expectedRevision || !input.clientUuid || input.snapshot.id !== input.bookingId) {
      throw new Error('Reload the booking before editing.')
    }
  },
  async execute(input, ctx) {
    if (!['Owner','Admin','Manager','Coordinator'].includes(ctx.role)) throw new Error('You cannot edit this booking.')
    if (ctx.isOnline === false) throw new Error('Connect to save this booking. Your changes are still here.')
    const { data, error } = await supabase.rpc('change_booking', { p_payload: {
      booking_id: input.bookingId,
      revision: input.expectedRevision,
      client_uuid: input.clientUuid,
      patch: quoteUpdatePayload(input.draft, input.snapshot, input.depositPaisa),
    } })
    if (error) throw new Error(error.message)
    if (!data || typeof data !== 'object' || !('revision' in data)) throw new Error('The save was not confirmed. Retry without leaving this page.')
    return { result: data as QuoteSnapshot, events: [] }
  },
}

export const changeBooking = createAction(changeBookingConfig)
