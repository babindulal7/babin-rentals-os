import { prepareHoldSnapshot, type HoldSnapshot } from './externalHoldSnapshot'

interface PublishRow {
  source_allocation_key: string
  booqable_order_id: string
  booqable_order_number: string
  product_id: string
  asset_id: string | null
  qty: number
  start_date: string
  end_date: string
  status: 'active' | 'completed' | 'cancelled'
}
interface RefreshDependencies {
  fetchCompleteMappedSnapshot: () => Promise<HoldSnapshot>
  previousObservedAt: () => Promise<string | null>
  resolveAllocation: (sourceKey: string) => Promise<{productId: string; assetId: string | null; qty: number} | null>
  publishAtomically: (rows: readonly PublishRow[], observedAt: string, expectedCount: number) => Promise<number>
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Server job orchestration only. No timer, credentials, real provider, or hosted writes here. */
export async function runExternalHoldRefresh(deps: RefreshDependencies, now = Date.now()): Promise<{ok: true; count: number} | {ok: false; reason: 'SOURCE_OR_PUBLISH_FAILED' | 'SNAPSHOT_REJECTED' | 'MAPPING_REJECTED'}> {
  try {
    const previous = await deps.previousObservedAt()
    const snapshot = await deps.fetchCompleteMappedSnapshot()
    const plan = prepareHoldSnapshot(snapshot, previous, now, 86_400_000)
    if (!plan.ok) return {ok: false, reason: 'SNAPSHOT_REJECTED'}
    const rows: PublishRow[] = []
    for (const hold of plan.rows) {
      const mapped = await deps.resolveAllocation(hold.id)
      if (!mapped || !uuid.test(mapped.productId) || mapped.productId !== hold.productId ||
          (mapped.assetId !== null && (!uuid.test(mapped.assetId) || mapped.qty !== 1)) ||
          (hold.unitSerial !== undefined && mapped.assetId === null) ||
          !Number.isSafeInteger(mapped.qty) || mapped.qty < 1) return {ok: false, reason: 'MAPPING_REJECTED'}
      rows.push({source_allocation_key: hold.id, booqable_order_id: hold.booqableOrderId,
        booqable_order_number: hold.booqableOrderNumber, product_id: mapped.productId,
        asset_id: mapped.assetId, qty: mapped.qty, start_date: hold.startDateUtc,
        end_date: hold.endDateUtc, status: hold.status})
    }
    // Exactly one DB transaction is responsible for rows AND receipt.
    const count = await deps.publishAtomically(rows, plan.observedAt, plan.rows.length)
    if (count !== rows.length) return {ok: false, reason: 'SOURCE_OR_PUBLISH_FAILED'}
    return {ok: true, count}
  } catch {
    // No raw provider body, customer identity or token in errors.
    return {ok: false, reason: 'SOURCE_OR_PUBLISH_FAILED'}
  }
}
