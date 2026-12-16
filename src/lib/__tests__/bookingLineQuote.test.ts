import { describe, expect, it } from 'vitest'
import {
  lineBillableDays,
  lineQuoteContext,
  quoteFieldsForLine,
  quotedLineAmountPaisa,
} from '../bookingLineQuote'
import type { ProductPricingTerms } from '../queries/productPricingTerms'

const PRODUCT = '22222222-2222-4222-8222-222222222222'
const TERMS = new Map<string, ProductPricingTerms>([
  [PRODUCT, { structure: { tiles: [{ days: 2, pricePaisa: 1_200_000 }], extraDayPaisa: 500_000 }, rules: [] }],
])
const CTX = lineQuoteContext(TERMS, new Date('2026-11-01T03:15:00Z'), new Date('2026-11-03T03:15:00Z'))

describe('quoteFieldsForLine — bug-review #5', () => {
  it('quotes a structure-priced line', () => {
    const q = quoteFieldsForLine({ productId: PRODUCT, qty: 1, days: 2, ratePaisa: 0 }, CTX)
    expect(q.lineTotal).toBe(12000)
  })

  it('never quotes an included bundle part — the bundle price covers it', () => {
    expect(quoteFieldsForLine({ productId: PRODUCT, isIncluded: true, qty: 1, days: 2, ratePaisa: 0 }, CTX)).toEqual({})
    expect(
      quoteFieldsForLine({ productId: PRODUCT, parentClientUuid: 'p-1', qty: 1, days: 2, ratePaisa: 0 }, CTX),
    ).toEqual({})
  })

  it('quotes consumables and flat services for one day, not the booking days', () => {
    expect(lineBillableDays({ qty: 1, days: 5, ratePaisa: 0, trackingMode: 'Consumable' })).toBe(1)
    expect(lineBillableDays({ qty: 1, days: 5, ratePaisa: 0, serviceBasis: 'Flat' })).toBe(1)
    expect(lineBillableDays({ qty: 1, days: 5, ratePaisa: 0, serviceBasis: 'Per day' })).toBe(5)
    const q = quoteFieldsForLine({ productId: PRODUCT, qty: 1, days: 5, ratePaisa: 0, isConsumable: true }, CTX)
    // one day → the 2-day tile is the cheapest cover, not 2 tiles + extra days
    expect(q.priceBreakdown?.['days']).toBe(1)
  })

  it('gives the screen the same figure the submit stores', () => {
    const line = { productId: PRODUCT, qty: 2, days: 3, ratePaisa: 0 }
    const q = quoteFieldsForLine(line, CTX)
    expect(quotedLineAmountPaisa(line, CTX)).toBe((q.lineTotal ?? NaN) * 100)
    expect(quotedLineAmountPaisa({ ...line, isIncluded: true }, CTX)).toBeNull()
    expect(quotedLineAmountPaisa(line, null)).toBeNull()
  })
})
