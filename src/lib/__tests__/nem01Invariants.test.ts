import { describe, expect, it, vi } from 'vitest'
import {
  RENTAL_WINDOW_BOUNDS,
  selectUnitsForLine,
  explainShortfall,
  type RentalWindow,
  type UnitCandidate,
} from '../availability'
import { operationalDayBounds, operationalDayOf } from '../operationalDay'
import { paymentsInPeriod } from '../queries/finance'

/*
 * `queries/finance.ts` imports the live client at module scope, which throws
 * without env — the same reason `queries/__tests__/finance.test.ts` replaces it
 * wholesale. Only the pure `ListFilters` builders are exercised here, so the
 * stub is never called; it exists so the module can be imported at all.
 */
vi.mock('../supabase', () => ({
  supabase: {},
  newClientUuid: () => '00000000-0000-4000-8000-000000000000',
}))

/**
 * NEM-01 — additive coverage for invariants the existing suites leave between
 * them.
 *
 * Every test here names the gap it closes and the fact it pins. Nothing in this
 * file asserts business logic that lives nowhere in `src/`; each expectation is
 * read off the module it imports, so a genuine behaviour change fails here for
 * the right reason rather than for a copied literal.
 *
 * Two gaps, both found by reading the suites rather than the code:
 *
 *  1. **`safetyHold` never reaches assignment in any test.** `availability.
 *     test.ts` refuses a unit on `condition: 'Damaged' | 'Lost'`, and
 *     `queries/__tests__/availabilityCompleteness.test.ts` proves the query
 *     layer *populates* `safetyHold` from damage findings and QC failures. No
 *     test asserts the middle link: that a populated `safetyHold` — with an
 *     otherwise immaculate unit — actually refuses the unit. That chain is what
 *     makes 0177/0184's reservation gates and the picker agree.
 *
 *  2. **The finance day and the floor day are asserted separately, never
 *     against each other.** `operationalDay.test.ts` pins 05:30 → yesterday,
 *     `finance.test.ts` pins Kathmandu-midnight bounds, and `operationalDay.ts`'s
 *     header states the split in prose. Nothing fails if someone "unifies" the
 *     two, which is the single change that would move VAT-period boundaries with
 *     a floor setting. The pairing below is the regression guard for that
 *     sentence.
 */

/* ── QA-05 · a real safety hold refuses a unit; a pending task does not ───── */

const WINDOW: RentalWindow = { fromAd: '2026-08-16T09:00:00+05:45', toAd: '2026-08-18T18:00:00+05:45' }

/** An intentionally pristine unit: the hold must be the only reason it fails. */
const unit = (over: Partial<UnitCandidate> & { unitId: string }): UnitCandidate => ({
  assetTag: `TAG-${over.unitId}`,
  serialNo: `SN-${over.unitId}`,
  productId: 'p-camera',
  state: 'In Stock',
  condition: 'Good',
  safetyHold: null,
  retiredAt: null,
  openCleaning: null,
  ...over,
})

const NO_STATES: ReadonlySet<string> = new Set<string>()

/** Exactly the string `queries/availability.ts` writes for a live damage finding. */
const DAMAGE_HOLD = 'Damage finding requires physical clearance'

const assign = (candidates: readonly UnitCandidate[], needed: number) =>
  selectUnitsForLine({
    needed,
    window: WINDOW,
    candidates,
    holds: [],
    disqualifyingStates: NO_STATES,
    bounds: RENTAL_WINDOW_BOUNDS,
  })

