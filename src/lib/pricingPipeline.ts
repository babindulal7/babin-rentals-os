import { roundHalfUp, formatMoney, type Paisa } from './money'
import { getBusinessToday, kathmanduCivil } from './bs'

/**
 * # Canonical Pricing Pipeline — Babin Rentals OS (Task 6)
 *
 * Implements the 13-step canonical calculation pipeline:
 *  1. Equipment subtotal (standalone items)
 *  2. Bundle subtotal (bundle lines)
 *  3. Services subtotal (services & custom manual items)
 *  4. Crew subtotal (day rates * days + overtime + accommodation + meals)
 *  5. Delivery / other fees (delivery charge + fuel charge)
 *  6. Eligible discounts (membership, duration, women DoP/director, promo, manual)
 *  7. Discount stacking cap (25% max cap; Student/College bundle protection)
 *  8. Taxable subtotal (Subtotal - Discount + Taxable transport/fees)
 *  9. VAT (13% or configured rate)
 * 10. Rental total (Taxable + VAT)
 * 11. Security deposit (Liability, NOT revenue, not taxable, not discountable)
 * 12. Advance required (Tiered: <= 5,000 full, <= 10,000 5,000, > 10,000 50%)
 * 13. Grand amount due / booking requirement
 */

export const DISCOUNT_STACKING_CAP_PERCENT = 25
export const DEFAULT_VAT_RATE_PERCENT = 13
export const WOMEN_DOP_DISCOUNT_PERCENT = 5

/** Promotions use the Kathmandu calendar date, not the UTC date of the pickup. */
export function promotionDateAd(instant: Date): string {
  if (!Number.isFinite(instant.getTime())) throw new Error('Invalid promotional booking date')
  return new Date(kathmanduCivil(instant)).toISOString().slice(0, 10)
}

/** Legacy ISO inputs are normalized; date-only AD strings are preserved. */
function normalizePromotionDate(value?: string): string {
  if (!value) return getBusinessToday().toISOString().slice(0, 10)
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  return promotionDateAd(new Date(value))
}

export interface PromoCodeDefinition {
  code: string
  discountPercent: number
  active: boolean
  description?: string
  validFrom?: string // ISO date
  validTo?: string // ISO date
  applicableCategories?: readonly string[] // If empty, applies to all
  minSpendPaisa?: Paisa
  allowStacking?: boolean
  /** `coupons.id` — carried to booking_discounts.coupon_id. */
  couponId?: string
}

export interface DiscountDetails {
  membershipPercent?: number | undefined
  membershipBundlePercent?: number | undefined
  membershipPlanName?: string | undefined
  durationPercent?: number | undefined
  bundleSavingPercent?: number | undefined
  womenDopEligible?: boolean | undefined
  promoCode?: PromoCodeDefinition | null | undefined
  manualDiscountPercent?: number | undefined
  manualDiscountReason?: string | null | undefined
  manualDiscountAuthorizedBy?: string | null | undefined
  isStudentBundle?: boolean | undefined
  isStaffClient?: boolean | undefined
  staffDiscountPercent?: number | undefined
  staffDiscountRemoved?: boolean | undefined
  equipmentSubtotalPaisa?: Paisa | undefined
  bundleSubtotalPaisa?: Paisa | undefined
}

/* RULING 2026-10-07: the hard-coded PROMO_CODES demo table is deleted. A code exists only as a
   row in `coupons` (see lib/queries/couponLookup.ts); the pipeline receives the resolved definition. */

export interface PricingPipelineInput {
  equipmentSubtotalPaisa: Paisa
  bundleSubtotalPaisa: Paisa
  subRentalSubtotalPaisa?: Paisa | undefined
  consumablesSubtotalPaisa?: Paisa | undefined
  servicesSubtotalPaisa: Paisa
  crewSubtotalPaisa: Paisa
  deliveryChargePaisa: Paisa
  fuelChargePaisa: Paisa
  discounts?: DiscountDetails | undefined
  vatEnabled: boolean
  vatRatePercent?: number | undefined
  // Security deposit
  recommendedDepositPaisa?: Paisa | undefined
  manualDepositOverridePaisa?: Paisa | null | undefined
  depositOverrideReason?: string | null | undefined
  depositAuthorizedBy?: string | null | undefined
  // Booking instant/dates for promo check
  bookingDateAd?: string | undefined
}

