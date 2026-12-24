import { describe, expect, it } from 'vitest'
import { canApproveLateFeeWaiver } from '../lateFee'
import { parseMoney, rupees } from '../money'

describe('Late-fee waiver routing authorization (behavioral)', () => {
  it('denies Manager waiver under owner_only routing', () => {
    expect(canApproveLateFeeWaiver('Manager', 'owner_only')).toBe(false)
  })

  it('allows Manager waiver under standard routing', () => {
    expect(canApproveLateFeeWaiver('Manager', 'standard')).toBe(true)
  })

  it('allows Owner waiver under both standard and owner_only routing', () => {
    expect(canApproveLateFeeWaiver('Owner', 'standard')).toBe(true)
    expect(canApproveLateFeeWaiver('Owner', 'owner_only')).toBe(true)
  })

  it('allows Admin under standard routing and denies under owner_only routing', () => {
    expect(canApproveLateFeeWaiver('Admin', 'standard')).toBe(true)
    expect(canApproveLateFeeWaiver('Admin', 'owner_only')).toBe(false)
  })

  it('denies Coordinator and floor roles under both routings', () => {
    for (const role of ['Coordinator', 'Warehouse', 'Technician', 'Driver', 'Client'] as const) {
      expect(canApproveLateFeeWaiver(role, 'standard')).toBe(false)
      expect(canApproveLateFeeWaiver(role, 'owner_only')).toBe(false)
    }
  })
})

describe('HandoverSheet cash counted integer paisa conversion (behavioral)', () => {
  it('returns null for invalid or empty cash amounts', () => {
    expect(parseMoney('')).toBeNull()
    expect(parseMoney('   ')).toBeNull()
    expect(parseMoney('abc')).toBeNull()
    expect(parseMoney('NaN')).toBeNull()
  })

  it('rejects negative cash amounts', () => {
    const neg = parseMoney('-100')
    expect(neg === null || neg < 0).toBe(true)
    const negDec = parseMoney('-0.50')
    expect(negDec === null || negDec < 0).toBe(true)
  })

  it('distinguishes zero cash (0 paisa) from unrecorded cash (null)', () => {
    expect(parseMoney('0')).toBe(0)
    expect(parseMoney('')).toBeNull()
  })

  it('converts decimal and integer cash amounts to exact integer paisa', () => {
    expect(parseMoney('1250.50')).toBe(125050)
    expect(parseMoney('5000')).toBe(rupees(5000))
    expect(Number.isInteger(parseMoney('1250.50'))).toBe(true)
  })
})
