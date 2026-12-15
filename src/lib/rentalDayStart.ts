import { getSetting } from './settingsStore'
import { dayStartMinutesFrom } from './operationalDay'

/**
 * The rental-day start for NEW work (a booking not yet created), in minutes after
 * midnight Kathmandu time, read from Settings › Bookings (`operationalDayStart`).
 * Existing bookings never use this: they keep the value snapshotted on the row
 * (`bookingRentalDays` in `rentalDays.ts`, CFG-01 A001).
 */
export function currentRentalDayStartMinutes(): number {
  return dayStartMinutesFrom(getSetting('operationalDayStart'))
}
