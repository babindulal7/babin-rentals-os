import { describe, expect, it } from 'vitest'
import { bookingLimitProblem, bookingLimitsApplyToStaff, readBookingLimits, type BookingLimits } from '../bookingLimits'

// CFG-04: the TypeScript twin of booking_rules_problem() (0295). Same order, same words.
const off: BookingLimits = { minRentalDays: 1, maxRentalDays: 0, minNoticeHours: 0, maxAdvanceDays: 0, scope: 'Online requests only' }
const set: BookingLimits = { minRentalDays: 2, maxRentalDays: 3, minNoticeHours: 48, maxAdvanceDays: 30, scope: 'Online requests and staff bookings' }
const now = Date.parse('2026-12-13T12:00:00+05:45')
const H = 3_600_000
const D = 86_400_000

describe('booking limits', () => {
  it('defaults are all off and cover online requests only', () => {
    expect(readBookingLimits()).toEqual(off)
    expect(bookingLimitsApplyToStaff()).toBe(false)
  })
  it('with every limit off, nothing is refused', () => {
    expect(bookingLimitProblem(400, now, now, true, off)).toBeNull()
    expect(bookingLimitProblem(1, now + 1000 * D, now, true, off)).toBeNull()
  })
  it('refuses in the same order as the SQL', () => {
    expect(bookingLimitProblem(1, now + 5 * D, now, true, set)?.code).toBe('min_days')
    expect(bookingLimitProblem(4, now + 5 * D, now, true, set)?.code).toBe('max_days')
    expect(bookingLimitProblem(2, now + 47 * H, now, true, set)?.code).toBe('min_notice')
    expect(bookingLimitProblem(2, now + 31 * D, now, true, set)?.code).toBe('max_advance')
    expect(bookingLimitProblem(2, now + 5 * D, now, true, set)).toBeNull()
  })
  it('never applies minimum notice to staff bookings', () => {
    expect(bookingLimitProblem(2, now + 2 * H, now, false, set)).toBeNull()
  })
  it('uses the database wording', () => {
    expect(bookingLimitProblem(4, now + 5 * D, now, true, set)?.message).toBe('Bookings can be at most 3 rental days.')
  })
})
