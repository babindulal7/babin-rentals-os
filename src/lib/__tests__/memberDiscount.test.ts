import { describe, expect, it } from 'vitest'
import { bookingDiscountPercentOf } from '../memberDiscount'

/* Bug-review #6 — the TS mirror of booking_discount_percent_of (0316). */
describe('bookingDiscountPercentOf', () => {
  const gear = [
    { lineType: 'Equipment', amount: 7000 },
    { lineType: 'Equipment', isIncluded: true, amount: 0 },
  ]

  it('reads plain rows exactly as before: the sum of the stored percents', () => {
    expect(bookingDiscountPercentOf([{ percent: 7 }, { percent: 3 }], gear, 10000)).toBe(10)
    expect(bookingDiscountPercentOf([{ percent: 7, memberItemPercent: null, memberBundlePercent: null }], gear, 14000)).toBe(7)
  })

  it('keeps the member share on the gear when the bill grows (crew added)', () => {
    const rows = [{ percent: 7, memberItemPercent: 10 }]
    expect(bookingDiscountPercentOf(rows, gear, 10000)).toBe(7)
    expect(bookingDiscountPercentOf(rows, gear, 14000)).toBe(5) // Rs 700 of Rs 14,000
  })

  it('applies the bundle % to Bundle lines and never to included parts, services or sub-rentals', () => {
    const lines = [
      { lineType: 'Equipment', amount: 10000 },
      { lineType: 'Accessory', amount: 2000 },
      { lineType: 'Bundle', amount: 20000 },
      { lineType: 'Equipment', hasParent: true, amount: 5000 },
      { lineType: 'Service', amount: 3000 },
      { lineType: 'Sub-rental', amount: 4000 },
    ]
    // 10% x 12,000 + 5% x 20,000 = 2,200 of 44,000 = 5%.
    expect(bookingDiscountPercentOf([{ percent: 0, memberItemPercent: 10, memberBundlePercent: 5 }], lines, 44000)).toBe(5)
  })

  it('rounds each scoped row to 2 dp, as booking_discounts.percent is stored', () => {
    // 700 of 15,000 = 4.666...%
    expect(bookingDiscountPercentOf([{ percent: 4.67, memberItemPercent: 10 }], gear, 15000)).toBe(4.67)
  })

  it('keeps the stack inside the Law 10 cap by trimming the member share', () => {
    const lines = [{ lineType: 'Equipment', amount: 10000 }]
    // Staff 20% stored; the member 10% of an all-gear bill would make 30.
    expect(bookingDiscountPercentOf([{ percent: 20 }, { percent: 5, memberItemPercent: 10 }], lines, 10000)).toBe(25)
    // A lone member row is not stack-capped.
    expect(bookingDiscountPercentOf([{ percent: 30, memberItemPercent: 30 }], lines, 10000)).toBe(30)
  })

  it('bills no member share on an empty bill', () => {
    expect(bookingDiscountPercentOf([{ percent: 7, memberItemPercent: 10 }], gear, 0)).toBe(0)
  })
})
