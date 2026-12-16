import type { RentalDraftData } from '../actions/rentals/saveDraft'
import { roundHalfUp, type Paisa } from './money'
import { calculatePricingPipeline } from './pricingPipeline'
import { rentalDaysBetween } from './rentalDays'
import { dayStartMinutesFrom } from './operationalDay'
import { getSetting } from './settingsStore'

export function draftInstant(day: string, time: string): string | null {
  if (!day || !time) return null
  const value = new Date(`${day}T${time}:00+05:45`)
  return Number.isFinite(value.getTime()) ? value.toISOString() : null
}

/** Price only persisted draft terms, through the New Rental financial engine. */
export function calculateDraftTotal(data: RentalDraftData): Paisa {
  const pickup = draftInstant(data.pickup, data.pickupTime)
  // A draft has no stored rental-day start yet; it is priced as New Rental prices it, with the configured one (bug-review #23).
  const days = rentalDaysBetween(pickup, draftInstant(data.returnDate, data.returnTime), dayStartMinutesFrom(getSetting('operationalDayStart'))) ?? 1
  const sum = (types: readonly string[], excludeIncluded = false) => data.lines.reduce((total, line) => {
    const isConsumable = (line as { trackingMode?: string }).trackingMode === 'Consumable' || (line as { isConsumable?: boolean }).isConsumable
    const isFlat = (line as { serviceBasis?: string }).serviceBasis === 'Flat'
    const effectiveDays = isConsumable || isFlat ? 1 : line.days
    return total + (types.includes(line.lineType ?? 'Equipment') && (!excludeIncluded || !line.isIncluded)
      ? roundHalfUp(line.qty * effectiveDays * line.ratePaisa * (1 - line.discountPct / 100)) : 0)
  }, 0) as Paisa
  return calculatePricingPipeline({
    equipmentSubtotalPaisa: sum(['Equipment', 'Accessory'], true),
    bundleSubtotalPaisa: sum(['Bundle']),
    subRentalSubtotalPaisa: sum(['Sub-rental']),
    servicesSubtotalPaisa: sum(['Service', 'Manual item']),
    crewSubtotalPaisa: data.crew.reduce((total, crew) => total + crew.dayRatePaisa * ((crew.days ?? days) + (crew.overtimeDays ?? 0)) + crew.accommodationPaisa + crew.mealsPaisa, 0) as Paisa,
    deliveryChargePaisa: ((data.deliveryType === 'Babin Delivery' ? data.deliveryChargePaisa : 0) + (data.returnPickupChargePaisa ?? 0)) as Paisa,
    fuelChargePaisa: data.fuelChargePaisa as Paisa,
    discounts: { manualDiscountPercent: data.discountPct, isStudentBundle: data.lines.some(line => /student|college/i.test(`${line.bundleName ?? ''} ${line.category}`)) },
    vatEnabled: data.vatOn,
    vatRatePercent: data.vatRatePercent,
    ...(pickup ? { bookingDateAd: pickup } : {}),
  }).rentalTotalPaisa
}
