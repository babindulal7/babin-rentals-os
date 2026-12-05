import { describe, it, expect } from 'vitest'
import {
  checkExternalHoldConflicts,
  syncExternalHolds,
  type ExternalHoldRecord,
  type OsReservationCandidate,
} from '../externalHolds'

describe('T9-02 External Booqable Holds Model', () => {
  const existingHolds: ExternalHoldRecord[] = [
    {
      id: 'hold-1',
      booqableOrderId: 'bq-ord-101',
      booqableOrderNumber: '10492',
      productId: 'prod-fx3',
      unitSerial: 'FX3-01',
      startDateUtc: '2026-11-20T00:15:00Z', // 06:00 NPT
      endDateUtc: '2026-11-22T00:15:00Z',
      status: 'active',
      lastSyncTimestampUtc: '2026-11-17T01:15:00Z',
    },
    {
      id: 'hold-2',
      booqableOrderId: 'bq-ord-102',
      booqableOrderNumber: '10495',
      productId: 'prod-c70',
      startDateUtc: '2026-11-25T00:15:00Z',
      endDateUtc: '2026-11-28T00:15:00Z',
      status: 'completed', // Already returned
      lastSyncTimestampUtc: '2026-11-17T01:15:00Z',
    },
  ]

  it('detects overlap with active Booqable hold and generates neutral chip', () => {
    const candidate: OsReservationCandidate = {
      productId: 'prod-fx3',
      unitSerial: 'FX3-01',
      startDateUtc: '2026-11-21T00:15:00Z',
      endDateUtc: '2026-11-23T00:15:00Z',
    }

    const res = checkExternalHoldConflicts(candidate, existingHolds)
    expect(res.hasConflict).toBe(true)
    expect(res.conflictingHolds.length).toBe(1)
    expect(res.conflictingHolds[0]?.displayChipText).toBe('Held in Booqable #10492')
  })

  it('allows reservation when serials do not clash or dates do not overlap', () => {
    // Different serial
    const candidateDiffSerial: OsReservationCandidate = {
      productId: 'prod-fx3',
      unitSerial: 'FX3-02',
      startDateUtc: '2026-11-21T00:15:00Z',
      endDateUtc: '2026-11-23T00:15:00Z',
    }
    expect(checkExternalHoldConflicts(candidateDiffSerial, existingHolds).hasConflict).toBe(false)

    // Non-overlapping date
    const candidateLaterDate: OsReservationCandidate = {
      productId: 'prod-fx3',
      unitSerial: 'FX3-01',
      startDateUtc: '2026-11-23T00:15:00Z',
      endDateUtc: '2026-11-25T00:15:00Z',
    }
    expect(checkExternalHoldConflicts(candidateLaterDate, existingHolds).hasConflict).toBe(false)
  })

  it('allows exact half-open return and pickup adjacency in either direction', () => {
    const hold = existingHolds[0]!
    const candidate = { productId: hold.productId, unitSerial: 'FX3-01' }
    expect(checkExternalHoldConflicts({ ...candidate, startDateUtc: hold.endDateUtc, endDateUtc: '2026-11-23T00:15:00Z' }, existingHolds).hasConflict).toBe(false)
    expect(checkExternalHoldConflicts({ ...candidate, startDateUtc: '2026-11-19T00:15:00Z', endDateUtc: hold.startDateUtc }, existingHolds).hasConflict).toBe(false)
    expect(checkExternalHoldConflicts({ ...candidate, startDateUtc: '2026-11-22T00:14:59.999Z', endDateUtc: '2026-11-23T00:15:00Z' }, existingHolds).hasConflict).toBe(true)
  })

  it('fails closed on reversed, zero-length or corrupt relevant periods', () => {
    const hold = existingHolds[0]!
    const candidate = { productId: hold.productId, startDateUtc: hold.startDateUtc, endDateUtc: hold.endDateUtc }
    expect(checkExternalHoldConflicts({ ...candidate, endDateUtc: candidate.startDateUtc }, existingHolds).hasConflict).toBe(true)
    expect(checkExternalHoldConflicts({ ...candidate, startDateUtc: candidate.endDateUtc, endDateUtc: candidate.startDateUtc }, existingHolds).hasConflict).toBe(true)
    expect(checkExternalHoldConflicts(candidate, [{ ...hold, endDateUtc: 'invalid' }]).hasConflict).toBe(true)
    expect(checkExternalHoldConflicts(candidate, [{ ...hold, endDateUtc: hold.startDateUtc }]).hasConflict).toBe(true)
  })

  it('ignores completed or cancelled Booqable holds', () => {
    const candidateCompleted: OsReservationCandidate = {
      productId: 'prod-c70',
      startDateUtc: '2026-11-26T00:15:00Z',
      endDateUtc: '2026-11-27T00:15:00Z',
    }
    expect(checkExternalHoldConflicts(candidateCompleted, existingHolds).hasConflict).toBe(false)
  })

  it('refuses an availability decision when the Booqable feed is unhealthy', () => {
    const candidate: OsReservationCandidate = {
      productId: 'prod-fx3',
      startDateUtc: '2026-11-28T00:15:00Z',
      endDateUtc: '2026-11-29T00:15:00Z',
    }
    // Even where no known hold overlaps, an unhealthy feed cannot prove availability.
    const result = checkExternalHoldConflicts(candidate, existingHolds, false)
    expect(result.hasConflict).toBe(true)
    expect(result.conflictingHolds).toEqual([])
    expect(checkExternalHoldConflicts(candidate, existingHolds, true).hasConflict).toBe(false)
  })

  it('fails closed on sync failure, preserving existing active holds', () => {
    const retained = syncExternalHolds([], existingHolds, false)
    expect(retained.length).toBe(2)
    expect(retained[0]?.id).toBe('hold-1')
  })
})
