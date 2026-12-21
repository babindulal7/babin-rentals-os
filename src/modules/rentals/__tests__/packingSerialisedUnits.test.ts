// @vitest-environment jsdom
/**
 * # FB-03 — serialised lines without assigned physical units
 *
 * Reproduced defect: a serialised booking line with fewer live
 * `booking_line_units` rows than `booking_lines.qty` rendered as a single
 * tickable quantity row. Every tick and the photo gate could pass, then
 * Complete Packing was refused by the database gate
 * `gate.pack.units_unassigned` and the booking stayed Booked.
 *
 * The screen must now:
 *  - show one un-tickable row per unit that has no physical unit assigned,
 *  - never dispatch a pack line for a line that is short of units,
 *  - report the exact per-line gap so the blocker can name it.
 *
 * These tests pin `buildRows`, `buildPackLines` and `serialisedAssignmentGaps`
 * directly. The component renders those rows with disabled controls and a
 * blocking gate that mirrors the database rule; it does not invent units.
 */
import { describe, expect, it } from 'vitest'
import {
  buildRows,
  buildPackLines,
  serialisedAssignmentGaps,
  type Mark,
  type PackRow,
} from '../PackingWorkspace'
import type { FloorBooking, FloorLine, FloorUnit } from '../../../lib/queries/bookings'

function unit(over: Partial<FloorUnit> & { id: string }): FloorUnit {
  return {
    assetId: `asset-${over.id}`,
    serial: `SN-${over.id}`,
    assetTag: null,
    unitState: 'Ready',
    isRequired: true,
    packed: false,
    damaged: false,
    location: 'A2-01',
    ...over,
  }
}

function line(over: Partial<FloorLine> & { id: string }): FloorLine {
  return {
    qty: 1,
    lineType: 'Equipment',
    description: null,
    productId: 'p-1',
    productName: 'Sony FX3',
    trackingMode: 'Serialised',
    parentLineId: null,
    sortOrder: 1,
    unitsPresence: 'present',
    units: [],
    ...over,
  }
}

function booking(lines: FloorLine[]): FloorBooking {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    bookingNo: 'B-901',
    stage: 'Booked',
    clientName: 'Himalayan Films',
    project: 'Documentary',
    pickupAtAd: null,
    returnAtAd: null,
    actualReturnAtAd: null,
    deliveryType: 'Client Pickup',
    isCancelled: false,
    isClosed: false,
    linesPresence: 'present',
    lines,
  }
}

const PACKED: Mark = { state: 'Packed', packedAtIso: '2026-12-20T04:00:00.000Z', via: 'manual' }
const MISSING: Mark = { state: 'Missing', reason: 'not on the shelf, cage was empty' }

function marksForAll(rows: readonly PackRow[], mark: Mark): Record<string, Mark> {
  return Object.fromEntries(rows.map((row) => [row.key, mark]))
}

describe('FB-03 — serialised line with no assigned units', () => {
  const floor = booking([line({ id: 'l-1', qty: 1, units: [] })])
  const rows = buildRows(floor)

  it('replaces the tickable quantity row with one unassigned placeholder row', () => {
    expect(rows).toHaveLength(1)
    expect(rows[0]?.unassigned).toBe(true)
    expect(rows[0]?.key).toBe('unassigned:l-1:1')
    expect(rows[0]?.assetId).toBeNull()
    expect(rows[0]?.serial).toBeNull()
    expect(rows[0]?.qty).toBe(1)
  })

  it('reports the gap that blocks Packing', () => {
    expect(serialisedAssignmentGaps(floor)).toEqual([
      { lineId: 'l-1', lineName: 'Sony FX3', assigned: 0, required: 1, missing: 1 },
    ])
  })

  it('never dispatches a pack line even when every row is marked Packed', () => {
    const plan = buildPackLines(floor.lines, rows, marksForAll(rows, PACKED))
    expect(plan.payload).toEqual([])
  })

  it('never dispatches a Missing outcome for a unit that does not exist', () => {
    const plan = buildPackLines(floor.lines, rows, marksForAll(rows, MISSING))
    expect(plan.payload).toEqual([])
  })
})