describe('QA-05 safetyHold refuses a unit that is otherwise assignable', () => {
  it('refuses on the hold alone — state In Stock, condition Good, no reservation, not retired', () => {
    const clean = unit({ unitId: 'u-clean' })
    const held = unit({ unitId: 'u-held', safetyHold: DAMAGE_HOLD })

    const out = assign([held, clean], 2)

    /* The clean unit proves the outcome is not "nothing was assignable" for
       some unrelated reason: the same call succeeds for its neighbour. */
    expect(out.assigned.map((u) => u.unitId)).toEqual(['u-clean'])
    expect(out.shortfall).toBe(1)
    expect(out.rejected).toEqual([{ unitId: 'u-held', assetTag: 'TAG-u-held', reason: { kind: 'condition', condition: DAMAGE_HOLD } }])
  })

  it('reports the hold text, not the untroubled condition, so the floor sees the real reason', () => {
    const out = assign([unit({ unitId: 'u-held', safetyHold: 'QC failed' })], 1)
    expect(out.rejected[0]?.reason).toEqual({ kind: 'condition', condition: 'QC failed' })
    expect(explainShortfall(out, 'Sony FX9')).toContain('QC failed')
  })

  it('a safety hold outranks an overlapping reservation, and is reported as the condition', () => {
    /* `selectUnitsForLine` checks condition before holds (availability.ts:487
       vs :492). A unit that is BOTH damaged and double-booked must name the
       physical defect — "held by B-901" would send the coordinator to the wrong
       problem. Deliberate ordering, previously unpinned. */
    const out = selectUnitsForLine({
      needed: 1,
      window: WINDOW,
      candidates: [unit({ unitId: 'u-1', safetyHold: DAMAGE_HOLD })],
      holds: [{ unitId: 'u-1', bookingId: 'id-B-901', bookingNo: 'B-901', window: WINDOW }],
      disqualifyingStates: NO_STATES,
      bounds: RENTAL_WINDOW_BOUNDS,
    })

    expect(out.rejected[0]?.reason).toMatchObject({ kind: 'condition' })
    expect(out.rejected[0]?.reason).not.toMatchObject({ kind: 'held' })
  })

  it('an EMPTY safetyHold string is no hold — only a recorded fact refuses a unit', () => {
    /* The query layer writes `null` when there is nothing recorded, so `''`
       never occurs in practice; pinning it keeps the guard from being
       "hardened" into `!== undefined`, which would refuse every unit the
       moment a caller passes a defaulted field. */
    const out = assign([unit({ unitId: 'u-1', safetyHold: '' })], 1)
    expect(out.assigned.map((u) => u.unitId)).toEqual(['u-1'])
  })
})

/* ── QA-06 · the floor day and the finance day answer differently ─────────── */

/**
 * 05:30 NPT on 13 Aug 2026 — 45 minutes before the ruled 06:00 floor day opens.
 * This is the only band where the two definitions can disagree: 00:00–05:59:59.999.
 */
const BEFORE_THE_FLOOR_OPENS = '2026-08-13T05:30:00+05:45'

/** The first instant of the same day under either definition — 06:00 NPT. */
const WHEN_BOTH_AGREE = '2026-08-13T06:00:00+05:45'

const contains = (fromAd: string, toAd: string, instantAd: string): boolean => {
  const at = Date.parse(instantAd)
  return at >= Date.parse(fromAd) && at <= Date.parse(toAd)
}

const financeDayContaining = (dayAd: string) => {
  const range = paymentsInPeriod(dayAd, dayAd).dateRange
  if (!range) throw new Error('paymentsInPeriod is expected to bound payment_date; it returned no dateRange')
  return range
}

describe('QA-06 a 05:30 payment stays on its calendar day while the floor files it yesterday', () => {
  it('the floor puts 05:30 on the PREVIOUS operational day at the ruled 06:00 start', () => {
    expect(operationalDayOf(BEFORE_THE_FLOOR_OPENS, 360)).toBe('2026-08-12')
  })

  it('finance keeps that same instant on 13 Aug, and excludes it from 12 Aug', () => {
    const thirteenth = financeDayContaining('2026-08-13')
    const twelfth = financeDayContaining('2026-08-12')

    expect(contains(thirteenth.fromAd, thirteenth.toAd, BEFORE_THE_FLOOR_OPENS)).toBe(true)
    expect(contains(twelfth.fromAd, twelfth.toAd, BEFORE_THE_FLOOR_OPENS)).toBe(false)
  })

  it('the two definitions genuinely disagree — this is the regression, not a rounding difference', () => {
    const floorDay = operationalDayOf(BEFORE_THE_FLOOR_OPENS, 360)
    const financeDay = '2026-08-13'

    /* The floor's own window for the day it filed the instant under DOES contain
       it (06:00 12 Aug → 05:59:59.999 13 Aug), so both answers are internally
       consistent and still name different days. */
    const floor = operationalDayBounds(floorDay, 360)
    expect(contains(floor.fromAd, floor.toAd, BEFORE_THE_FLOOR_OPENS)).toBe(true)
    expect(floorDay).not.toBe(financeDay)
  })

  it('from 06:00 onward the two agree, so the split is confined to the overnight band', () => {
    expect(operationalDayOf(WHEN_BOTH_AGREE, 360)).toBe('2026-08-13')
    const thirteenth = financeDayContaining('2026-08-13')
    expect(contains(thirteenth.fromAd, thirteenth.toAd, WHEN_BOTH_AGREE)).toBe(true)
  })

  it('a midnight-start business collapses the two back together', () => {
    /* D4 is a SETTING. At 00:00 the floor day degrades to the pre-D4 calendar
       pair, so the divergence above is a consequence of the configured start
       rather than of the two modules disagreeing on arithmetic. */
    expect(operationalDayOf(BEFORE_THE_FLOOR_OPENS, 0)).toBe('2026-08-13')
    const finance = financeDayContaining('2026-08-13')
    const floor = operationalDayBounds('2026-08-13', 0)
    expect(floor.fromAd).toBe(finance.fromAd)
  })
})
