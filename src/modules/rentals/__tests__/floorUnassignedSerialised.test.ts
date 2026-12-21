import { describe, expect, it } from 'vitest'
import type { FloorBooking, FloorLine } from '../../../lib/queries/bookings'
import { serialisedAssignmentGaps, serialisedLineGap } from '../serialisedUnits'
import { buildHandoverRows, rowsReadyToPickUp } from '../HandoverWorkspace'
import { buildRows as buildReturnRows } from '../ReturnWorkspace'
import { buildRows as buildResetRows } from '../ResetWorkspace'

const unit = (id: string, overrides: Partial<FloorLine['units'][number]> = {}): FloorLine['units'][number] => ({
  id,
  assetId: `asset-${id}`,
  serial: `SN-${id}`,
  assetTag: `TAG-${id}`,
  unitState: 'Pending',
  isRequired: true,
  packed: false,
  damaged: false,
  location: null,
  ...overrides,
})

const line = (overrides: Partial<FloorLine> = {}): FloorLine => ({
  id: 'line-1',
  qty: 2,
  lineType: 'Equipment',
  description: 'Camera',
  productId: 'product-1',
  productName: 'Camera',
  trackingMode: 'Serialised',
  parentLineId: null,
  sortOrder: 1,
  unitsPresence: 'present',
  units: [],
  ...overrides,
})

const floor = (lines: FloorLine[]): FloorBooking => ({
  id: 'booking-1', bookingNo: 'B-1', stage: 'Packed', clientName: null, project: null,
  pickupAtAd: null, returnAtAd: null, actualReturnAtAd: null, deliveryType: null,
  isCancelled: false, isClosed: false, linesPresence: 'present', lines,
})

describe('serialised unit gap helper', () => {
  it('reports each short serialised line and ignores quantity lines', () => {
    const gaps = serialisedAssignmentGaps([
      line({ id: 'zero', qty: 2, units: [] }),
      line({ id: 'short', qty: 3, units: [unit('u1')] }),
      line({ id: 'full', qty: 1, units: [unit('u2')] }),
      line({ id: 'qty', trackingMode: 'Quantity', qty: 4, units: [] }),
    ])
    expect(gaps).toEqual([
      { lineId: 'zero', lineName: 'Camera', assigned: 0, required: 2, missing: 2 },
      { lineId: 'short', lineName: 'Camera', assigned: 1, required: 3, missing: 2 },
    ])
    expect(serialisedLineGap(line({ id: 'qty', trackingMode: 'Quantity', units: [] }))).toBeNull()
  })

  it('treats an absent units embed on a serialised line as unassigned, never as free', () => {
    expect(serialisedLineGap(line({ qty: 2, unitsPresence: 'absent', units: [] }))).toMatchObject({
      assigned: 0, required: 2, missing: 2,
    })
  })
})

describe('floor workspaces never show missing serialised units as quantity rows', () => {
  const unassigned = line({ id: 'zero', qty: 2, units: [] })

  it('Handover, Return and Reset emit unassigned unit rows instead of one quantity row', () => {
    const f = floor([unassigned])
    const handover = buildHandoverRows(f, new Map())
    const returns = buildReturnRows(f, null)
    const reset = buildResetRows(f)
    for (const rows of [handover, returns, reset]) {
      expect(rows).toHaveLength(2)
      expect(rows.every((r) => r.unassigned === true)).toBe(true)
      expect(rows.some((r) => r.key.startsWith('unassigned:zero:'))).toBe(true)
      expect(rows.some((r) => r.key.startsWith('line:'))).toBe(false)
    }
    expect(rowsReadyToPickUp(handover, {})).toEqual([])
  })

  it('a partly assigned serialised line keeps its real units and adds one unassigned row per missing unit', () => {
    const partial = line({ id: 'short', qty: 3, units: [unit('u1')] })
    const f = floor([partial])
    for (const rows of [buildHandoverRows(f, new Map()), buildReturnRows(f, null), buildResetRows(f)]) {
      expect(rows).toHaveLength(3)
      expect(rows.filter((r) => r.unassigned === true)).toHaveLength(2)
      expect(rows.filter((r) => r.unassigned !== true)).toMatchObject([{ key: 'u1', assetId: 'asset-u1' }])
      expect(rows.some((r) => r.key.startsWith('line:'))).toBe(false)
    }
  })

  it('an absent units embed on a serialised line becomes unassigned rows', () => {
    const f = floor([line({ id: 'absent', qty: 2, unitsPresence: 'absent', units: [] })])
    for (const rows of [buildHandoverRows(f, new Map()), buildReturnRows(f, null), buildResetRows(f)]) {
      expect(rows).toHaveLength(2)
      expect(rows.every((r) => r.unassigned === true)).toBe(true)
    }
  })

  it('keeps quantity-tracked lines as a single quantity row', () => {
    const f = floor([line({ id: 'cable', qty: 4, trackingMode: 'Quantity', productName: 'Cable', description: 'Cable', units: [] })])
    for (const rows of [buildHandoverRows(f, new Map()), buildReturnRows(f, null), buildResetRows(f)]) {
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({ key: 'line:cable', qty: 4 })
      expect(rows[0]?.unassigned).toBeUndefined()
    }
  })
})
