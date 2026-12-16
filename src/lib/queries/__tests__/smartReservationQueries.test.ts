import { beforeEach, describe, expect, it, vi } from 'vitest'
import { queryBookingAvailability } from '../smartReservationQueries'

/* bug-review #26: the Smart availability panel evaluated every booking with
   the default bounds, so "Turnaround required" never reached it. */

const db = vi.hoisted(() => ({
  tables: {} as Record<string, Array<Record<string, unknown>>>,
  turnaround: 'Same-instant handover allowed',
}))

vi.mock('../../supabase', () => ({
  supabase: { from: (table: string) => {
    const predicates: Array<(row: Record<string, unknown>) => boolean> = []
    let start = 0
    let end = Number.MAX_SAFE_INTEGER
    const compare = (key: string, value: unknown, test: (a: number, b: number) => boolean) => {
      predicates.push(row => test(Date.parse(String(row[key])), Date.parse(String(value))))
      return query
    }
    const query = {
      select: () => query,
      order: () => query,
      range: (from: number, to: number) => { start = from; end = to; return query },
      in: (key: string, values: unknown[]) => { predicates.push(row => values.includes(row[key])); return query },
      eq: (key: string, value: unknown) => { predicates.push(row => row[key] === value); return query },
      neq: (key: string, value: unknown) => { predicates.push(row => row[key] !== value); return query },
      is: (key: string, value: unknown) => { predicates.push(row => (row[key] ?? null) === value); return query },
      not: (key: string, _op: string, value: unknown) => { predicates.push(row => (row[key] ?? null) !== value); return query },
      lt: (key: string, value: unknown) => compare(key, value, (a, b) => a < b),
      lte: (key: string, value: unknown) => compare(key, value, (a, b) => a <= b),
      gt: (key: string, value: unknown) => compare(key, value, (a, b) => a > b),
      gte: (key: string, value: unknown) => compare(key, value, (a, b) => a >= b),
      maybeSingle: () => Promise.resolve({ data: (db.tables[table] ?? []).find(row => predicates.every(p => p(row))) ?? null, error: null }),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve({
        data: (db.tables[table] ?? []).filter(row => predicates.every(p => p(row))).slice(start, end + 1),
        error: null,
      }).then(resolve),
    }
    return query
  } },
}))

vi.mock('../../settingsStore', () => ({
  getSetting: (key: string) => {
    if (key === 'rentalTurnaround') return db.turnaround
    if (key === 'unitAvailabilityRule') return 'Condition only'
    if (key === 'timeBetweenRentals') return 'Account-wide'
    return undefined
  },
}))

const PICKUP = '2099-03-10T00:15:00.000Z'
const RETURN = '2099-03-12T00:15:00.000Z'

describe('queryBookingAvailability honours the turnaround setting (bug-review #26)', () => {
  beforeEach(() => {
    db.tables = {
      bookings: [
        { id: 'b-1', booking_no: 'B-1', pickup_at: PICKUP, return_at: RETURN, stage: 'Quote' },
        { id: 'b-draft', booking_no: 'B-DRAFT', pickup_at: RETURN, return_at: '2099-03-14T00:15:00.000Z', stage: 'Quote' },
      ],
      booking_lines: [
        { id: 'l-1', booking_id: 'b-1', line_type: 'Equipment', product_id: 'p-qty', bundle_id: null, parent_line_id: null, description: 'C-stand', qty: 1, voided_at: null },
      ],
      products_v: [
        { id: 'p-qty', tracking_mode: 'Quantity', total_quantity: 2, prep_time_minutes: 0, cleaning_time_minutes: 0, allow_overbooking: false },
      ],
      inventory_reservations: [{
        id: 'r-next', booking_id: 'b-next', asset_id: null, product_id: 'p-qty', qty: 2,
        period: `[${RETURN},2099-03-14T00:15:00.000Z)`, hold_state: 'confirmed', expires_at: null,
        released_at: null, bookings: { booking_no: 'B-NEXT' },
      }],
    }
  })

  it('leaves a back-to-back booking free when same-instant handover is allowed', async () => {
    db.turnaround = 'Same-instant handover allowed'
    const outcome = await queryBookingAvailability('B-1')
    expect(outcome.evaluation?.lineResults[0]?.availableQty).toBe(2)
    expect(outcome.evaluation?.overlappingDraftBookingNos).toEqual([])
  })

  it('counts the booking that starts at the return instant when turnaround is required', async () => {
    db.turnaround = 'Turnaround required'
    const outcome = await queryBookingAvailability('B-1')
    expect(outcome.evaluation?.lineResults[0]?.availableQty).toBe(0)
    expect(outcome.evaluation?.isAllAvailable).toBe(false)
    expect(outcome.evaluation?.overlappingDraftBookingNos).toEqual(['B-DRAFT'])
  })
})
