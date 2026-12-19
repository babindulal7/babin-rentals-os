import { useMemo } from 'react'
import {
  calculatePricingPipeline,
  type PricingPipelineResult,
  type PromoCodeDefinition,
} from '../../../lib/pricingPipeline'
import { parseMoney, rupees, type Paisa } from '../../../lib/money'
import { rentalDaysBetween } from '../../../lib/rentalDays'
import { dayStartMinutesFrom } from '../../../lib/operationalDay'
import { getSetting } from '../../../lib/settingsStore'
import {
  productDepositPaisa,
  recommendedDepositWithProducts,
  type ProductDepositTerms,
} from '../../../lib/productDeposit'
import { lineAmountPaisa, type Line } from './RentalLineItemsTree'
import { lineQuoteContext, quotedLineAmountPaisa } from '../../../lib/bookingLineQuote'
import type { ProductPricingTerms } from '../../../lib/queries/productPricingTerms'
import type { CrewLine } from './CrewSection'
import type { ClientActiveMembership } from '../../../lib/queries/membership'

export interface UseNewRentalPricingOptions {
  lines: Line[]
  crew: CrewLine[]
  days: number
  pickup: string
  ret: string
  pickupAt: Date | null
  clientPickup: boolean
  deliveryChargePaisa: Paisa
  quoteFuelPaisa: Paisa
  returnTransportPaisa: number
  discountPct: number
  manualDiscountReason: string
  manualDiscountAuthorizedBy: string
  womenDopEligible: boolean
  promoCodeApplied: PromoCodeDefinition | null
  vatOn: boolean
  vatRatePercent: number
  savedDepositPaisa: Paisa | null
  /** C6 — deposit terms of the products on the booking; empty/omitted leaves the flat rule alone. */
  productDepositTerms?: ReadonlyMap<string, ProductDepositTerms> | undefined
  manualDepositOverride: boolean
  manualDepositAmount: string
  depositOverrideReason: string
  depositAuthorizedBy: string
  isStaffClient?: boolean | undefined
  staffDiscountPercent?: number | undefined
  staffDiscountRemoved?: boolean | undefined
  clientMembership?: ClientActiveMembership | null | undefined
  memberDiscountRemoved?: boolean | undefined
  /**
   * Bug-review #5 — the products' pricing structures and rulesets, and the
   * return instant, so each line is priced by the same quote engine the submit
   * runs (`lib/bookingLineQuote.ts`). Omitted: every line takes the flat rate.
   */
  pricingTerms?: ReadonlyMap<string, ProductPricingTerms> | undefined
  returnAt?: Date | null | undefined
}

export interface PricingBreakdown {
  equipment: Paisa
  crew: Paisa
  transport: Paisa
  subtotal: Paisa
  discount: Paisa
  taxable: Paisa
  vat: Paisa
  rentalTotal: Paisa
  outstanding: Paisa
}

export interface UseNewRentalPricingResult {
  standaloneEquipmentLines: Line[]
  equipmentLines: Line[]
  bundleLines: Line[]
  subRentalLines: Line[]
  equipmentPaisa: Paisa
  bundlePaisa: Paisa
  subRentalPaisa: Paisa
  servicePaisa: Paisa
  crewChargesPaisa: Paisa
  isStudentBundle: boolean
  recommendedDepositPaisa: Paisa
  manualDepositPaisa: Paisa | null
  pricing: PricingPipelineResult
  breakdown: PricingBreakdown
  depositRequiredPaisa: Paisa
  depositReceivedPaisa: Paisa
  depositPendingPaisa: Paisa
  pricingHints: Record<number, Paisa>
}

/**
 * Pure calculation hook for the New Rental pricing pipeline (Law 1 engine authority).
 * Encapsulates equipment line grouping, gear totals, crew charges, transport additions,
 * deposit liability calculation (Law 5), promo/discounts, and duration pricing hints.
 */
