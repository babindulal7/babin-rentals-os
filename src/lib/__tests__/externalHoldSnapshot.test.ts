import { describe, expect, it } from 'vitest'
import { prepareHoldSnapshot, type HoldSnapshot } from '../externalHoldSnapshot'
import type { ExternalHoldRecord } from '../externalHolds'

const now = Date.parse('2026-12-05T03:00:00Z')
const row: ExternalHoldRecord = { id: 'planning-line-1', booqableOrderId: 'order-1', booqableOrderNumber: '1001', productId: 'product-1', startDateUtc: '2026-12-05T00:15:00Z', endDateUtc: '2026-12-06T00:15:00Z', status: 'active', lastSyncTimestampUtc: 'old' }
const snapshot: HoldSnapshot = { complete: true, observedAt: '2026-12-05T02:59:00Z', expectedCount: 1, rows: [row] }
const plan = (s: HoldSnapshot, previous: string | null = null) => prepareHoldSnapshot(s, previous, now, 300_000)

describe('Booqable hold snapshot preparation', () => {
  it('accepts complete fresh mapped rows and strips unrelated fields', () => {
    const result = plan({ ...snapshot, rows: [{ ...row, ...{ customerEmail: 'synthetic@example.invalid' } }] })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.rows[0]?.lastSyncTimestampUtc).toBe('2026-12-05T02:59:00.000Z')
      expect(result.rows[0]).not.toHaveProperty('customerEmail')
    }
  })
  it('rejects malformed row containers without throwing', () => {
    expect(plan({ ...snapshot, rows: null as unknown as HoldSnapshot['rows'] })).toEqual({ ok: false, reason: 'INCOMPLETE' })
  })
  it('rejects missing pages and count disagreement', () => {
    expect(plan({ ...snapshot, complete: false })).toEqual({ ok: false, reason: 'INCOMPLETE' })
    expect(plan({ ...snapshot, expectedCount: 2 })).toEqual({ ok: false, reason: 'INCOMPLETE' })
  })
  it('rejects stale, future and nonmonotonic snapshots', () => {
    expect(plan({ ...snapshot, observedAt: '2026-12-05T02:00:00Z' })).toEqual({ ok: false, reason: 'STALE' })
    expect(plan({ ...snapshot, observedAt: '2026-12-05T03:01:00Z' })).toEqual({ ok: false, reason: 'STALE' })
    expect(plan(snapshot, snapshot.observedAt)).toEqual({ ok: false, reason: 'STALE' })
  })
  it('rejects duplicate identities and malformed periods', () => {
    expect(plan({ ...snapshot, expectedCount: 2, rows: [row, row] })).toEqual({ ok: false, reason: 'INVALID' })
    expect(plan({ ...snapshot, rows: [{ ...row, endDateUtc: row.startDateUtc }] })).toEqual({ ok: false, reason: 'INVALID' })
    expect(plan({ ...snapshot, rows: [{ ...row, productId: '' }] })).toEqual({ ok: false, reason: 'INVALID' })
  })
  it('rejects whitespace aliases and oversized allocation identities', () => {
    const alias = { ...row, id: ' ' + row.id + ' ' }
    expect(plan({ ...snapshot, rows: [alias] })).toEqual({ ok: false, reason: 'INVALID' })
    expect(plan({ ...snapshot, expectedCount: 2, rows: [row, alias] })).toEqual({ ok: false, reason: 'INVALID' })
    expect(plan({ ...snapshot, rows: [{ ...row, id: 'x'.repeat(251) }] })).toEqual({ ok: false, reason: 'INVALID' })
  })
  it('treats an explicitly complete empty export as no updates, never cancellation', () => {
    expect(plan({ ...snapshot, expectedCount: 0, rows: [] })).toMatchObject({ ok: true, rows: [] })
  })
})
