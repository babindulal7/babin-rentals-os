import { describe, it, expect } from 'vitest'
import {
  lateFee,
  settleLateFee,
  validateWaiver,
  bookingDayRate,
  bandExplanation,
} from '../lateFee'
import { rupees, toRupees } from '../money'

describe('T3-11: Late fee acceptance tests (D6)', () => {
  const scheduledReturnAt = new Date('2026-11-17T12:00:00.000Z')
  const dayRate = rupees(10000)

  it('20 min late return produces 0 fee (within 30-min grace period)', () => {
    const actualReturnAt = new Date(scheduledReturnAt.getTime() + 20 * 60_000)
    const result = lateFee({
      scheduledReturnAt,
      actualReturnAt,
      dayRatePaisa: dayRate,
    })

    expect(result.band).toBe('None')
    expect(result.feePaisa).toBe(0)
    expect(result.overageMinutes).toBe(20)

    const settlement = settleLateFee(result, 'Apply')
    expect(settlement.chargedPaisa).toBe(0)
  })

  it('90 min late return produces half day fee', () => {
    const actualReturnAt = new Date(scheduledReturnAt.getTime() + 90 * 60_000)
    const result = lateFee({
      scheduledReturnAt,
      actualReturnAt,
      dayRatePaisa: dayRate,
    })

    expect(result.band).toBe('Half Day')
    expect(toRupees(result.feePaisa)).toBe(5000)
    expect(result.overageMinutes).toBe(90)
    expect(result.fullDaysCharged).toBe(0)

    const settlement = settleLateFee(result, 'Apply')
    expect(toRupees(settlement.chargedPaisa)).toBe(5000)
  })

  it('3 hours (180 min) late return produces full day fee', () => {
    const actualReturnAt = new Date(scheduledReturnAt.getTime() + 180 * 60_000)
    const result = lateFee({
      scheduledReturnAt,
      actualReturnAt,
      dayRatePaisa: dayRate,
    })

    expect(result.band).toBe('Full Day')
    expect(toRupees(result.feePaisa)).toBe(10000)
    expect(result.overageMinutes).toBe(180)
    expect(result.fullDaysCharged).toBe(1)

    const settlement = settleLateFee(result, 'Apply')
    expect(toRupees(settlement.chargedPaisa)).toBe(10000)
  })

  it('waiver requires Manager or Owner approval and a valid reason', () => {
    const actualReturnAt = new Date(scheduledReturnAt.getTime() + 180 * 60_000)
    const result = lateFee({
      scheduledReturnAt,
      actualReturnAt,
      dayRatePaisa: dayRate,
    })

    // Refuses waiver without approver
    const unapproved = validateWaiver({
      staffName: 'Ramesh Staff',
      reason: 'Traffic jam at ring road reported in advance',
    })
    expect(unapproved.valid).toBe(false)
    expect(unapproved.error).toMatch(/Manager or Owner/)

    // Accepts waiver with named Manager or Owner approver
    const approved = validateWaiver({
      staffName: 'Ramesh Staff',
      reason: 'Traffic jam at ring road reported in advance',
      approverName: 'Babin Shrestha (Owner)',
    })
    expect(approved.valid).toBe(true)

    // Settle with waiver retains suggested fee for ledger
    const settlement = settleLateFee(result, 'Waive', {
      staffName: 'Ramesh Staff',
      reason: 'Traffic jam at ring road reported in advance',
      approverName: 'Babin Shrestha (Owner)',
    })
    expect(toRupees(settlement.chargedPaisa)).toBe(0)
    expect(toRupees(settlement.suggestedPaisa)).toBe(10000)
    expect(settlement.waiver?.approverName).toBe('Babin Shrestha (Owner)')
  })
})
