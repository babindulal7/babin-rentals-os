import { approvePurchaseRequest } from '../../actions/inventory/approvePurchaseRequest'
import { declineDamage } from '../../actions/inventory/declineDamage'
import { resolveDamage } from '../../actions/inventory/resolveDamage'
import { logAuditEvent } from '../audit'
import type { Paisa } from '../money'
import type { ManagerApprovalRouting } from '../rbac'
import {
  approveApprovalItem,
  canUserApprove,
  declineApprovalItem,
  fetchActiveOwnerCount,
  isMockApprovals,
  type ApprovalItem,
  type ApproverIdentity,
} from '../queries/approvals'
import { supabase } from '../supabase'

/**
 * An engine, not an action (Law 1): it decides WHICH action runs, and the
 * actions it calls own the writes.
 *
 * One decision from the Approvals inbox, landed on the record it is about (T12-07).
 *
 * RULING 2026-12-03: D34 (R-3.4) — a decision changes the record, not a list.
 *
 * | Type                | Record              | Approve                  | Decline                    |
 * |---------------------|---------------------|--------------------------|----------------------------|
 * | damage_charge       | damage_findings     | RESOLVE_DAMAGE           | DECLINE_DAMAGE (R-1216.1)  |
 * | purchase_request    | purchase_requests   | APPROVE_PURCHASE_REQUEST | same action, Rejected      |
 * | late_fee_waiver     | waits for T12-02    | not built                | not built                  |
 * | commercial_override, refund, write_off | no pending record exists: needs a ruling | not built | not built |
 *
 * Throws when nothing was saved. It never returns a refusal as a value, so a
 * caller cannot show success by forgetting to check one.
 */
export interface ApprovalDecision {
  decision: 'approve' | 'decline'
  /** Optional on approve; at least 10 characters on decline. */
  note: string
  /** The charge being approved. Damage only: findings are raised without a cost. */
  chargePaisa?: Paisa | undefined
  /** Law 8 — minted when the dialog opened. */
  clientUuid: string
}

/** The approver's optional note. The database trigger records the decision itself (0157, 0303). */
async function keepNote(tableName: string, item: ApprovalItem, approver: ApproverIdentity, note: string) {
  if (note === '') return
  await logAuditEvent({
    category: 'Inventory',
    module: 'Inventory',
    action: 'Approve',
    tableName,
    recordId: item.entityId,
    actorId: approver.id,
    actorRole: approver.role,
    reason: note,
  })
}

/** Somebody else may have decided it since this list loaded. */
async function assertDamageStillPending(findingId: string) {
  const { data, error } = await supabase
    .from('damage_findings_v')
    .select('approval_state, declined_at')
    .eq('id', findingId)
    .maybeSingle()
  if (error) throw new Error(`Could not check this damage finding, so nothing was saved: ${error.message}`)
  const row = data as { approval_state: string; declined_at: string | null } | null
  if (row === null || row.approval_state !== 'Pending Approval' || row.declined_at !== null) {
    throw new Error('Somebody has already decided this damage finding. Nothing was saved. Reload the list.')
  }
}

export async function decideApproval(
  item: ApprovalItem,
  approver: ApproverIdentity,
  input: ApprovalDecision,
  routing: ManagerApprovalRouting = 'standard',
  activeOwnerCount?: number | null,
): Promise<void> {
  const needsOwnerCount =
    item.submittedBy.id === approver.id &&
    approver.role === 'Owner' &&
    item.type === 'purchase_request'
  const resolvedOwnerCount =
    needsOwnerCount && activeOwnerCount === undefined && !isMockApprovals()
      ? await fetchActiveOwnerCount()
      : activeOwnerCount

  const check = canUserApprove(item, approver.role, approver.id, routing, resolvedOwnerCount)
  if (!check.allowed) throw new Error(check.reason ?? 'You cannot decide this item.')
  if (item.status !== 'Pending') throw new Error(`This item is already ${item.status.toLowerCase()}.`)

  const note = input.note.trim()
  if (input.decision === 'decline' && note.length < 10) {
    throw new Error('A mandatory decline reason of at least 10 characters is required.')
  }

  if (isMockApprovals()) {
    const res =
      input.decision === 'approve'
        ? await approveApprovalItem(item.id, approver, note, resolvedOwnerCount)
        : await declineApprovalItem(item.id, approver, note, resolvedOwnerCount)
    if (!res.success) throw new Error(res.error ?? 'The decision was not saved.')
    return
  }

  const ctx = { userId: approver.id, role: approver.role }

  if (item.type === 'damage_charge') {
    await assertDamageStillPending(item.entityId)
    if (input.decision === 'decline') {
      await declineDamage({ findingId: item.entityId, reason: note, clientUuid: input.clientUuid }, ctx)
      return
    }
    if (input.chargePaisa === undefined || input.chargePaisa <= 0) {
      throw new Error('Enter the charge to approve. To charge nothing, use Reject on the Damage tab.')
    }
    await resolveDamage(
      {
        findingId: item.entityId,
        disposition: 'Charge Client',
        chargePaisa: input.chargePaisa,
        clientUuid: input.clientUuid,
      },
      ctx,
    )
    await keepNote('damage_findings', item, approver, note)
    return
  }

  if (item.type === 'purchase_request') {
    await approvePurchaseRequest(
      {
        prNo: item.entityNumber,
        decision: input.decision === 'approve' ? 'Approved' : 'Rejected',
        ...(input.decision === 'decline' ? { rejectionReason: note } : {}),
        clientUuid: input.clientUuid,
      },
      ctx,
    )
    if (input.decision === 'approve') await keepNote('purchase_requests', item, approver, note)
    return
  }

  // TODO(decision): these types have no pending record in the database.
  throw new Error('This type of approval cannot be decided here yet. Nothing was saved.')
}
