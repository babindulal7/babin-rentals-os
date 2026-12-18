import type { SystemRole } from '../../types/database'
import { bookingDayRateFromBillLines } from '../lateFee'
import type { BookingDayRate } from '../lateFee'
import { readBookingBillLines } from './invoicePreview'

/**
 * The late-fee day rate of a booking, read from its pre-VAT bill lines
 * (bug-review #8). The same lines `create_invoice` bills, so the late fee and
 * the invoice read the booking's money the same way.
 *
 * `null` when this session cannot see the line rates (Law 6) — the caller then
 * shows no suggested fee rather than one built from a partial read.
 */
export async function readBookingLateDayRate(
  bookingId: string,
  bookingNo: string,
  role: SystemRole | null,
  rentalDays: number,
): Promise<BookingDayRate | null> {
  const bill = await readBookingBillLines(bookingId, bookingNo, role)
  if (bill.kind === 'masked') return null
  return bookingDayRateFromBillLines(bill.lines, rentalDays)
}
