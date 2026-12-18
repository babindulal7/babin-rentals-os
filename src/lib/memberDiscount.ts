/**
 * # Booking discount as a percent of a bill — membership scoped to the gear
 *
 * Bug-review #6 · ruling T8-05 (docs/plans/T8_MEMBERSHIP_CREW.md): a member's
 * plan discount is the individual % on items and the bundle % on bundles —
 * never on crew, transport or services.
 *
 * Invoices carry ONE header percent of their subtotal (R-17). A Membership row
 * written since migration 0316 carries the plan's item % / bundle %
 * (`member_item_percent` / `member_bundle_percent`), and its share of that
 * header percent is recomputed from the booking's CURRENT lines, so adding
 * crew or transport later does not grow the member discount. This is the TS
 * mirror of `booking_discount_percent_of` (0316); the invoice preview uses it
 * so the screen shows what `create_invoice` will pin.
 *
 * A row without the scope (every row written before 0316, and every
 * non-membership row) counts its stored percent, exactly as before.
 */

export interface BookingDiscountRowLike {
  /** `booking_discounts.percent` — the booking-time percent of the bill. */
  percent: number
  /** `booking_discounts.member_item_percent` — null/undefined on a plain row. */
  memberItemPercent?: number | null | undefined
  /** `booking_discounts.member_bundle_percent` — null/undefined on a plain row. */
  memberBundlePercent?: number | null | undefined
}

export interface BillLineLike {
  /** `booking_lines.line_type` ('Equipment', 'Accessory', 'Bundle', ...). */
  lineType: string
  isIncluded?: boolean | null | undefined
  /** True when the line is linked to a parent line (an included bundle part). */
  hasParent?: boolean | null | undefined
  /** What the line bills, in the same unit as `gross`. */
  amount: number
}

/** Law 10 stacking cap, as `enforce_booking_discount_stacking` applies it. */
const STACK_CAP_PERCENT = 25
const LONE_ROW_CAP_PERCENT = 100

/** Postgres `round(x, 2)` — half away from zero. */
function round2(x: number): number {
  return (Math.sign(x) * Math.round(Math.abs(x) * 100 + 1e-9)) / 100
}

function isScoped(row: BookingDiscountRowLike): boolean {
  return (
    (row.memberItemPercent !== null && row.memberItemPercent !== undefined) ||
    (row.memberBundlePercent !== null && row.memberBundlePercent !== undefined)
  )
}

/**
 * The booking's stacked discount as a percent of a bill of `gross`
 * (`booking_discount_percent_of`, 0316).
 */
export function bookingDiscountPercentOf(
  rows: readonly BookingDiscountRowLike[],
  lines: readonly BillLineLike[],
  gross: number,
): number {
  const plainRows = rows.filter((r) => !isScoped(r))
  const scopedRows = rows.filter(isScoped)
  const plain = plainRows.reduce((sum, r) => sum + (Number(r.percent) || 0), 0)
  if (scopedRows.length === 0) return plain

  let items = 0
  let bundles = 0
  for (const line of lines) {
    if ((line.lineType === 'Equipment' || line.lineType === 'Accessory') && !line.isIncluded && !line.hasParent) {
      items += line.amount
    } else if (line.lineType === 'Bundle') {
      bundles += line.amount
    }
  }

  const scoped =
    gross > 0
      ? scopedRows.reduce(
          (sum, r) => sum + round2(((r.memberItemPercent ?? 0) * items + (r.memberBundlePercent ?? 0) * bundles) / gross),
          0,
        )
      : 0

  const applying = rows.filter(
    (r) => r.percent > 0 || (r.memberItemPercent ?? 0) > 0 || (r.memberBundlePercent ?? 0) > 0,
  ).length
  const cap = applying > 1 ? STACK_CAP_PERCENT : LONE_ROW_CAP_PERCENT
  return round2(plain + Math.max(0, Math.min(scoped, cap - plain)))
}
