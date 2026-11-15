import { describe, it, expect, beforeEach, vi } from 'vitest'
import { checkExtensionClash } from '../extensionClash'

const db = vi.hoisted(() => {
  const state = {
    reservations: [] as Array<Record<string, unknown>>,
    bookings: [] as Array<Record<string, unknown>>,
    products: [] as Array<Record<string, unknown>>,
    failTable: null as string | null,
    failError: null as { message: string } | null,
  }

  const queryChain = (table: string) => {
    let selected = [
      ...(table === 'inventory_reservations'
        ? state.reservations
        : table === 'products'
          ? state.products
          : state.bookings),
    ]

    const chain: Record<string, unknown> = {
      select: () => chain,
      eq: (col: string, val: unknown) => {
        selected = selected.filter((r) => r[col] === val)
        return chain
      },
      neq: (col: string, val: unknown) => {
        selected = selected.filter((r) => r[col] !== val)
        return chain
      },
      is: (col: string, val: unknown) => {
        selected = selected.filter((r) => r[col] === val)
        return chain
      },
      in: (col: string, vals: unknown[]) => {
        selected = selected.filter((r) => vals.includes(r[col]))
        return chain
      },
      maybeSingle: () => {
        if (state.failTable === table) {
          return Promise.resolve({ data: null, error: state.failError ?? { message: 'Database error' } })
        }
        return Promise.resolve({ data: selected[0] ?? null, error: null })
      },
      then: (resolve: (value: { data: unknown[] | null; error: unknown }) => void) => {
        if (state.failTable === table) {
          return Promise.resolve({ data: null, error: state.failError ?? { message: 'Database error' } }).then(resolve)
        }
        return Promise.resolve({ data: selected, error: null }).then(resolve)
      },
    }
    return chain
  }

  return {
    state,
    supabase: {
      from: (table: string) => queryChain(table),
    },
  }
})

vi.mock('../../supabase', () => ({
  supabase: db.supabase,
}))

