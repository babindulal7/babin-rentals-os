import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { bookingRentalDays, rentalDaysBetween } from '../rentalDays'

// CFG-01 A001: an existing booking is counted under the rental-day start stored
// on it (bookings.rental_day_start, 0238), never under today's setting.
describe('bookingRentalDays uses the booking snapshot', () => {
  // 08:00 → next day 08:00 Kathmandu.
  const pickup = '2026-12-01T08:00:00+05:45'
  const ret = '2026-12-02T08:00:00+05:45'

  it('counts 1 day for a booking created under an 08:00 boundary', () => {
    expect(bookingRentalDays(pickup, ret, 480)).toBe(1)
  })
  it('counts 2 days for the same times under the 06:00 preset', () => {
    expect(bookingRentalDays(pickup, ret, 360)).toBe(2)
  })
  it('falls back to the 06:00 preset only when no snapshot exists', () => {
    expect(bookingRentalDays(pickup, ret, undefined)).toBe(rentalDaysBetween(pickup, ret))
    expect(bookingRentalDays(pickup, ret, null)).toBe(2)
    expect(bookingRentalDays(pickup, ret, Number.NaN)).toBe(2)
  })
  it('keeps the boundary edges: 05:59 and 06:00 under 06:00', () => {
    expect(bookingRentalDays('2026-12-01T05:59:00+05:45', '2026-12-01T06:00:00+05:45', 360)).toBe(1)
    expect(bookingRentalDays('2026-12-01T05:59:00+05:45', '2026-12-01T06:01:00+05:45', 360)).toBe(2)
  })
})

// Screens that show an EXISTING booking must pass its snapshot. A two-argument
// call silently means 06:00 and disagrees with BookingDetail (the A001 defect).
const EXISTING_BOOKING_FILES = [
  'src/modules/rentals/PackingWorkspace.tsx',
  'src/modules/rentals/ReturnWorkspace.tsx',
  'src/modules/rentals/HandoverWorkspace.tsx',
  'src/modules/rentals/EvidenceWorkspace.tsx',
  'src/lib/queries/rentalReports.ts',
  'src/modules/crew/BookCrewFlow.tsx',
  'src/actions/crew/bookCrew.ts',
  'src/lib/queries/quoteEditor.ts',
]

describe('existing-booking screens never use the bare 06:00 default', () => {
  it.each(EXISTING_BOOKING_FILES)('%s calls bookingRentalDays, not rentalDaysBetween', (file) => {
    const src = readFileSync(join(process.cwd(), file), 'utf8')
    expect(src).not.toMatch(/\brentalDaysBetween\s*\(/)
    expect(src).toMatch(/\bbookingRentalDays\s*\(/)
  })
})
