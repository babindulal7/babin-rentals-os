import type { ExternalHoldRecord } from './externalHolds'

/**
 * Pure preparation step for a future scheduled server-side refresh.
 * The source adapter must establish complete pagination, stable provider
 * planning-line IDs and authoritative product/asset mapping before invoking.
 * No provider calls, database writes, or cancellation by absence.
 */
export interface HoldSnapshot {
  complete: boolean
  observedAt: string
  expectedCount: number
  rows: readonly ExternalHoldRecord[]
}

export type SnapshotPlan =
  | { ok: true; rows: ExternalHoldRecord[]; observedAt: string }
  | { ok: false; reason: 'INCOMPLETE' | 'STALE' | 'INVALID' }

const instant = (s: string) => /(?:Z|[+-]\d{2}:\d{2})$/i.test(s) ? Date.parse(s) : NaN
const text = (s: string) => typeof s === 'string' && s.trim().length > 0

export function prepareHoldSnapshot(snapshot: HoldSnapshot, previousObservedAt: string | null, nowMs: number, maxAgeMs: number): SnapshotPlan {
  if (snapshot.complete !== true || !Number.isSafeInteger(snapshot.expectedCount) ||
      snapshot.expectedCount < 0 || !Array.isArray(snapshot.rows) || snapshot.rows.length !== snapshot.expectedCount) return { ok: false, reason: 'INCOMPLETE' }
  const observed = instant(snapshot.observedAt)
  const previous = previousObservedAt === null ? null : instant(previousObservedAt)
  if (!Number.isFinite(observed) || !Number.isFinite(nowMs) || !Number.isFinite(maxAgeMs) ||
      maxAgeMs <= 0 || (previous !== null && !Number.isFinite(previous))) return { ok: false, reason: 'INVALID' }
  if (observed > nowMs || nowMs - observed > maxAgeMs ||
      (previous !== null && observed <= previous)) return { ok: false, reason: 'STALE' }

  const ids = new Set<string>()
  const rows: ExternalHoldRecord[] = []
  for (const row of snapshot.rows) {
    const start = instant(row.startDateUtc), end = instant(row.endDateUtc)
    if (!text(row.id) || row.id !== row.id.trim() || row.id.length > 250 || ids.has(row.id) || !text(row.booqableOrderId) ||
        !text(row.booqableOrderNumber) || !text(row.productId) ||
        (row.unitSerial !== undefined && !text(row.unitSerial)) ||
        !['active','completed','cancelled'].includes(row.status) ||
        !Number.isFinite(start) || !Number.isFinite(end) || start >= end) return { ok: false, reason: 'INVALID' }
    ids.add(row.id)
    // Explicit projection: discard any unexpected provider/customer/money fields.
    rows.push({
      id: row.id, booqableOrderId: row.booqableOrderId,
      booqableOrderNumber: row.booqableOrderNumber, productId: row.productId,
      ...(row.unitSerial === undefined ? {} : { unitSerial: row.unitSerial }),
      startDateUtc: new Date(start).toISOString(), endDateUtc: new Date(end).toISOString(),
      status: row.status, lastSyncTimestampUtc: new Date(observed).toISOString(),
    })
  }
  return { ok: true, rows, observedAt: new Date(observed).toISOString() }
}