export interface AppliedDiscountBreakdown {
  rawTotalPercent: number
  appliedPercent: number
  capped: boolean
  discountPaisa: Paisa
  sources: Array<{
    name: string
    percent: number
    applied: boolean
    /** Database provenance; create_booking must preserve this source. */
    discountSource?: 'Manual' | 'Membership' | 'Coupon' | 'Women-DoP 5%' | 'Student' | 'College' | 'Named-client rates' | 'Staff'
    couponId?: string
    /** Actual percentage after stacking, as stored in booking_discounts. */
    effectivePercent?: number
    /**
     * Membership rows only (bug-review #6, 0316): the plan's item % / bundle %
     * this row applies to the gear. Stored as booking_discounts.member_item_percent /
     * member_bundle_percent so the invoice recomputes the member share from the
     * booking's CURRENT lines; `percent` stays the booking-time share of gross.
     */
    memberItemPercent?: number
    memberBundlePercent?: number
    exclusionReason?: string
  }>
  validationErrors: string[]
}

export interface SecurityDepositDetails {
  recommendedPaisa: Paisa
  overridden: boolean
  requiredPaisa: Paisa
  overrideReason: string | null
  authorizedBy: string | null
  validationErrors: string[]
}

export interface PricingPipelineResult {
  // Step 1 - 5: Subtotals
  equipmentSubtotalPaisa: Paisa
  bundleSubtotalPaisa: Paisa
  subRentalSubtotalPaisa: Paisa
  consumablesSubtotalPaisa?: Paisa
  servicesSubtotalPaisa: Paisa
  crewSubtotalPaisa: Paisa
  deliverySubtotalPaisa: Paisa
  grossSubtotalPaisa: Paisa

  // Step 6 - 7: Discounts
  discounts: AppliedDiscountBreakdown

  // Step 8: Taxable subtotal
  taxableSubtotalPaisa: Paisa

  // Step 9: VAT
  vatRatePercent: number
  vatPaisa: Paisa

  // Step 10: Rental total
  rentalTotalPaisa: Paisa

  // Step 11: Security deposit (held liability, separate from rental charges)
  securityDeposit: SecurityDepositDetails

  // Step 12: Advance required
  advanceRequiredPaisa: Paisa

  // Step 13: Grand booking requirement
  grandTotalRequirementPaisa: Paisa
}

/** Round paisa half-up to the nearest rupee (multiples of 100 paisa) */
function toWholeRupeePaisa(paisa: number): Paisa {
  return (roundHalfUp(paisa / 100) * 100) as Paisa
}

/**
 * Calculates advance required based on Babin Rentals rules:
 * - Rental total <= NPR 5,000 (500,000 paisa) -> Full advance (100%)
 * - Rental total <= NPR 10,000 (1,000,000 paisa) -> NPR 5,000 (500,000 paisa)
 * - Rental total > NPR 10,000 -> 50% advance
 */
export function calculateAdvanceRequired(rentalTotalPaisa: Paisa): Paisa {
  if (rentalTotalPaisa <= 0) return 0 as Paisa
  const fiveThousand = 500000
  const tenThousand = 1000000

  if (rentalTotalPaisa <= fiveThousand) {
    return rentalTotalPaisa
  }
  if (rentalTotalPaisa <= tenThousand) {
    return toWholeRupeePaisa(Math.min(rentalTotalPaisa, fiveThousand))
  }
  return toWholeRupeePaisa(rentalTotalPaisa * 0.5)
}

/**
 * RULING 2026-12-22 (W65 + R-22.3, built): the online request's VAT and advance.
 * VAT is rounded to whole rupees and the advance follows the tiered rule above, so the
 * website cart quotes the same figures as submit_booking_request (0344) and the staff desk.
 */
export function onlineRequestTotals(
  subtotalPaisa: Paisa,
  vatRatePercent = 13,
): { vatPaisa: Paisa; totalPaisa: Paisa; advanceDuePaisa: Paisa } {
  const vatPaisa = toWholeRupeePaisa(subtotalPaisa * (vatRatePercent / 100))
  const totalPaisa = ((subtotalPaisa as number) + (vatPaisa as number)) as Paisa
  return { vatPaisa, totalPaisa, advanceDuePaisa: calculateAdvanceRequired(totalPaisa) }
}

