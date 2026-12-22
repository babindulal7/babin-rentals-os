import { describe, it, expect } from 'vitest'
import {
  calculatePricingPipeline,
  calculateAdvanceRequired,
  evaluateDiscounts,
  DISCOUNT_STACKING_CAP_PERCENT,
  WOMEN_DOP_DISCOUNT_PERCENT,
  promotionDateAd,
  onlineRequestTotals,
  advanceRuleLabel,
} from '../pricingPipeline'
import { rupees } from '../money'
import { bookingDiscountRows } from '../bookingDiscountRows'

describe('pricingPipeline — 13-step calculation order & business logic (Task 6)', () => {
  it('calculates standard rental with equipment, bundle, service, crew and delivery correctly', () => {
    // Sony FX3: 3,500/day * 2 qty * 3 days = 21,000 NPR (2,100,000 paisa)
    const equipment = rupees(21000)
    // RED Komodo X Bundle: 15,000/day * 1 qty * 3 days = 45,000 NPR (4,500,000 paisa)
    const bundle = rupees(45000)
    // Camera Caretaker: 3,000/day * 3 days = 9,000 NPR (900,000 paisa)
    const services = rupees(9000)
    // Assistant: 4,000/day * 3 days = 12,000 NPR (1,200,000 paisa)
    const crew = rupees(12000)
    // Delivery + Fuel: 1,500 + 500 = 2,000 NPR (200,000 paisa)
    const deliveryCharge = rupees(1500)
    const fuelCharge = rupees(500)

    const result = calculatePricingPipeline({
      equipmentSubtotalPaisa: equipment,
      bundleSubtotalPaisa: bundle,
      servicesSubtotalPaisa: services,
      crewSubtotalPaisa: crew,
      deliveryChargePaisa: deliveryCharge,
      fuelChargePaisa: fuelCharge,
      vatEnabled: true,
      vatRatePercent: 13,
    })

    // Subtotal: 21,000 + 45,000 + 9,000 + 12,000 + 2,000 = 89,000 NPR (8,900,000 paisa)
    expect(result.grossSubtotalPaisa).toBe(rupees(89000))
    expect(result.discounts.discountPaisa).toBe(0)
    expect(result.taxableSubtotalPaisa).toBe(rupees(89000))

    // VAT 13% on 89,000 = 11,570 NPR
    expect(result.vatPaisa).toBe(rupees(11570))

    // Rental Total: 89,000 + 11,570 = 100,570 NPR
    expect(result.rentalTotalPaisa).toBe(rupees(100570))

    // Security Deposit is separate and NOT in Rental Total
    expect(result.securityDeposit.requiredPaisa).toBeGreaterThan(0)
    expect(result.rentalTotalPaisa).toBe(result.taxableSubtotalPaisa + result.vatPaisa)

    // Advance required: for > 10,000 NPR, advance is 50%
    expect(result.advanceRequiredPaisa).toBe(rupees(100570 * 0.5))
  })

  it('enforces 25% discount stacking cap when discounts exceed 25%', () => {
    const gross = rupees(100000) // NPR 100,000
    // Membership: 20%, Bundle saving: 10% -> Raw = 30%, but capped at 25%
    const breakdown = evaluateDiscounts(
      {
        membershipPercent: 20,
        bundleSavingPercent: 10,
      },
      gross,
    )

    expect(breakdown.rawTotalPercent).toBe(30)
    expect(breakdown.appliedPercent).toBe(DISCOUNT_STACKING_CAP_PERCENT)
    expect(breakdown.capped).toBe(true)
    // 25% of 100,000 = 25,000 NPR
    expect(breakdown.discountPaisa).toBe(rupees(25000))
  })

  it('enforces Student Bundle protection: excludes extra stacking with membership and promo', () => {
    const gross = rupees(50000)
    const breakdown = evaluateDiscounts(
      {
        isStudentBundle: true,
        bundleSavingPercent: 15,
        membershipPercent: 10,
        durationPercent: 5,
        promoCode: {
          code: 'EXTRA10',
          discountPercent: 10,
          active: true,
        },
      },
      gross,
    )

    // Only the student bundle rate is applied; membership, duration and promo are excluded
    expect(breakdown.appliedPercent).toBe(15)
    const membershipSource = breakdown.sources.find((s) => s.name === 'Membership Discount')
    expect(membershipSource?.applied).toBe(false)
    expect(membershipSource?.exclusionReason).toContain('Student bundles do not stack')

    const promoSource = breakdown.sources.find((s) => s.name.startsWith('Promo'))
    expect(promoSource?.applied).toBe(false)
  })

  it('applies Women DoP / Director discount (+5%) explicitly', () => {
    const gross = rupees(40000)
    const breakdown = evaluateDiscounts(
      {
        womenDopEligible: true,
        membershipPercent: 10,
      },
      gross,
    )

    // 10% membership + 5% Women DoP = 15%
    expect(breakdown.appliedPercent).toBe(15)
    expect(breakdown.sources.some((s) => s.name.includes('Women DoP') && s.percent === WOMEN_DOP_DISCOUNT_PERCENT && s.applied)).toBe(true)
    expect(breakdown.discountPaisa).toBe(rupees(6000))
  })

  it('validates promo codes with active status, dates, and minimum spend', () => {
    const gross = rupees(10000)

    // Expired promo
    const expired = evaluateDiscounts(
      {
        promoCode: {
          code: 'PAST',
          discountPercent: 10,
          active: true,
          validTo: '2026-08-01',
        },
      },
      gross,
      '2026-09-18',
    )
    expect(expired.appliedPercent).toBe(0)
    expect(expired.sources[0]?.applied).toBe(false)
    expect(expired.sources[0]?.exclusionReason).toContain('expired')

    // Inactive promo
    const inactive = evaluateDiscounts(
      {
        promoCode: {
          code: 'OFF',
          discountPercent: 10,
          active: false,
        },
      },
      gross,
    )
    expect(inactive.appliedPercent).toBe(0)

    // Min spend not met (requires 20,000, gross is 10,000)
    const minSpend = evaluateDiscounts(
      {
        promoCode: {
          code: 'BIGSPEND',
          discountPercent: 15,
          active: true,
          minSpendPaisa: rupees(20000),
        },
      },
      gross,
    )
    expect(minSpend.appliedPercent).toBe(0)
    expect(minSpend.sources[0]?.exclusionReason).toContain('Minimum spend')

    // Valid promo
    const valid = evaluateDiscounts(
      {
        promoCode: {
          code: 'FESTIVE10',
          discountPercent: 10,
          active: true,
          validFrom: '2026-09-01',
          validTo: '2026-10-31',
          minSpendPaisa: rupees(5000),
        },
      },
      gross,
      '2026-09-18',
    )
    expect(valid.appliedPercent).toBe(10)
    expect(valid.discountPaisa).toBe(rupees(1000))
  })

  it('keeps Security Deposit completely separate from Rental Total, VAT, and discounts', () => {
    const pipeline = calculatePricingPipeline({
      equipmentSubtotalPaisa: rupees(50000),
      bundleSubtotalPaisa: rupees(0),
      servicesSubtotalPaisa: rupees(0),
      crewSubtotalPaisa: rupees(0),
      deliveryChargePaisa: rupees(0),
      fuelChargePaisa: rupees(0),
      discounts: { membershipPercent: 10 },
      vatEnabled: true,
      vatRatePercent: 13,
      manualDepositOverridePaisa: rupees(30000),
      depositOverrideReason: 'Approved by Manager',
      depositAuthorizedBy: 'USR-MGR-01',
    })

    // Subtotal: 50,000, Discount: 10% (5,000), Taxable: 45,000
    expect(pipeline.grossSubtotalPaisa).toBe(rupees(50000))
    expect(pipeline.taxableSubtotalPaisa).toBe(rupees(45000))
    // VAT 13% of 45,000 = 5,850
    expect(pipeline.vatPaisa).toBe(rupees(5850))
    // Rental Total: 45,000 + 5,850 = 50,850
    expect(pipeline.rentalTotalPaisa).toBe(rupees(50850))

    // Security Deposit: Overridden to 30,000
    expect(pipeline.securityDeposit.requiredPaisa).toBe(rupees(30000))
    expect(pipeline.securityDeposit.overridden).toBe(true)
    expect(pipeline.securityDeposit.overrideReason).toBe('Approved by Manager')

    // Grand requirement: 50,850 + 30,000 = 80,850
    expect(pipeline.grandTotalRequirementPaisa).toBe(rupees(80850))
  })

  it('calculates advance payment tiers correctly', () => {
    // <= 5,000 NPR -> 100% full advance
    expect(calculateAdvanceRequired(rupees(3500))).toBe(rupees(3500))
    expect(calculateAdvanceRequired(rupees(5000))).toBe(rupees(5000))

    // <= 10,000 NPR -> 5,000 NPR flat
    expect(calculateAdvanceRequired(rupees(7500))).toBe(rupees(5000))
    expect(calculateAdvanceRequired(rupees(10000))).toBe(rupees(5000))

    // > 10,000 NPR -> 50%
    expect(calculateAdvanceRequired(rupees(12000))).toBe(rupees(6000))
    expect(calculateAdvanceRequired(rupees(50000))).toBe(rupees(25000))
  })
})

