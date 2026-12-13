import { describe, it, expect } from 'vitest'
import { bookingDays, bookingInstant, returnDateWithin } from '../newRentalUtils'

// CFG-04: the one-tap fix under the dates moves only the return date, to the nearest one inside the limit.
const days = (p: string, pt: string, r: string, rt: string) => bookingDays(bookingInstant(p, pt), bookingInstant(r, rt), 360)

describe('returnDateWithin', () => {
  it('moves the return later to meet a minimum, and no further than needed', () => {
    const fixed = returnDateWithin('2026-12-20', '09:00', '2026-12-20', '18:00', { min: 3 }, 360)
    expect(fixed).not.toBeNull()
    expect(days('2026-12-20', '09:00', fixed!, '18:00')).toBeGreaterThanOrEqual(3)
    const dayBefore = new Date(Date.parse(`${fixed}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
    expect(days('2026-12-20', '09:00', dayBefore, '18:00')).toBeLessThan(3)
  })

  it('moves the return earlier to meet a maximum', () => {
    const fixed = returnDateWithin('2026-12-20', '09:00', '2027-01-20', '09:00', { max: 7 }, 360)
    expect(fixed).not.toBeNull()
    expect(days('2026-12-20', '09:00', fixed!, '09:00')).toBeLessThanOrEqual(7)
    expect(fixed! > '2026-12-20').toBe(true)
  })

  it('keeps the return time and refuses a broken pickup', () => {
    expect(returnDateWithin('', '09:00', '2026-12-20', '18:00', { min: 2 }, 360)).toBeNull()
  })
})
