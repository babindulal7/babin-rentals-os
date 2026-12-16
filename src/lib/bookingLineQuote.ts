/**
 * # One booking line through the quote engine — shared by screen and submit
 *
 * 0168 (G3): a product with a pricing structure (tiles) or a ruleset is priced
 * by `quoteUnitPrice()`, and the quoted total rides the line as `line_total`
 * so the invoice reproduces the quote. This module is the single place that
 * decides whether and how a New Rental line is quoted, so the total the
 * operator sees and the `line_total` the submit sends are the same figure
 * (bug-review #5).
 *
 * Three rules the submit used to get wrong:
 *
 *  1. **An included bundle part is never quoted.** Its price is inside the
 *     bundle's. `create_booking` zeroes its rate but keeps a sent `line_total`,
 *     so quoting it billed the part on top of the bundle. A line linked to a
 *     parent is treated the same way — the server prices it at 0 too.
 *  2. **Consumables and flat services cover one day**, as everywhere else
 *     (`lineAmountPaisa`, the submitted `days`, `create_booking`'s T3-30).
 *  3. **The screen runs the same quote** (`useNewRentalPricing`), so a
 *     structure-priced line is shown at the price it is stored at.
 */

import { kathmanduCivil, NPT_OFFSET_MIN } from './bs'
import { toRupees, type Paisa } from './money'
import { quoteUnitPrice } from './pricingStructures'
import type { ProductPricingTerms } from './queries/productPricingTerms'

const PRODUCT_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The fields of a New Rental line the quote reads. */
export interface QuotableLine {
  productId?: string | null | undefined
  isIncluded?: boolean | undefined
  parentClientUuid?: string | null | undefined
  qty: number
  days: number
  ratePaisa: number
  trackingMode?: string | undefined
  isConsumable?: boolean | undefined
  serviceBasis?: string | undefined
}

export interface LineQuoteContext {
  terms: ReadonlyMap<string, ProductPricingTerms>
  /** Pickup civil day in Kathmandu, `YYYY-MM-DD`. */
  pickupDay: string
  /** `HH:MM` NPT. */
  pickupTime: string
  /** `HH:MM` NPT. */
  returnTime: string
}

export interface LineQuoteFields {
  lineTotal?: number
  priceBreakdown?: Record<string, unknown>
}

/** Build the quote context from the booking's pickup and return instants. */
export function lineQuoteContext(
  terms: ReadonlyMap<string, ProductPricingTerms>,
  pickupAt: Date,
  returnAt: Date,
): LineQuoteContext {
  const nptClock = (d: Date): string => new Date(d.getTime() + NPT_OFFSET_MIN * 60_000).toISOString().slice(11, 16)
  return {
    terms,
    pickupDay: new Date(kathmanduCivil(pickupAt)).toISOString().slice(0, 10),
    pickupTime: nptClock(pickupAt),
    returnTime: nptClock(returnAt),
  }
}

/** Days a line is billed for: one for consumables and flat services. */
export function lineBillableDays(line: QuotableLine): number {
  const oneOff = line.trackingMode === 'Consumable' || line.isConsumable === true || line.serviceBasis === 'Flat'
  return oneOff ? 1 : line.days
}

/** The product id the quote reads, or `null` when the line has none (or it is not a uuid). */
export function quotableProductId(line: QuotableLine): string | null {
  return line.productId && PRODUCT_UUID_RE.test(line.productId) ? line.productId : null
}

/**
 * Quote totals for one line, or `{}` for the flat-rate path: no terms, an
 * included or parent-linked bundle part, or a quote that fails (quoting never
 * blocks booking).
 */
export function quoteFieldsForLine(line: QuotableLine, ctx: LineQuoteContext): LineQuoteFields {
  if (line.isIncluded || line.parentClientUuid) return {}
  const productId = quotableProductId(line)
  const lineTerms = productId ? ctx.terms.get(productId) : undefined
  if (!lineTerms || (!lineTerms.structure && lineTerms.rules.length === 0)) return {}
  const days = lineBillableDays(line)
  try {
    const base = lineTerms.structure
      ? { method: 'structure' as const, structure: lineTerms.structure }
      : { method: 'flat' as const, perDayPaisa: line.ratePaisa }
    const quote = quoteUnitPrice({
      base,
      rules: lineTerms.rules,
      pickupDay: ctx.pickupDay,
      days,
      pickupTime: ctx.pickupTime,
      returnTime: ctx.returnTime,
    })
    return {
      lineTotal: toRupees((quote.unitTotalPaisa * line.qty) as Paisa),
      priceBreakdown: {
        source: 'pricing-quote-v1',
        productId,
        method: base.method,
        pickupDay: ctx.pickupDay,
        days,
        qty: line.qty,
        chargedDays: quote.chargedDays,
        unitTotalPaisa: quote.unitTotalPaisa,
        adjustments: quote.adjustments.map((a) => ({ rule: a.rule, deltaPaisa: a.deltaPaisa })),
        notes: quote.notes,
      },
    }
  } catch {
    return {}
  }
}

/**
 * The quoted total of a line in paisa — what the submit will store as its
 * `line_total` — or `null` when the line takes the flat-rate path.
 */
export function quotedLineAmountPaisa(line: QuotableLine, ctx: LineQuoteContext | null): Paisa | null {
  if (!ctx) return null
  const q = quoteFieldsForLine(line, ctx)
  if (!q.priceBreakdown) return null
  const unit = q.priceBreakdown['unitTotalPaisa']
  return typeof unit === 'number' ? ((unit * line.qty) as Paisa) : null
}