/** Plain words for which advance tier applies: the cart and payment page label. */
export function advanceRuleLabel(totalPaisa: Paisa, advancePaisa: Paisa): string {
  if (totalPaisa > 0 && advancePaisa >= totalPaisa) return 'full amount'
  if (totalPaisa <= 1000000) return 'Rs 5,000'
  return '50%'
}

/**
 * Evaluates discount rules, stacking exclusions, and 25% stacking cap.
 */
export function evaluateDiscounts(
  discounts: DiscountDetails | undefined,
  grossSubtotalPaisa: Paisa,
  bookingDateAd?: string,
): AppliedDiscountBreakdown {
  if (!discounts) {
    return {
      rawTotalPercent: 0,
      appliedPercent: 0,
      capped: false,
      discountPaisa: 0 as Paisa,
      sources: [],
      validationErrors: [],
    }
  }

  const validationErrors: string[] = []
  const manual = discounts.manualDiscountPercent ?? 0
  if (!Number.isFinite(manual) || manual < 0 || manual > 100) {
    validationErrors.push('Manual discount must be between 0% and 100%.')
  }

  const sources: AppliedDiscountBreakdown['sources'] = []
  const isStudent = Boolean(discounts.isStudentBundle)
  if (isStudent && (discounts.bundleSavingPercent ?? 0) > 0 && (Boolean(discounts.womenDopEligible) || manual > 0)) {
    validationErrors.push('Student bundle discounts are exclusive in the database. Remove the manual/Women DoP addition, or select a different bundle rate.')
  }

  // 1. Student bundle protection:
  // If student bundle is chosen, policy excludes other extra discounts (membership, duration, promo)
  if (isStudent) {
    if (discounts.bundleSavingPercent && discounts.bundleSavingPercent > 0) {
      sources.push({
        name: 'Student Bundle Rate',
        discountSource: 'Student',
        percent: discounts.bundleSavingPercent,
        applied: true,
      })
    }
    if (discounts.membershipPercent && discounts.membershipPercent > 0) {
      sources.push({
        name: discounts.membershipPlanName ? `${discounts.membershipPlanName} Membership Discount` : 'Membership Discount',
        discountSource: 'Membership',
        percent: discounts.membershipPercent,
        applied: false,
        exclusionReason: 'Student bundles do not stack with membership discounts',
      })
    }
    if (discounts.membershipBundlePercent && discounts.membershipBundlePercent > 0) {
      sources.push({
        name: discounts.membershipPlanName ? `${discounts.membershipPlanName} Bundle Discount` : 'Membership Bundle Discount',
        discountSource: 'Membership',
        percent: discounts.membershipBundlePercent,
        applied: false,
        exclusionReason: 'Student bundles do not stack with membership discounts',
      })
    }
    if (discounts.durationPercent && discounts.durationPercent > 0) {
      sources.push({
        name: 'Duration Discount',
        discountSource: 'Manual',
        percent: discounts.durationPercent,
        applied: false,
        exclusionReason: 'Student bundles do not stack with duration discounts',
      })
    }
    if (discounts.promoCode) {
      sources.push({
        name: `Promo (${discounts.promoCode.code})`,
        percent: discounts.promoCode.discountPercent,
        applied: false,
        exclusionReason: 'Student bundles do not stack with promotional codes',
      })
    }
    // Women DoP and manual discounts cannot stack with exclusive student bundle rates
    if (discounts.womenDopEligible) {
      sources.push({
        name: 'Women DoP / Director Initiative',
        discountSource: 'Women-DoP 5%',
        percent: WOMEN_DOP_DISCOUNT_PERCENT,
        applied: false,
        exclusionReason: 'Student bundles do not stack with Women DoP discount',
      })
    }
    if (discounts.manualDiscountPercent && discounts.manualDiscountPercent > 0) {
      sources.push({
        name: `Manual (${discounts.manualDiscountReason || 'Manual discount'})`,
        discountSource: 'Manual',
        percent: discounts.manualDiscountPercent,
        applied: false,
        exclusionReason: 'Student bundles do not stack with manual discounts',
      })
    }
    if (discounts.isStaffClient) {
      const staffPct = discounts.staffDiscountPercent ?? 20
      sources.push({
        name: `Staff Discount (${staffPct}%)`,
        discountSource: 'Staff',
        percent: staffPct,
        applied: false,
        exclusionReason: 'Student bundles do not stack with staff discounts',
      })
    }
  } else {
    // Normal discount stacking
    if (discounts.isStaffClient) {
      const staffPct = discounts.staffDiscountPercent ?? 20
      if (discounts.staffDiscountRemoved) {
        sources.push({
          name: `Staff Discount (${staffPct}%)`,
          discountSource: 'Staff',
          percent: staffPct,
          applied: false,
          exclusionReason: 'Staff discount removed',
        })
      } else {
        sources.push({
          name: `Staff Discount (${staffPct}%)`,
          discountSource: 'Staff',
          percent: staffPct,
          applied: true,
        })
      }
    }
    // Normal discount stacking: member individual % on items, bundle % on bundles (21 Jul lock)
    //
    // Bug-review #6 — T8-05 (docs/plans/T8_MEMBERSHIP_CREW.md): the member's
    // percentages apply to the GEAR only, never to crew, transport or services.
    // The pipeline works in percents of the gross subtotal, so each membership
    // source is carried as the percent OF GROSS that yields exactly
    // "item % × items + bundle % × bundles" (2 dp: booking_discounts.percent is
    // numeric(5,2) and the stored rows must add up to the quoted figure).
    //
    // That percent is exact only for today's lines, so each source also carries
    // the plan's own item % / bundle % (memberItemPercent / memberBundlePercent).
    // create_booking stores them (0316) and the server recomputes the member
    // share from the booking's CURRENT gear lines whenever the Draft invoice's
    // lines change, so adding crew or transport later does not grow it.
    const hasSubtotals =
      discounts.equipmentSubtotalPaisa !== undefined || discounts.bundleSubtotalPaisa !== undefined
    const eqSub = discounts.equipmentSubtotalPaisa ?? 0
    const bdSub = discounts.bundleSubtotalPaisa ?? 0
    const ofGross = (amountPaisa: number): number =>
      grossSubtotalPaisa > 0 ? Number(((amountPaisa / grossSubtotalPaisa) * 100).toFixed(2)) : 0

    if (hasSubtotals) {
      if (
        discounts.membershipPercent &&
        discounts.membershipPercent > 0 &&
        discounts.membershipBundlePercent &&
        discounts.membershipBundlePercent > 0 &&
        eqSub > 0 &&
        bdSub > 0
      ) {
        const eqDisc = eqSub * (discounts.membershipPercent / 100)
        const bdDisc = bdSub * (discounts.membershipBundlePercent / 100)
        sources.push({
          name: discounts.membershipPlanName
            ? `${discounts.membershipPlanName} Membership (${discounts.membershipPercent}% items, ${discounts.membershipBundlePercent}% bundles)`
            : `Membership Discount (${discounts.membershipPercent}% items, ${discounts.membershipBundlePercent}% bundles)`,
          discountSource: 'Membership',
          percent: ofGross(eqDisc + bdDisc),
          applied: true,
          memberItemPercent: discounts.membershipPercent,
          memberBundlePercent: discounts.membershipBundlePercent,
        })
      } else {
        if (eqSub > 0 && discounts.membershipPercent && discounts.membershipPercent > 0) {
          sources.push({
            name: discounts.membershipPlanName ? `${discounts.membershipPlanName} Membership Discount` : 'Membership Discount',
            discountSource: 'Membership',
            percent: ofGross(eqSub * (discounts.membershipPercent / 100)),
            applied: true,
            memberItemPercent: discounts.membershipPercent,
          })
        }
        if (bdSub > 0 && discounts.membershipBundlePercent && discounts.membershipBundlePercent > 0) {
          sources.push({
            name: discounts.membershipPlanName ? `${discounts.membershipPlanName} Bundle Discount` : 'Membership Bundle Discount',
            discountSource: 'Membership',
            percent: ofGross(bdSub * (discounts.membershipBundlePercent / 100)),
            applied: true,
            memberBundlePercent: discounts.membershipBundlePercent,
          })
        }
      }
    } else {
      if (discounts.membershipPercent && discounts.membershipPercent > 0) {
        sources.push({
          name: discounts.membershipPlanName ? `${discounts.membershipPlanName} Membership Discount` : 'Membership Discount',
          discountSource: 'Membership',
          percent: discounts.membershipPercent,
          applied: true,
        })
      }
      if (discounts.membershipBundlePercent && discounts.membershipBundlePercent > 0) {
        sources.push({
          name: discounts.membershipPlanName ? `${discounts.membershipPlanName} Bundle Discount` : 'Membership Bundle Discount',
          discountSource: 'Membership',
          percent: discounts.membershipBundlePercent,
          applied: true,
        })
      }
    }
    if (discounts.durationPercent && discounts.durationPercent > 0) {
      sources.push({
        name: 'Duration Discount',
        discountSource: 'Manual',
        percent: discounts.durationPercent,
        applied: true,
      })
    }
    if (discounts.bundleSavingPercent && discounts.bundleSavingPercent > 0) {
      sources.push({
        name: 'Bundle Benefit',
        discountSource: 'Manual',
        percent: discounts.bundleSavingPercent,
        applied: true,
      })
    }
    if (discounts.womenDopEligible) {
      sources.push({
        name: 'Women DoP / Director Initiative',
        discountSource: 'Women-DoP 5%',
        percent: WOMEN_DOP_DISCOUNT_PERCENT,
        applied: true,
      })
    }

    // Promo code validation
    if (discounts.promoCode) {
      const p = discounts.promoCode
      const today = normalizePromotionDate(bookingDateAd)
      let valid = p.active
      let failReason: string | undefined

      if (!valid) {
        failReason = 'Promo code is inactive'
      } else if (p.validFrom && today < p.validFrom) {
        valid = false
        failReason = `Promo code not valid until ${p.validFrom}`
      } else if (p.validTo && today > p.validTo) {
        valid = false
        failReason = `Promo code expired on ${p.validTo}`
      } else if (p.minSpendPaisa && grossSubtotalPaisa < p.minSpendPaisa) {
        valid = false
        failReason = `Minimum spend of ${formatMoney(p.minSpendPaisa)} not met`
      }

      sources.push({
        name: `Promo (${p.code})`,
        discountSource: 'Coupon',
        ...(p.couponId ? { couponId: p.couponId } : {}),
        percent: p.discountPercent,
        applied: valid,
        ...(failReason ? { exclusionReason: failReason } : {}),
      })
    }

    // Manual discount
    if (discounts.manualDiscountPercent && discounts.manualDiscountPercent > 0) {
      sources.push({
        name: `Manual (${discounts.manualDiscountReason || 'Manual discount'})`,
        discountSource: 'Manual',
        percent: discounts.manualDiscountPercent,
        applied: true,
      })
    }
  }

  // Sum applied percentage
  const rawTotalPercent = sources
    .filter((s) => s.applied)
    .reduce((sum, s) => sum + s.percent, 0)

  // Standalone discounts are not stacks. The 25% cap applies when combining
  // multiple benefits; a standalone manual adjustment may be up to 100%.
  const stacking = sources.filter((source) => source.applied && source.percent > 0).length > 1
  const limit = stacking ? DISCOUNT_STACKING_CAP_PERCENT : 100
  const capped = rawTotalPercent > limit
  const appliedPercent = Math.min(limit, Math.max(0, rawTotalPercent))
  let remaining = appliedPercent
  const allocatedSources = sources.map((source) => {
    const effectivePercent = source.applied ? Math.min(Math.max(0, source.percent), remaining) : 0
    remaining = Math.max(0, remaining - effectivePercent)
    return { ...source, effectivePercent }
  })

  const discountPaisa = toWholeRupeePaisa(grossSubtotalPaisa * (appliedPercent / 100))

  return {
    rawTotalPercent,
    appliedPercent,
    capped,
    discountPaisa,
    sources: allocatedSources,
    validationErrors,
  }
}