describe('checkExtensionClash', () => {
  beforeEach(() => {
    db.state.reservations = []
    db.state.bookings = []
    db.state.products = []
    db.state.failTable = null
    db.state.failError = null
  })

  it('returns VERIFIED_NO_CLASH when there are no conflicting reservations', async () => {
    db.state.reservations = [
      {
        id: 'r-1',
        asset_id: 'unit-cam-1',
        product_id: null,
        booking_id: 'b-current',
        period: '[2105-06-01 04:00:00+00,2105-06-03 04:00:00+00)',
        released_at: null,
      },
    ]

    const result = await checkExtensionClash(
      'b-current',
      '2105-06-03T04:00:00Z',
      '2105-06-05T04:00:00Z',
    )

    expect(result.hasClash).toBe(false)
    expect(result.status).toBe('VERIFIED_NO_CLASH')
    expect(result.clashes).toHaveLength(0)
  })

  it('detects a conflicting upcoming reservation on the same unit (CLASH_DETECTED)', async () => {
    db.state.reservations = [
      {
        id: 'r-1',
        asset_id: 'unit-cam-1',
        product_id: null,
        booking_id: 'b-current',
        period: '[2105-06-01 04:00:00+00,2105-06-03 04:00:00+00)',
        released_at: null,
      },
      {
        id: 'r-2',
        asset_id: 'unit-cam-1',
        product_id: null,
        booking_id: 'b-upcoming-101',
        period: '[2105-06-04 04:00:00+00,2105-06-07 04:00:00+00)',
        released_at: null,
      },
    ]

    db.state.bookings = [
      {
        id: 'b-upcoming-101',
        booking_no: 'BK-101',
      },
    ]

    const result = await checkExtensionClash(
      'b-current',
      '2105-06-03T04:00:00Z',
      '2105-06-05T04:00:00Z',
    )

    expect(result.hasClash).toBe(true)
    expect(result.status).toBe('CLASH_DETECTED')
    expect(result.clashes).toHaveLength(1)
    expect(result.clashes[0]!.conflictingBookingNo).toBe('BK-101')
    expect(result.clashes[0]!.detail).toContain('Sub-rent or alternative item required (T3-13)')
  })

  it('ignores reservations that were already released', async () => {
    db.state.reservations = [
      {
        id: 'r-1',
        asset_id: 'unit-cam-1',
        product_id: null,
        booking_id: 'b-current',
        period: '[2105-06-01 04:00:00+00,2105-06-03 04:00:00+00)',
        released_at: null,
      },
      {
        id: 'r-2',
        asset_id: 'unit-cam-1',
        product_id: null,
        booking_id: 'b-upcoming-102',
        period: '[2105-06-04 04:00:00+00,2105-06-07 04:00:00+00)',
        released_at: '2105-06-02T10:00:00Z',
      },
    ]

    const result = await checkExtensionClash(
      'b-current',
      '2105-06-03T04:00:00Z',
      '2105-06-05T04:00:00Z',
    )

    expect(result.hasClash).toBe(false)
    expect(result.status).toBe('VERIFIED_NO_CLASH')
  })

  // Negative tests / fail-closed security
  it('fails closed on empty or missing bookingId', async () => {
    const result = await checkExtensionClash('', '2105-06-03T04:00:00Z', '2105-06-05T04:00:00Z')
    expect(result.hasClash).toBe(true)
    expect(result.status).toBe('UNKNOWN_ERROR')
    expect(result.inconclusive).toBe(true)
  })

  it('fails closed on missing return dates', async () => {
    const result = await checkExtensionClash('b-1', '', '2105-06-05T04:00:00Z')
    expect(result.hasClash).toBe(true)
    expect(result.status).toBe('UNKNOWN_ERROR')
    expect(result.inconclusive).toBe(true)
  })

  it('fails closed on malformed return timestamps', async () => {
    const result = await checkExtensionClash('b-1', 'not-a-date', '2105-06-05T04:00:00Z')
    expect(result.hasClash).toBe(true)
    expect(result.status).toBe('UNKNOWN_ERROR')
    expect(result.inconclusive).toBe(true)
  })

  it('fails closed when new return date is before or equal to current return date', async () => {
    const result = await checkExtensionClash(
      'b-1',
      '2105-06-05T04:00:00Z',
      '2105-06-03T04:00:00Z',
    )
    expect(result.hasClash).toBe(true)
    expect(result.status).toBe('UNKNOWN_ERROR')
    expect(result.inconclusive).toBe(true)
  })

  it('fails closed on database query error when fetching current holds', async () => {
    db.state.failTable = 'inventory_reservations'
    db.state.failError = { message: 'permission denied for table inventory_reservations' }

    const result = await checkExtensionClash(
      'b-current',
      '2105-06-03T04:00:00Z',
      '2105-06-05T04:00:00Z',
    )

    expect(result.hasClash).toBe(true)
    expect(result.status).toBe('UNKNOWN_ERROR')
    expect(result.inconclusive).toBe(true)
    expect(result.error).toContain('permission denied')
  })

  it('fails closed on database error when checking overlapping reservations', async () => {
    db.state.reservations = [
      {
        id: 'r-1',
        asset_id: 'unit-cam-1',
        product_id: null,
        booking_id: 'b-current',
        period: '[2105-06-01 04:00:00+00,2105-06-03 04:00:00+00)',
        released_at: null,
      },
    ]

    // Simulate query error on second query
    let queryCount = 0
    const originalFrom = db.supabase.from
    db.supabase.from = (table: string) => {
      queryCount++
      if (queryCount === 2) {
        return {
          select: () => ({
            in: () => ({
              neq: () => ({
                is: () => Promise.resolve({ data: null, error: { message: 'connection timeout' } }),
              }),
            }),
          }),
        } as never
      }
      return originalFrom(table)
    }

    const result = await checkExtensionClash(
      'b-current',
      '2105-06-03T04:00:00Z',
      '2105-06-05T04:00:00Z',
    )

    expect(result.hasClash).toBe(true)
    expect(result.status).toBe('UNKNOWN_ERROR')
    expect(result.inconclusive).toBe(true)
    expect(result.error).toContain('connection timeout')
  })

  it('detects quantity-tracked stock shortages during extension', async () => {
    db.state.reservations = [
      {
        id: 'r-qty-1',
        asset_id: null,
        product_id: 'prod-cables',
        qty: 5,
        booking_id: 'b-current',
        period: '[2105-06-01 04:00:00+00,2105-06-03 04:00:00+00)',
        released_at: null,
      },
      {
        id: 'r-qty-2',
        asset_id: null,
        product_id: 'prod-cables',
        qty: 8,
        booking_id: 'b-other-202',
        period: '[2105-06-03 12:00:00+00,2105-06-05 04:00:00+00)',
        released_at: null,
      },
    ]

    db.state.products = [
      {
        id: 'prod-cables',
        name: 'XLR Cable 10m',
        rental_stock_total: 10, // Capacity 10; 5 needed + 8 held = 13 > 10 (Shortage!)
      },
    ]

    const result = await checkExtensionClash(
      'b-current',
      '2105-06-03T04:00:00Z',
      '2105-06-05T04:00:00Z',
    )

    expect(result.hasClash).toBe(true)
    expect(result.status).toBe('CLASH_DETECTED')
    expect(result.clashes).toHaveLength(1)
    expect(result.clashes[0]!.detail).toContain('Total capacity is 10, but extension requires 5 while 8 are held')
  })

  it('fails closed when booking record is not found', async () => {
    // 0 holds, booking not found
    const result = await checkExtensionClash(
      'b-nonexistent',
      '2105-06-03T04:00:00Z',
      '2105-06-05T04:00:00Z',
    )

    expect(result.hasClash).toBe(true)
    expect(result.status).toBe('UNKNOWN_ERROR')
    expect(result.inconclusive).toBe(true)
    expect(result.error).toContain('Booking record not found')
  })

  it('fails closed when confirmed booking has equipment lines without active reservations', async () => {
    db.state.bookings = [
      {
        id: 'b-unheld',
        stage: 'Booked',
        booking_lines: [
          { id: 'bl-1', line_type: 'Equipment', voided_at: null },
        ],
      },
    ]

    const result = await checkExtensionClash(
      'b-unheld',
      '2105-06-03T04:00:00Z',
      '2105-06-05T04:00:00Z',
    )

    expect(result.hasClash).toBe(true)
    expect(result.status).toBe('UNKNOWN_ERROR')
    expect(result.inconclusive).toBe(true)
    expect(result.error).toContain('Confirmed booking has equipment lines without active reservations')
  })
})
