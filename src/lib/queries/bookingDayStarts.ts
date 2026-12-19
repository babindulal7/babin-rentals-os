import { supabase } from '../supabase'

/**
 * Each booking's snapshotted rental-day start (`bookings.rental_day_start`, 0238),
 * keyed by booking id, for screens whose own query does not carry the column
 * (CFG-01 A001).
 *
 * Tolerant by design: a refused read, a database that has not received 0238, or
 * a mocked client that does not answer returns an empty map. Callers then fall
 * back to the 06:00 preset through `bookingRentalDays`, which is exactly what
 * they did before this read existed, so the read can only make a count more
 * correct, never break the screen.
 */
export async function readBookingDayStarts(ids: readonly string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  const unique = [...new Set(ids.filter((id) => typeof id === 'string' && id.length > 0))]
  if (unique.length === 0) return out
  try {
    const { data, error } = (await supabase
      .from('bookings')
      .select('id, rental_day_start')
      .in('id', unique)) as unknown as {
      data: { id: string; rental_day_start: number | null }[] | null
      error: { message: string } | null
    }
    if (error || !Array.isArray(data)) return out
    for (const row of data) {
      if (row && typeof row.id === 'string' && typeof row.rental_day_start === 'number') {
        out.set(row.id, row.rental_day_start)
      }
    }
  } catch {
    return out
  }
  return out
}