describe('New Rental pricing regressions — October 2026', () => {
  it('accepts a standalone 30% manual discount without incorrectly applying the stacking cap or an approval gate', () => {
    const quote = evaluateDiscounts({ manualDiscountPercent: 30 }, rupees(100000))
    expect(quote.validationErrors).toEqual([])
    expect(quote.capped).toBe(false)
    expect(quote.appliedPercent).toBe(30)
    expect(quote.discountPaisa).toBe(rupees(30000))
    expect(bookingDiscountRows(quote)).toMatchObject([{ discountSource: 'Manual', percent: 30 }])
  })

  it('keeps the 25% combined-benefit cap and allocates exactly what the client was quoted', () => {
    const quote = evaluateDiscounts({ membershipPercent: 20, bundleSavingPercent: 10 }, rupees(100000))
    expect(quote.capped).toBe(true)
    expect(quote.appliedPercent).toBe(25)
    const rows = bookingDiscountRows(quote)
    expect(rows).toMatchObject([
      { discountSource: 'Membership', percent: 20 },
      { discountSource: 'Manual', percent: 5 },
    ])
    expect(rows.reduce((sum, row) => sum + row.percent, 0)).toBe(25)
  })

  it('checks coupon validity using the Kathmandu calendar, including the final valid day', () => {
    const promo = { code: 'LASTDAY', couponId: '11111111-1111-4111-8111-111111111111', discountPercent: 10, active: true, validFrom: '2026-10-14', validTo: '2026-10-14' }
    const lateUtc = new Date('2026-10-13T18:15:00.000Z')
    expect(promotionDateAd(lateUtc)).toBe('2026-10-14')
    expect(evaluateDiscounts({ promoCode: promo }, rupees(10000), lateUtc.toISOString()).appliedPercent).toBe(10)
    expect(evaluateDiscounts({ promoCode: promo }, rupees(10000), '2026-10-14').appliedPercent).toBe(10)
    const nextDay = evaluateDiscounts({ promoCode: promo }, rupees(10000), '2026-10-14T18:15:00.000Z')
    expect(nextDay.appliedPercent).toBe(0)
    expect(nextDay.sources[0]?.exclusionReason).toContain('expired')
  })

  it('saves coupon IDs and Women DoP discounts as their own database sources', () => {
    const couponId = '11111111-1111-4111-8111-111111111111'
    const quote = evaluateDiscounts({ manualDiscountPercent: 5, womenDopEligible: true,
      promoCode: { code: 'FESTIVAL', couponId, discountPercent: 10, active: true } }, rupees(10000), '2026-10-14')
    const rows = bookingDiscountRows(quote, 'Approved campaign', 'Accounts desk')
    expect(rows).toHaveLength(3)
    expect(rows.map((row) => row.discountSource)).toEqual(['Women-DoP 5%', 'Coupon', 'Manual'])
    expect(rows[1]).toMatchObject({ discountSource: 'Coupon', couponId, percent: 10 })
    expect(rows[2]?.reason).toContain('Accounts desk')
    expect(rows.reduce((sum, row) => sum + row.percent, 0)).toBe(20)
  })

  it('rejects an unverified coupon without a real coupon ID at persistence time', () => {
    const quote = evaluateDiscounts({ promoCode: { code: 'FAKE', discountPercent: 10, active: true } }, rupees(10000))
    expect(() => bookingDiscountRows(quote)).toThrow(/database coupon ID/)
  })

  it('refuses the student-plus-Women discount combination which the live database forbids', () => {
    const quote = evaluateDiscounts({ isStudentBundle: true, bundleSavingPercent: 15, womenDopEligible: true }, rupees(10000))
    expect(quote.validationErrors).toEqual(expect.arrayContaining([expect.stringContaining('exclusive')]))
    expect(() => bookingDiscountRows(quote)).toThrow(/exclusive/)
  })

  it('rejects invalid discounts rather than clipping a 150% request without warning', () => {
    const quote = evaluateDiscounts({ manualDiscountPercent: 150 }, rupees(10000))
    expect(quote.validationErrors).toHaveLength(1)
    expect(() => bookingDiscountRows(quote)).toThrow(/between 0% and 100%/)
  })

  it('automatically applies 20% staff discount for staff client and converts to Staff row (W68)', () => {
    const quote = evaluateDiscounts({ isStaffClient: true }, rupees(10000))
    expect(quote.appliedPercent).toBe(20)
    const staffSource = quote.sources.find((s) => s.discountSource === 'Staff')
    expect(staffSource?.applied).toBe(true)
    expect(staffSource?.percent).toBe(20)

    const rows = bookingDiscountRows(quote)
    expect(rows).toEqual([
      {
        discountSource: 'Staff',
        percent: 20,
        reason: 'Staff Discount (20%)',
        approverId: null,
      },
    ])
  })

  it('respects custom staffDiscountPercent and staffDiscountRemoved toggle (W68 / Law 10)', () => {
    // Custom percentage from settings
    const quoteCustom = evaluateDiscounts({ isStaffClient: true, staffDiscountPercent: 25 }, rupees(10000))
    expect(quoteCustom.appliedPercent).toBe(25)
    expect(bookingDiscountRows(quoteCustom)).toEqual([
      {
        discountSource: 'Staff',
        percent: 25,
        reason: 'Staff Discount (25%)',
        approverId: null,
      },
    ])

    // Removed by user without approval gate
    const quoteRemoved = evaluateDiscounts({ isStaffClient: true, staffDiscountRemoved: true }, rupees(10000))
    expect(quoteRemoved.appliedPercent).toBe(0)
    const staffSource = quoteRemoved.sources.find((s) => s.discountSource === 'Staff')
    expect(staffSource?.applied).toBe(false)
    expect(staffSource?.exclusionReason).toContain('removed')
    expect(bookingDiscountRows(quoteRemoved)).toEqual([])
  })

  it('excludes staff discount from stacking with student bundles', () => {
    const quote = evaluateDiscounts(
      { isStudentBundle: true, bundleSavingPercent: 15, isStaffClient: true },
      rupees(10000),
    )
    expect(quote.appliedPercent).toBe(15)
    const staffSource = quote.sources.find((s) => s.discountSource === 'Staff')
    expect(staffSource?.applied).toBe(false)
    expect(staffSource?.exclusionReason).toContain('Student bundles do not stack')
  })
})

