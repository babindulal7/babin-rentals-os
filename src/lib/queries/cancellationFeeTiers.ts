import type { Paisa } from '../money'
import { supabase } from '../supabase'

/**
 * =============================================================================
 * cancellationFeeTiers.ts — T3-03: Cancellation Fee Policy (Option A)
 *
 * Implements the 2 Nov 2026 Owner-approved Option A policy:
 * - >48h: Free for all durations.
 * - 24–48h: Free for 1–2 days; 50% of equipment rental subtotal for >2 days.
 * - <=24h: 1 day charge for 1–2 days; max(1 day charge, 50% subtotal) for >2 days.
 *
 * Base: Equipment rental subtotal before VAT (Ruling O-13).
 * Advances above the cancellation fee are refunded via reversal rows (Law 4).
 * =============================================================================
 */

export interface CancellationFeeTier {
  id: string
  noticeHours: number
  feePercent: number
  retiredAt: string | null
  createdAt: string
}

export interface CancellationFeeCalculationInput {
  /** Hours remaining until scheduled rental start in Kathmandu context */
  hoursUntilStart: number
  /** Booking duration in rental days */
  rentalDays: number
  /** Equipment rental subtotal before VAT in Paisa */
  rentalSubtotalBeforeVatPaisa: Paisa
  /** Charge for one rental day in Paisa */
  oneDayChargePaisa: Paisa
  /** Paid advance in Paisa (optional) */
  paidAdvancePaisa?: Paisa | null | undefined
}

export interface CancellationFeeCalculationResult {
  tierDescription: string
  feeRateDescription: string
  suggestedFeePaisa: Paisa
  isFree: boolean
  paidAdvancePaisa: Paisa
  refundPaisa: Paisa
  remainingOwedPaisa: Paisa
  feeBaseDescription: string
}

export function calculateOptionACancellationFee(
  input: CancellationFeeCalculationInput,
): CancellationFeeCalculationResult {
  const {
    hoursUntilStart,
    rentalDays,
    rentalSubtotalBeforeVatPaisa,
    oneDayChargePaisa,
    paidAdvancePaisa = 0 as Paisa,
  } = input

  const advance = (paidAdvancePaisa ?? 0) as Paisa
  let tierDescription = ''
  let feeRateDescription = ''
  let suggestedFeePaisa = 0 as Paisa
  let isFree = false

  // Option A rules (Ruling 2026-11-02):
  if (hoursUntilStart > 48) {
    tierDescription = '>48 hours before scheduled start'
    feeRateDescription = 'Free cancellation'
    suggestedFeePaisa = 0 as Paisa
    isFree = true
  } else if (hoursUntilStart > 24) {
    // 24 to 48 hours
    if (rentalDays <= 2) {
      tierDescription = '24–48 hours before start (1–2 rental days duration)'
      feeRateDescription = 'Free cancellation'
      suggestedFeePaisa = 0 as Paisa
      isFree = true
    } else {
      tierDescription = '24–48 hours before start (>2 rental days duration)'
      feeRateDescription = '50% of equipment rental subtotal before VAT'
      suggestedFeePaisa = Math.round(rentalSubtotalBeforeVatPaisa * 0.5) as Paisa
      isFree = false
    }
  } else {
    // <= 24 hours (final 24 hours including exact 24-hour mark)
    if (rentalDays <= 2) {
      tierDescription = 'Final 24 hours before start (1–2 rental days duration)'
      feeRateDescription = 'One rental day charge'
      suggestedFeePaisa = oneDayChargePaisa
      isFree = false
    } else {
      tierDescription = 'Final 24 hours before start (>2 rental days duration)'
      feeRateDescription = 'Higher of 1 rental day charge or 50% of rental subtotal'
      const halfSubtotal = Math.round(rentalSubtotalBeforeVatPaisa * 0.5)
      suggestedFeePaisa = Math.max(oneDayChargePaisa, halfSubtotal) as Paisa
      isFree = false
    }
  }

  let refundPaisa = 0 as Paisa
  let remainingOwedPaisa = 0 as Paisa

  if (advance > 0) {
    if (advance >= suggestedFeePaisa) {
      refundPaisa = (advance - suggestedFeePaisa) as Paisa
      remainingOwedPaisa = 0 as Paisa
    } else {
      refundPaisa = 0 as Paisa
      remainingOwedPaisa = (suggestedFeePaisa - advance) as Paisa
    }
  } else {
    refundPaisa = 0 as Paisa
    remainingOwedPaisa = suggestedFeePaisa
  }

  return {
    tierDescription,
    feeRateDescription,
    suggestedFeePaisa,
    isFree,
    paidAdvancePaisa: advance,
    refundPaisa,
    remainingOwedPaisa,
    feeBaseDescription: 'Equipment rental subtotal before VAT (Ruling O-13)',
  }
}

