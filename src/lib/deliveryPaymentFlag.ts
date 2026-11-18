import { supabase } from './supabase'

/**
 * Driver payment flag for a delivery job (R-9.8, Law 6 / P4).
 *
 * RULING 2026-11-09 (owner: Babin): the payment-outstanding warning reaches the driver
 * with NO amount shown. The database returns a boolean only (migration 0245,
 * delivery_payment_outstanding). This module never receives or shows a figure.
 */

export const DRIVER_PAYMENT_WARNING = 'Payment outstanding on this booking.'

/** Copy shown to the assigned driver, or null when nothing is owed. No amount, ever. */
export function driverPaymentWarning(outstanding: boolean): string | null {
  return outstanding ? DRIVER_PAYMENT_WARNING : null
}

/** Read the boolean flag for one job. Throws on a read error; never returns an amount. */
export async function fetchDeliveryPaymentOutstanding(jobId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('delivery_payment_outstanding', { p_job_id: jobId })
  if (error) throw new Error(`Could not read the payment flag for this delivery: ${error.message}`)
  return data === true
}