export function useNewRentalPricing({
  lines,
  crew,
  days,
  pickup,
  ret,
  pickupAt,
  clientPickup,
  deliveryChargePaisa,
  quoteFuelPaisa,
  returnTransportPaisa,
  discountPct,
  manualDiscountReason,
  manualDiscountAuthorizedBy,
  womenDopEligible,
  promoCodeApplied,
  vatOn,
  vatRatePercent,
  savedDepositPaisa,
  productDepositTerms,
  manualDepositOverride,
  manualDepositAmount,
  depositOverrideReason,
  depositAuthorizedBy,
  isStaffClient,
  staffDiscountPercent,
  staffDiscountRemoved,
  clientMembership,
  memberDiscountRemoved,
  pricingTerms,
  returnAt,
}: UseNewRentalPricingOptions): UseNewRentalPricingResult {
  /* FREEBUFF 2026-12-13: `'Accessory'` was missing here. `itemCatalogue.ts`
     stamps a standalone accessory row with `lineType: 'Accessory'`, and it was
     then filtered out of every bucket below — so a priced accessory (a case, a
     battery, a cable) added Rs 0 to the total while `create_booking` still
     billed the line. Draft totals (`lib/rentalDraftPricing.ts`) already counted
     it, so the two screens disagreed as well. Accessories are physical gear for
     stock and conflicts; `isIncluded` is the only free-line marker. */
  /* Bug-review #5 — the submit's quote engine, run here too, so a
     structure-priced line is shown at the price it is stored at. */
  const quoteCtx = useMemo(
    () =>
      pricingTerms && pricingTerms.size > 0 && pickupAt && returnAt
        ? lineQuoteContext(pricingTerms, pickupAt, returnAt)
        : null,
    [pricingTerms, pickupAt, returnAt],
  )
  const amountOf = useMemo(
    () => (l: Line): Paisa => quotedLineAmountPaisa(l, quoteCtx) ?? lineAmountPaisa(l),
    [quoteCtx],
  )
  const standaloneEquipmentLines = useMemo(
    () => lines.filter((l) => (l.lineType === undefined || l.lineType === 'Equipment' || l.lineType === 'Accessory') && !l.isIncluded),
    [lines],
  )
  const equipmentLines = standaloneEquipmentLines

  const bundleLines = useMemo(
    () => lines.filter((l) => l.lineType === 'Bundle'),
    [lines],
  )

  /* bug-review #3 (fixed on main as FREEBUFF 2026-12-13 above): accessories
     are in `standaloneEquipmentLines`, so they count in the equipment bucket. */
  const equipmentPaisa = useMemo(
    () => standaloneEquipmentLines.reduce((s, l) => s + amountOf(l), 0) as Paisa,
    [standaloneEquipmentLines, amountOf],
  )
  const bundlePaisa = useMemo(
    () => bundleLines.reduce((s, l) => s + amountOf(l), 0) as Paisa,
    [bundleLines, amountOf],
  )
  const subRentalLines = useMemo(
    () => lines.filter((l) => l.lineType === 'Sub-rental'),
    [lines],
  )
  const subRentalPaisa = useMemo(
    () => subRentalLines.reduce((s, l) => s + amountOf(l), 0) as Paisa,
    [subRentalLines, amountOf],
  )
  const servicePaisa = useMemo(
    () =>
      lines
        .filter((l) => l.lineType === 'Service' || l.lineType === 'Manual item')
        .reduce((s, l) => s + amountOf(l), 0) as Paisa,
    [lines, amountOf],
  )
  const crewChargesPaisa = useMemo(
    () =>
      crew.reduce(
        (s, c) =>
          s +
          c.dayRatePaisa * ((c.days ?? days) + (c.overtimeDays ?? 0)) +
          c.accommodationPaisa +
          c.mealsPaisa,
        0,
      ) as Paisa,
    [crew, days],
  )

  const isStudentBundle = useMemo(
    () =>
      lines.some(
        (l) =>
          l.bundleName?.toLowerCase().includes('student') ||
          l.category?.toLowerCase().includes('student') ||
          l.category?.toLowerCase().includes('college'),
      ),
    [lines],
  )

  const recommendedDepositPaisa = useMemo<Paisa>(() => {
    const totalGear = equipmentPaisa + bundlePaisa + subRentalPaisa
    if (totalGear <= 0) return 0 as Paisa
    const flatRule = Math.max(500000, Math.round(totalGear)) as Paisa
    /* C6 — raised, never lowered, by what the products themselves ask. */
    const fromProducts = productDepositTerms ? productDepositPaisa(lines, productDepositTerms) : (0 as Paisa)
    return recommendedDepositWithProducts(flatRule, fromProducts)
  }, [equipmentPaisa, bundlePaisa, subRentalPaisa, lines, productDepositTerms])

  const manualDepositPaisa = useMemo<Paisa | null>(() => {
    if (!manualDepositOverride) return null
    const parsed = parseMoney(manualDepositAmount)
    if (parsed !== null && parsed >= 0) return parsed
    const num = Number(manualDepositAmount)
    return Number.isFinite(num) && num >= 0 ? (rupees(num) as Paisa) : null
  }, [manualDepositOverride, manualDepositAmount])

  const pricing = useMemo<PricingPipelineResult>(() => {
    const promo = promoCodeApplied
    const memberBenefitActive =
      clientMembership && clientMembership.benefitsActive !== false && !memberDiscountRemoved
    return calculatePricingPipeline({
      equipmentSubtotalPaisa: equipmentPaisa,
      bundleSubtotalPaisa: bundlePaisa,
      subRentalSubtotalPaisa: subRentalPaisa,
      servicesSubtotalPaisa: servicePaisa,
      crewSubtotalPaisa: crewChargesPaisa,
      deliveryChargePaisa: ((clientPickup ? 0 : deliveryChargePaisa) + returnTransportPaisa) as Paisa,
      fuelChargePaisa: quoteFuelPaisa,
      discounts: {
        manualDiscountPercent: discountPct,
        manualDiscountReason: manualDiscountReason.trim() || null,
        manualDiscountAuthorizedBy: manualDiscountAuthorizedBy.trim() || null,
        womenDopEligible,
        promoCode: promo,
        isStudentBundle,
        isStaffClient: Boolean(isStaffClient),
        staffDiscountPercent: staffDiscountPercent ?? 20,
        staffDiscountRemoved: Boolean(staffDiscountRemoved),
        ...(memberBenefitActive
          ? {
              membershipPercent: clientMembership.individualDiscountPct ?? undefined,
              membershipBundlePercent: clientMembership.bundleDiscountPct ?? undefined,
              membershipPlanName: clientMembership.level,
            }
          : {}),
      },
      vatEnabled: vatOn,
      vatRatePercent,
      recommendedDepositPaisa: savedDepositPaisa ?? recommendedDepositPaisa,
      manualDepositOverridePaisa: manualDepositPaisa,
      depositOverrideReason: manualDepositOverride ? depositOverrideReason.trim() || null : null,
      depositAuthorizedBy: manualDepositOverride ? depositAuthorizedBy.trim() || null : null,
      bookingDateAd: pickupAt?.toISOString(),
    })
  }, [
    equipmentPaisa,
    bundlePaisa,
    subRentalPaisa,
    servicePaisa,
    crewChargesPaisa,
    clientPickup,
    deliveryChargePaisa,
    quoteFuelPaisa,
    returnTransportPaisa,
    discountPct,
    manualDiscountReason,
    manualDiscountAuthorizedBy,
    womenDopEligible,
    promoCodeApplied,
    isStudentBundle,
    isStaffClient,
    staffDiscountPercent,
    staffDiscountRemoved,
    clientMembership,
    memberDiscountRemoved,
    vatOn,
    vatRatePercent,
    recommendedDepositPaisa,
    savedDepositPaisa,
    manualDepositOverride,
    manualDepositPaisa,
    depositOverrideReason,
    depositAuthorizedBy,
    pickupAt,
  ])

  const breakdown = useMemo<PricingBreakdown>(
    () => ({
      equipment: pricing.equipmentSubtotalPaisa,
      crew: pricing.crewSubtotalPaisa,
      transport: pricing.deliverySubtotalPaisa,
      subtotal: pricing.grossSubtotalPaisa,
      discount: pricing.discounts.discountPaisa,
      taxable: pricing.taxableSubtotalPaisa,
      vat: pricing.vatPaisa,
      rentalTotal: pricing.rentalTotalPaisa,
      outstanding: pricing.rentalTotalPaisa,
    }),
    [pricing],
  )

  const depositRequiredPaisa = pricing.securityDeposit.requiredPaisa
  const depositReceivedPaisa = rupees(0) as Paisa
  const depositPendingPaisa = depositRequiredPaisa

  const pricingHints = useMemo(() => {
    const hints: Record<number, Paisa> = {}
    const startMin = dayStartMinutesFrom(getSetting('operationalDayStart'))
    const rentalDays = rentalDaysBetween(pickup, ret, startMin) ?? 1
    if (rentalDays > 0 && pricing.rentalTotalPaisa > 0) {
      const dailyRate = Math.round(pricing.rentalTotalPaisa / rentalDays)
      for (const d of [1, 3, 7]) {
        hints[d] = (dailyRate * d) as Paisa
      }
    }
    return hints
  }, [pricing.rentalTotalPaisa, pickup, ret])

  return {
    standaloneEquipmentLines,
    equipmentLines,
    bundleLines,
    subRentalLines,
    equipmentPaisa,
    bundlePaisa,
    subRentalPaisa,
    servicePaisa,
    crewChargesPaisa,
    isStudentBundle,
    recommendedDepositPaisa,
    manualDepositPaisa,
    pricing,
    breakdown,
    depositRequiredPaisa,
    depositReceivedPaisa,
    depositPendingPaisa,
    pricingHints,
  }
}
