import { describe, expect, it } from 'vitest'
import { validateHandoverReadiness, validateRentalDates } from '../validation'

describe('validateRentalDates', () => {
  it('returns invalid when pickup or return date is missing', () => {
    expect(validateRentalDates('', '2026-11-10T06:00:00Z')).toEqual({
      valid: false,
      error: 'Invalid date format provided.',
      days: 0,
    })
  })

  it('returns invalid when dates cannot be parsed', () => {
    expect(validateRentalDates('not-a-date', '2026-11-10T06:00:00Z')).toEqual({
      valid: false,
      error: 'Invalid date format provided.',
      days: 0,
    })
  })

  it('returns invalid when return is not after pickup', () => {
    const res = validateRentalDates('2026-11-10T10:00:00Z', '2026-11-10T10:00:00Z')
    expect(res.valid).toBe(false)
    expect(res.error).toContain('strictly after')
    expect(res.days).toBe(0)
  })

  it('returns valid with computed rental days when return is after pickup', () => {
    const res = validateRentalDates('2026-11-10T06:00:00+05:45', '2026-11-12T06:00:00+05:45')
    expect(res.valid).toBe(true)
    expect(res.days).toBeGreaterThanOrEqual(2)
  })
})

describe('validateHandoverReadiness', () => {
  const readyBase = {
    equipmentPacked: true,
    receiverVerified: true,
    signaturesCollected: true,
    depositPendingPaisa: 0,
    outstandingPaymentPaisa: 0,
    hasCreditOverride: false,
  }

  it('returns ready when all prerequisites are met', () => {
    expect(validateHandoverReadiness(readyBase)).toEqual({ ready: true, blockingReasons: [] })
  })

  it('collects all blocking reasons when prerequisites fail without credit override', () => {
    const res = validateHandoverReadiness({
      equipmentPacked: false,
      receiverVerified: false,
      signaturesCollected: false,
      depositPendingPaisa: 50000,
      outstandingPaymentPaisa: 100000,
      hasCreditOverride: false,
    })
    expect(res.ready).toBe(false)
    expect(res.blockingReasons).toHaveLength(5)
  })

  it('allows pending deposit and outstanding payment when credit override exists', () => {
    const res = validateHandoverReadiness({
      ...readyBase,
      depositPendingPaisa: 50000,
      outstandingPaymentPaisa: 100000,
      hasCreditOverride: true,
    })
    expect(res).toEqual({ ready: true, blockingReasons: [] })
  })
})
