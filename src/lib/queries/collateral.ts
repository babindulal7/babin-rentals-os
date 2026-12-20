import { supabase } from '../supabase'

/**
 * True when an ID document is held as deposit collateral on this booking and has not been
 * handed back (D1, T2-03). Calls the boolean RPC collateral_held_for_booking (SEC-0322), which
 * floor roles may call. The collateral view and table return no rows to floor roles, so reading
 * them here would always answer "not held". Any failure reads as "not held": the handover deposit
 * mark then stays unticked, which is the stricter answer, and the database gate still decides at commit.
 */
export async function hasHeldCollateral(bookingId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('collateral_held_for_booking', {
      p_booking_id: bookingId,
    })
    return !error && data === true
  } catch {
    return false
  }
}