describe('FB-03 — serialised line with some units assigned (qty 3, 1 assigned)', () => {
  const floor = booking([
    line({ id: 'l-1', qty: 3, units: [unit({ id: 'u1' })] }),
  ])
  const rows = buildRows(floor)

  it('keeps the assigned unit row and adds one unassigned row per missing unit', () => {
    expect(rows).toHaveLength(3)
    expect(rows.filter((r) => r.unassigned !== true)).toHaveLength(1)
    expect(rows[0]).toMatchObject({ key: 'u1', assetId: 'asset-u1', serial: 'SN-u1' })
    expect(rows[1]).toMatchObject({ key: 'unassigned:l-1:2', unassigned: true, qty: 1 })
    expect(rows[2]).toMatchObject({ key: 'unassigned:l-1:3', unassigned: true, qty: 1 })
  })

  it('reports 1 of 3 assigned and 2 missing', () => {
    expect(serialisedAssignmentGaps(floor)).toEqual([
      { lineId: 'l-1', lineName: 'Sony FX3', assigned: 1, required: 3, missing: 2 },
    ])
  })

  it('does not dispatch the short line in any outcome', () => {
    expect(buildPackLines(floor.lines, rows, marksForAll(rows, PACKED)).payload).toEqual([])
    expect(buildPackLines(floor.lines, rows, marksForAll(rows, MISSING)).payload).toEqual([])
  })

  it('still dispatches other complete lines on the same booking', () => {
    const mixed = booking([
      line({ id: 'l-1', qty: 3, units: [unit({ id: 'u1' })] }),
      line({ id: 'l-2', productName: 'Tripod', qty: 1, units: [unit({ id: 'u2' })] }),
    ])
    const mixedRows = buildRows(mixed)
    const plan = buildPackLines(mixed.lines, mixedRows, marksForAll(mixedRows, PACKED))
    expect(plan.payload).toHaveLength(1)
    expect(plan.payload[0]?.bookingLineId).toBe('l-2')
    expect(plan.payload[0]?.unitIds).toEqual(['asset-u2'])
  })
})

describe('FB-03 — fully assigned and quantity-tracked lines are unchanged', () => {
  it('accepts a serialised line whose assigned units match qty', () => {
    const floor = booking([
      line({ id: 'l-1', qty: 2, units: [unit({ id: 'u1' }), unit({ id: 'u2' })] }),
    ])
    const rows = buildRows(floor)
    expect(rows.every((r) => r.unassigned !== true)).toBe(true)
    expect(serialisedAssignmentGaps(floor)).toEqual([])
    const plan = buildPackLines(floor.lines, rows, marksForAll(rows, PACKED))
    expect(plan.payload).toHaveLength(1)
    expect(plan.payload[0]?.unitIds).toEqual(['asset-u1', 'asset-u2'])
    expect(plan.payload[0]?.qty).toBe(2)
  })

  it('keeps the single quantity row for a Quantity-tracked line with no unit rows', () => {
    const floor = booking([
      line({ id: 'l-1', qty: 4, trackingMode: 'Quantity', productName: 'XLR Cable', units: [] }),
    ])
    const rows = buildRows(floor)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.key).toBe('line:l-1')
    expect(rows[0]?.unassigned).toBeUndefined()
    expect(serialisedAssignmentGaps(floor)).toEqual([])
    const plan = buildPackLines(floor.lines, rows, marksForAll(rows, PACKED))
    expect(plan.payload[0]?.qty).toBe(4)
    expect(plan.payload[0]?.unitIds).toBeUndefined()
  })

  it('treats an absent units embed on a serialised line as unassigned, never as free', () => {
    const floor = booking([
      line({ id: 'l-1', qty: 1, trackingMode: 'Serialised', unitsPresence: 'absent', units: [] }),
    ])
    expect(serialisedAssignmentGaps(floor)).toEqual([
      { lineId: 'l-1', lineName: 'Sony FX3', assigned: 0, required: 1, missing: 1 },
    ])
    expect(buildRows(floor).every((r) => r.unassigned === true)).toBe(true)
  })
})
