import { describe, it, expect } from 'vitest'
import { bookingRequestRefusal } from '../lib/catalogueApi'

// CFG-04: a client reads the database's words, never its GATE code.
describe('bookingRequestRefusal', () => {
  it('turns a booking-limit refusal into a sentence that says what to change', () => {
    expect(bookingRequestRefusal('GATE:gate.booking_rules.min_days|Bookings must be at least 2 rental days.')).toBe(
      'Bookings must be at least 2 rental days. Please change your dates and send the request again.',
    )
  })

  it('strips the code from any other refusal and keeps plain messages', () => {
    expect(bookingRequestRefusal('GATE:gate.away|Online requests are paused.')).toBe('Online requests are paused.')
    expect(bookingRequestRefusal('network down')).toBe('network down')
    expect(bookingRequestRefusal(undefined)).toBe('Failed to submit booking request.')
  })
})