describe('T8-05 · Member benefits in pricing pipeline', () => {
  it('applies member plan individual discount on equipment', () => {
    const pipeline = calculatePricingPipeline({
      equipmentSubtotalPaisa: rupees(10000),
      bundleSubtotalPaisa: rupees(0),
      servicesSubtotalPaisa: rupees(0),
      crewSubtotalPaisa: rupees(0),
      deliveryChargePaisa: rupees(0),
      fuelChargePaisa: rupees(0),
      discounts: {
        membershipPercent: 15,
        membershipBundlePercent: 7,
        membershipPlanName: 'Creator',
      },
      vatEnabled: false,
    })
    expect(pipeline.discounts.appliedPercent).toBe(15)
    expect(pipeline.discounts.discountPaisa).toBe(rupees(1500))
    expect(pipeline.taxableSubtotalPaisa).toBe(rupees(8500))
    const rows = bookingDiscountRows(pipeline.discounts)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      discountSource: 'Membership',
      percent: 15,
      reason: 'Creator Membership Discount',
    })
  })

  it('applies member plan bundle discount on bundles', () => {
    const pipeline = calculatePricingPipeline({
      equipmentSubtotalPaisa: rupees(0),
      bundleSubtotalPaisa: rupees(20000),
      servicesSubtotalPaisa: rupees(0),
      crewSubtotalPaisa: rupees(0),
      deliveryChargePaisa: rupees(0),
      fuelChargePaisa: rupees(0),
      discounts: {
        membershipPercent: 15,
        membershipBundlePercent: 7,
        membershipPlanName: 'Creator',
      },
      vatEnabled: false,
    })
    expect(pipeline.discounts.appliedPercent).toBe(7)
    expect(pipeline.discounts.discountPaisa).toBe(rupees(1400))
    expect(pipeline.taxableSubtotalPaisa).toBe(rupees(18600))
    const rows = bookingDiscountRows(pipeline.discounts)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      discountSource: 'Membership',
      percent: 7,
      reason: 'Creator Bundle Discount',
    })
  })

  it('takes the member percent off the gear only, never crew or transport (bug-review #6)', () => {
    // Rs 10,000 equipment + Rs 80,000 crew + Rs 10,000 transport, 10% item discount:
    // Rs 1,000 off, not Rs 10,000.
    const pipeline = calculatePricingPipeline({
      equipmentSubtotalPaisa: rupees(10000),
      bundleSubtotalPaisa: rupees(0),
      servicesSubtotalPaisa: rupees(0),
      crewSubtotalPaisa: rupees(80000),
      deliveryChargePaisa: rupees(10000),
      fuelChargePaisa: rupees(0),
      discounts: { membershipPercent: 10, membershipBundlePercent: 5, membershipPlanName: 'Creator' },
      vatEnabled: false,
    })
    expect(pipeline.discounts.discountPaisa).toBe(rupees(1000))
    // Stored as the percent of the whole subtotal that yields that amount, so the
    // server (which applies the summed percent to the subtotal) bills the same.
    const rows = bookingDiscountRows(pipeline.discounts)
    expect(rows).toEqual([expect.objectContaining({ discountSource: 'Membership', percent: 1 })])
  })

  it('carries the plan item % / bundle % on the membership rows so the server can follow later crew edits (bug-review #6)', () => {
    const both = calculatePricingPipeline({
      equipmentSubtotalPaisa: rupees(10000),
      bundleSubtotalPaisa: rupees(20000),
      servicesSubtotalPaisa: rupees(0),
      crewSubtotalPaisa: rupees(70000),
      deliveryChargePaisa: rupees(0),
      fuelChargePaisa: rupees(0),
      discounts: { membershipPercent: 10, membershipBundlePercent: 5 },
      vatEnabled: false,
    })
    expect(bookingDiscountRows(both.discounts)).toEqual([
      expect.objectContaining({ discountSource: 'Membership', percent: 2, memberItemPercent: 10, memberBundlePercent: 5 }),
    ])
    const itemsOnly = calculatePricingPipeline({
      equipmentSubtotalPaisa: rupees(7000),
      bundleSubtotalPaisa: rupees(0),
      servicesSubtotalPaisa: rupees(0),
      crewSubtotalPaisa: rupees(3000),
      deliveryChargePaisa: rupees(0),
      fuelChargePaisa: rupees(0),
      discounts: { membershipPercent: 10, membershipBundlePercent: 5 },
      vatEnabled: false,
    })
    const rows = bookingDiscountRows(itemsOnly.discounts)
    expect(rows).toEqual([expect.objectContaining({ discountSource: 'Membership', percent: 7, memberItemPercent: 10 })])
    expect(rows[0]).not.toHaveProperty('memberBundlePercent')
  })

  it('weights item and bundle member discounts over the gear only, with crew on the booking', () => {
    // 10,000 equipment @ 10% + 20,000 bundle @ 5% = 2,000 off; crew 70,000 untouched.
    const pipeline = calculatePricingPipeline({
      equipmentSubtotalPaisa: rupees(10000),
      bundleSubtotalPaisa: rupees(20000),
      servicesSubtotalPaisa: rupees(0),
      crewSubtotalPaisa: rupees(70000),
      deliveryChargePaisa: rupees(0),
      fuelChargePaisa: rupees(0),
      discounts: { membershipPercent: 10, membershipBundlePercent: 5 },
      vatEnabled: false,
    })
    expect(pipeline.discounts.discountPaisa).toBe(rupees(2000))
    expect(pipeline.discounts.appliedPercent).toBe(2)
  })

  it('weights member discounts accurately when equipment and bundles are both on the booking', () => {
    // 10,000 Rs equipment @ 15% = 1,500 Rs
    // 10,000 Rs bundle @ 7% = 700 Rs
    // Total discount = 2,200 Rs (11% of 20,000)
    const pipeline = calculatePricingPipeline({
      equipmentSubtotalPaisa: rupees(10000),
      bundleSubtotalPaisa: rupees(10000),
      servicesSubtotalPaisa: rupees(0),
      crewSubtotalPaisa: rupees(0),
      deliveryChargePaisa: rupees(0),
      fuelChargePaisa: rupees(0),
      discounts: {
        membershipPercent: 15,
        membershipBundlePercent: 7,
        membershipPlanName: 'Creator',
      },
      vatEnabled: false,
    })
    expect(pipeline.discounts.appliedPercent).toBe(11)
    expect(pipeline.discounts.discountPaisa).toBe(rupees(2200))
    expect(pipeline.taxableSubtotalPaisa).toBe(rupees(17800))
    const rows = bookingDiscountRows(pipeline.discounts)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      discountSource: 'Membership',
      percent: 11,
      reason: 'Creator Membership (15% items, 7% bundles)',
    })
  })

  it('excludes member discounts on student bundles per 21 Jul bundle lock', () => {
    const pipeline = calculatePricingPipeline({
      equipmentSubtotalPaisa: rupees(10000),
      bundleSubtotalPaisa: rupees(10000),
      servicesSubtotalPaisa: rupees(0),
      crewSubtotalPaisa: rupees(0),
      deliveryChargePaisa: rupees(0),
      fuelChargePaisa: rupees(0),
      discounts: {
        isStudentBundle: true,
        bundleSavingPercent: 10,
        membershipPercent: 15,
        membershipBundlePercent: 7,
        membershipPlanName: 'Creator',
      },
      vatEnabled: false,
    })
    expect(pipeline.discounts.appliedPercent).toBe(10)
    const rows = bookingDiscountRows(pipeline.discounts)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.discountSource).toBe('Student')
    const unappliedMember = pipeline.discounts.sources.filter((s) => s.discountSource === 'Membership')
    expect(unappliedMember.every((s) => !s.applied)).toBe(true)
    expect(unappliedMember[0]?.exclusionReason).toContain('Student bundles do not stack')
  })

  it('enforces 25% stacking cap with member discounts and additional benefits', () => {
    // 20% member + 10% promo = 30% -> capped at 25%
    const pipeline = calculatePricingPipeline({
      equipmentSubtotalPaisa: rupees(20000),
      bundleSubtotalPaisa: rupees(0),
      servicesSubtotalPaisa: rupees(0),
      crewSubtotalPaisa: rupees(0),
      deliveryChargePaisa: rupees(0),
      fuelChargePaisa: rupees(0),
      discounts: {
        membershipPercent: 20,
        membershipPlanName: 'Cinematographer',
        promoCode: {
          code: 'BONUS10',
          couponId: '11111111-1111-4111-8111-111111111111',
          discountPercent: 10,
          active: true,
        },
      },
      vatEnabled: false,
    })
    expect(pipeline.discounts.capped).toBe(true)
    expect(pipeline.discounts.appliedPercent).toBe(25)
    expect(pipeline.discounts.discountPaisa).toBe(rupees(5000))
    const rows = bookingDiscountRows(pipeline.discounts)
    expect(rows).toMatchObject([
      { discountSource: 'Membership', percent: 20 },
      { discountSource: 'Coupon', percent: 5 },
    ])
  })
})