/**
 * Calculates recommended security deposit:
 * Standard recommendation: 25% of equipment subtotal, or baseline NPR 10,000 (1,000,000 paisa)
 * minimum when equipment is booked, floored at 0.
 */
export function calculateRecommendedDeposit(equipmentSubtotalPaisa: Paisa, bundleSubtotalPaisa: Paisa): Paisa {
  const gearPaisa = equipmentSubtotalPaisa + bundleSubtotalPaisa
  if (gearPaisa <= 0) return 0 as Paisa
  // Baseline 25% of equipment rental value or minimum 10,000 Rs
  const raw = Math.max(1000000, gearPaisa * 0.25)
  return toWholeRupeePaisa(raw)
}

/**
 * Main Canonical Pricing Pipeline
 */
export function calculatePricingPipeline(input: PricingPipelineInput): PricingPipelineResult {
  // 1 - 5: Subtotals
  const equipmentSubtotalPaisa = Math.max(0, input.equipmentSubtotalPaisa) as Paisa
  const bundleSubtotalPaisa = Math.max(0, input.bundleSubtotalPaisa) as Paisa
  const subRentalSubtotalPaisa = Math.max(0, input.subRentalSubtotalPaisa ?? 0) as Paisa
  const consumablesSubtotalPaisa = Math.max(0, input.consumablesSubtotalPaisa ?? 0) as Paisa
  const servicesSubtotalPaisa = Math.max(0, input.servicesSubtotalPaisa) as Paisa
  const crewSubtotalPaisa = Math.max(0, input.crewSubtotalPaisa) as Paisa
  const deliverySubtotalPaisa = Math.max(0, input.deliveryChargePaisa + input.fuelChargePaisa) as Paisa

  const grossSubtotalPaisa = (
    equipmentSubtotalPaisa +
    bundleSubtotalPaisa +
    subRentalSubtotalPaisa +
    consumablesSubtotalPaisa +
    servicesSubtotalPaisa +
    crewSubtotalPaisa +
    deliverySubtotalPaisa
  ) as Paisa

  // 6 - 7: Eligible discounts and 25% cap
  const discounts = evaluateDiscounts(
    input.discounts
      ? {
          equipmentSubtotalPaisa,
          bundleSubtotalPaisa,
          ...input.discounts,
        }
      : undefined,
    grossSubtotalPaisa,
    input.bookingDateAd,
  )

  // 8: Taxable subtotal
  const taxableSubtotalPaisa = Math.max(0, grossSubtotalPaisa - discounts.discountPaisa) as Paisa

  // 9: VAT (default 13% if enabled)
  const vatRate = input.vatEnabled ? (input.vatRatePercent ?? DEFAULT_VAT_RATE_PERCENT) : 0
  const vatPaisa = toWholeRupeePaisa(taxableSubtotalPaisa * (vatRate / 100))

  // 10: Rental Total (never includes Security Deposit)
  const rentalTotalPaisa = (taxableSubtotalPaisa + vatPaisa) as Paisa

  // 11: Security Deposit (separate liability, not revenue)
  const recommendedDeposit = input.recommendedDepositPaisa !== undefined
    ? input.recommendedDepositPaisa
    : calculateRecommendedDeposit(equipmentSubtotalPaisa, bundleSubtotalPaisa)

  const overridden = input.manualDepositOverridePaisa !== undefined && input.manualDepositOverridePaisa !== null
  const requiredDepositPaisa = overridden
    ? (Math.max(0, input.manualDepositOverridePaisa!) as Paisa)
    : recommendedDeposit

  const depositValidationErrors: string[] = []
  if (overridden) {
    if (!input.depositOverrideReason || input.depositOverrideReason.trim().length === 0) {
      depositValidationErrors.push('Manual security deposit override requires an explanatory reason.')
    }
    if (!input.depositAuthorizedBy || input.depositAuthorizedBy.trim().length === 0) {
      depositValidationErrors.push('Manual security deposit override requires an authorizing manager.')
    }
  }

  const securityDeposit: SecurityDepositDetails = {
    recommendedPaisa: recommendedDeposit,
    overridden,
    requiredPaisa: requiredDepositPaisa,
    overrideReason: overridden ? input.depositOverrideReason ?? null : null,
    authorizedBy: overridden ? input.depositAuthorizedBy ?? null : null,
    validationErrors: depositValidationErrors,
  }

  // 12: Advance Required
  const advanceRequiredPaisa = calculateAdvanceRequired(rentalTotalPaisa)

  // 13: Grand Total Requirement = Rental Total + Required Security Deposit
  const grandTotalRequirementPaisa = (rentalTotalPaisa + requiredDepositPaisa) as Paisa

  return {
    equipmentSubtotalPaisa,
    bundleSubtotalPaisa,
    subRentalSubtotalPaisa,
    consumablesSubtotalPaisa,
    servicesSubtotalPaisa,
    crewSubtotalPaisa,
    deliverySubtotalPaisa,
    grossSubtotalPaisa,
    discounts,
    taxableSubtotalPaisa,
    vatRatePercent: vatRate,
    vatPaisa,
    rentalTotalPaisa,
    securityDeposit,
    advanceRequiredPaisa,
    grandTotalRequirementPaisa,
  }
}
