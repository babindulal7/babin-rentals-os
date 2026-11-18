import { describe, it, expect } from 'vitest'
import { DRIVER_PAYMENT_WARNING, driverPaymentWarning } from '../deliveryPaymentFlag'

/* RULING 2026-11-09 (R-9.8): the warning reaches the driver with no amount shown. */
describe('driverPaymentWarning (R-9.8)', () => {
  it('shows the warning when payment is outstanding', () => {
    expect(driverPaymentWarning(true)).toBe(DRIVER_PAYMENT_WARNING)
  })

  it('shows nothing when no payment is owed', () => {
    expect(driverPaymentWarning(false)).toBeNull()
  })

  it('never contains a figure (Law 6 / P4)', () => {
    expect(DRIVER_PAYMENT_WARNING).not.toMatch(/\d/)
    expect(DRIVER_PAYMENT_WARNING).not.toMatch(/Rs|NPR/i)
  })
})