export async function fetchCancellationFeeTiers(): Promise<CancellationFeeTier[]> {
  const { data, error } = await supabase
    .from('cancellation_fee_tiers')
    .select('id, notice_hours, fee_percent, retired_at, created_at')
    .is('retired_at', null)
    .order('notice_hours', { ascending: false })

  if (error) throw new Error(`Could not read cancellation fee tiers: ${error.message}`)

  return ((data ?? []) as unknown as Array<{
    id: string
    notice_hours: number
    fee_percent: number | string
    retired_at: string | null
    created_at: string
  }>).map((row) => ({
    id: row.id,
    noticeHours: row.notice_hours,
    feePercent: Number(row.fee_percent),
    retiredAt: row.retired_at,
    createdAt: row.created_at,
  }))
}

export async function suggestCancellationFee(
  noticeHours: number,
  tiers: CancellationFeeTier[],
): Promise<number | null> {
  if (tiers.length === 0) return null
  const sorted = [...tiers].sort((a, b) => a.noticeHours - b.noticeHours)
  let best: CancellationFeeTier | null = null
  for (const tier of sorted) {
    if (noticeHours >= tier.noticeHours) {
      if (!best || tier.noticeHours > best.noticeHours) {
        best = tier
      }
    }
  }
  return best ? best.feePercent : null
}

/**
 * Percent that applies for a given notice, from the Settings bands (R-9.6, O-31).
 *
 * Answered by Babin 18 Nov 2026: the fee rises as notice shrinks. A band with
 * `noticeHours` = N applies when the cancellation comes with less than N hours
 * before start. Of the bands that apply, the tightest (smallest N) wins, so the
 * highest percentage applies. The rental-day rule is dropped.
 */
export function percentForNotice(hoursUntilStart: number, tiers: CancellationFeeTier[]): number | null {
  const applicable = tiers.filter((tier) => hoursUntilStart < tier.noticeHours)
  if (applicable.length === 0) return null
  const tightest = applicable.reduce((best, tier) => (tier.noticeHours < best.noticeHours ? tier : best))
  return tightest.feePercent
}

/**
 * RULING 2026-11-09 (R-9.6, owner: Babin); rule answered 18 Nov 2026 (O-31).
 *
 * No bands entered: no fee, and the whole advance is refunded. Bands entered: the
 * percentage for the notice given, applied to the rental subtotal before VAT
 * (Ruling O-13). The advance is refunded above the fee and any shortfall is owed.
 */
export function calculateSettingsCancellationFee(input: {
  tiers: CancellationFeeTier[]
  hoursUntilStart: number
  rentalSubtotalBeforeVatPaisa: Paisa
  paidAdvancePaisa?: Paisa | null | undefined
}): CancellationFeeCalculationResult {
  const advance = (input.paidAdvancePaisa ?? 0) as Paisa
  const bandsEntered = input.tiers.length > 0
  const percent = bandsEntered ? percentForNotice(input.hoursUntilStart, input.tiers) : null
  const suggested = percent === null
    ? (0 as Paisa)
    : (Math.round(input.rentalSubtotalBeforeVatPaisa * percent / 100) as Paisa)

  let tierDescription: string
  let feeRateDescription: string
  if (!bandsEntered) {
    tierDescription = 'No cancellation fee until the bands are entered in Settings (R-9.6)'
    feeRateDescription = 'No fee'
  } else if (percent === null) {
    tierDescription = 'Outside every entered band: no cancellation fee'
    feeRateDescription = 'No fee'
  } else {
    tierDescription = `Notice given falls inside an entered band (${percent}% of the rental subtotal before VAT)`
    feeRateDescription = `${percent}% of equipment rental subtotal before VAT`
  }

  const refundPaisa = (advance >= suggested ? advance - suggested : 0) as Paisa
  const remainingOwedPaisa = (advance >= suggested ? 0 : suggested - advance) as Paisa
  return {
    tierDescription,
    feeRateDescription,
    suggestedFeePaisa: suggested,
    isFree: suggested === 0,
    paidAdvancePaisa: advance,
    refundPaisa,
    remainingOwedPaisa,
    feeBaseDescription: 'Equipment rental subtotal before VAT (Ruling O-13)',
  }
}