// RULING 2026-11-30 W65 (built 2026-12-22): the online cart uses the same tiered advance as staff bookings.
describe('onlineRequestTotals — W65 tiered advance and whole-rupee VAT', () => {
  it('Rs 4,000 rent: VAT Rs 520, total Rs 4,520, advance is the full amount', () => {
    const t = onlineRequestTotals(rupees(4000))
    expect(t.vatPaisa).toBe(52000)
    expect(t.totalPaisa).toBe(452000)
    expect(t.advanceDuePaisa).toBe(452000)
    expect(advanceRuleLabel(t.totalPaisa, t.advanceDuePaisa)).toBe('full amount')
  })
  it('Rs 8,000 rent: total Rs 9,040, advance is Rs 5,000', () => {
    const t = onlineRequestTotals(rupees(8000))
    expect(t.totalPaisa).toBe(904000)
    expect(t.advanceDuePaisa).toBe(500000)
    expect(advanceRuleLabel(t.totalPaisa, t.advanceDuePaisa)).toBe('Rs 5,000')
  })
  it('Rs 20,000 rent: total Rs 22,600, advance is 50% (Rs 11,300)', () => {
    const t = onlineRequestTotals(rupees(20000))
    expect(t.totalPaisa).toBe(2260000)
    expect(t.advanceDuePaisa).toBe(1130000)
    expect(advanceRuleLabel(t.totalPaisa, t.advanceDuePaisa)).toBe('50%')
  })
  it('VAT rounds to whole rupees (Rs 1,234.56 rent)', () => {
    const t = onlineRequestTotals(123456 as never)
    expect(t.vatPaisa % 100).toBe(0)
  })
})
