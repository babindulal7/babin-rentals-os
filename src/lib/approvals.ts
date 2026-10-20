/**
 * # The approvals queue — the engine half
 *
 * One list of everything that is **waiting for somebody to say yes**, drawn
 * from the approval states the product already has. This file owns the rules;
 * `lib/queries/approvals.ts` owns the reads; the page owns nothing (Law 1).
 *
 * ## What this is not
 *
 * It is **not a workflow engine.** The 4 Aug spec (`Approval Workflows v3.0`)
 * draws a builder, templates, simulation, parallel and sequential levels,
 * auto-escalation and an AI assistant. None of that is built, and
 * `PERMISSIONS.md` fixes the matrix as "code + RLS, not data" — an editable
 * workflow would be the Numbering editor again: a saved-looking screen that
 * changes nothing or breaks a policy. What survives is the part that is a
 * *read*: what is pending, how long it has waited, who may clear it.
 *
 * It never decides anything. Approve and Reject go through the action that
 * already owns each gate; this file only says whether the signed-in person may
 * press the button and why not when they may not.
 *
 * ## Sources, and the four that are absent
 *
 * Three sources have a real read **and** a real pending state:
 * `expenses` (`Pending Approval`), `purchase_requests` (`Submitted`) and
 * `damage_findings` (`Pending Approval`). Four others do not, and are left out
 * rather than faked (Law 16):
 *
 *  - **Timesheets** — `TimesheetTab` renders the hardcoded `TIMESHEET_DATA`; no
 *    table is read, so there is nothing real to be pending.
 *  - **Late-fee waivers** — `late_fee_findings` has a pending state but no
 *    reader anywhere in `src`.
 *  - **Stock transfers** — a `Pending` state exists, but no approve action does
 *    (`Warehouses.tsx` draws the buttons disabled) and no ruling names who may
 *    approve one. "Waiting for you" would be invented.
 *  - **Daily closing** — approving *creates* the closing row; there is no
 *    pending state to queue.
 *
 * ## Waiting time
 *
 * `raisedAtAd` is the row's `created_at`. None of the three tables records when
 * the row *entered* its pending state, and `updated_at` moves on any edit, so
 * "waiting since" would be a guess. The queue says **Raised**, and the overdue
 * mark uses the same instant. A Draft that sat three days before it was
 * submitted therefore reads overdue at once — conservative, and stated here.
 */

import { OWNER_APPROVAL_THRESHOLD, approverFor } from './damage'
import type { Paisa } from './money'
import {
  canApproveDamage,
  canApproveExpense,
  canApprovePurchase,
  type ApprovalTier,
} from './rbac'
import type { SystemRole } from '../types/database'

export type ApprovalSource = 'expense' | 'purchase' | 'damage'

export const APPROVAL_SOURCES: readonly ApprovalSource[] = ['expense', 'purchase', 'damage']

export const APPROVAL_SOURCE_LABEL: Record<ApprovalSource, string> = {
  expense: 'Expenses',
  purchase: 'Purchases',
  damage: 'Damage charges',
}

/**
 * ⭐ RULING 2026-10-20 (B-5 default): an item is overdue once it has been
 * raised for this long. Taken from the spec's own escalation example
 * ("Pending > 24 Hours"). Display only — nothing escalates, notifies or moves.
 * Revert = change this number.
 */
export const OVERDUE_AFTER_HOURS = 24

/** The Rs 25,000 line, one place, shared with damage charges (`lib/damage`). */
export { OWNER_APPROVAL_THRESHOLD }

export interface ApprovalItem {
  /** `source:id` — stable across reads, used as the React key. */
  key: string
  source: ApprovalSource
  /** The table row's primary key, for the decision action. */
  id: string
  /** The document number the operator recognises: `EXP-…`, `PR-…`, a unit serial. */
  ref: string
  title: string
  detail: string
  raisedBy: string | null
  raisedById: string | null
  /** AD instant (ISO). */
  raisedAtAd: string
  /** `null` when the source has no figure yet (a damage finding before the Manager enters one). */
  amount: Paisa | null
  /** The screen that already owns this item's decision. */
  href: string
  /** The rank that must sign it: the Owner alone, or any Manager-tier decider. */
  tier: ApprovalTier
}

export interface Actor {
  role: SystemRole
  userId: string
}

export type Standing =
  | { kind: 'yours' }
  | { kind: 'others'; reason: string }

/**
 * Which sources a role has any power over — the ones it is shown.
 *
 * Accounts and Admin decide expenses only; a Manager decides all three; the
 * Owner all three. Showing an Accounts user a purchase request they can never
 * clear would be a list to watch, not a queue to work.
 */
export function sourcesFor(role: SystemRole): ApprovalSource[] {
  const out: ApprovalSource[] = []
  if (canApproveExpense(role, 'Manager')) out.push('expense')
  if (canApprovePurchase(role)) out.push('purchase')
  if (canApproveDamage(role, 'Manager')) out.push('damage')
  return out
}

/** The tier an expense of this size needs — the damage banding, reused. */
export function expenseTier(amount: Paisa): ApprovalTier {
  return approverFor(amount)
}

/** The tier a damage charge needs. No figure yet → a Manager enters it at approval. */
export function damageTier(amount: Paisa | null): ApprovalTier {
  return amount === null ? 'Manager' : approverFor(amount)
}

/**
 * Whether this actor may decide this item **now**, and when not, why.
 *
 * Order matters and is the whole rule: offline first (a money commitment is
 * never queued), then **never your own** (`PERMISSIONS.md` §6.2 — nobody
 * approves what they submitted, at any rung), then the role and tier.
 */
export function standingFor(
  item: Pick<ApprovalItem, 'source' | 'tier' | 'raisedById'>,
  actor: Actor,
  online: boolean = true,
): Standing {
  if (!online) {
    return { kind: 'others', reason: 'You are offline. Approvals need a connection.' }
  }
  if (item.raisedById !== null && item.raisedById === actor.userId) {
    return { kind: 'others', reason: 'You raised this, so someone else has to approve it.' }
  }
  const mayAct =
    item.source === 'expense'
      ? canApproveExpense(actor.role, item.tier)
      : item.source === 'purchase'
        ? canApprovePurchase(actor.role)
        : canApproveDamage(actor.role, item.tier)
  if (mayAct) return { kind: 'yours' }
  return {
    kind: 'others',
    reason:
      item.tier === 'Owner'
        ? 'Needs the Owner — it is Rs 25,000 or more.'
        : item.source === 'purchase'
          ? 'Needs the Owner or a Manager.'
          : 'Needs a higher role.',
  }
}

/**
 * The same question for an expense the Expenses screen already holds, so the
 * queue and that screen cannot answer it differently (RULING 2026-10-20).
 */
export function expenseStanding(
  expense: { amount: Paisa; createdBy: string | null },
  actor: Actor,
  online: boolean = true,
): Standing {
  return standingFor({ source: 'expense', tier: expenseTier(expense.amount), raisedById: expense.createdBy }, actor, online)
}

/**
 * Only expenses are decided from the row. A damage charge needs its evidence in
 * front of the approver, and a purchase request its supplier and cost — their
 * rows open the screen that already carries them (RULING 2026-10-20).
 */
export function decidesInRow(source: ApprovalSource): boolean {
  return source === 'expense'
}

export function hoursSince(iso: string, now: Date): number {
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return 0
  return Math.max(0, (now.getTime() - t) / 3_600_000)
}

export function isOverdue(item: ApprovalItem, now: Date): boolean {
  return hoursSince(item.raisedAtAd, now) >= OVERDUE_AFTER_HOURS
}

/** "3 h", "2 d" — the shortest honest phrase for how long ago. */
export function ageLabel(iso: string, now: Date): string {
  const h = hoursSince(iso, now)
  if (h < 1) return 'under 1 h'
  if (h < 48) return `${Math.floor(h)} h`
  return `${Math.floor(h / 24)} d`
}

export interface QueueSummary {
  waitingForYou: number
  waitingOnOthers: number
  overdue: number
}

export function summarize(items: readonly ApprovalItem[], actor: Actor, now: Date, online: boolean = true): QueueSummary {
  let waitingForYou = 0
  let waitingOnOthers = 0
  let overdue = 0
  for (const item of items) {
    if (standingFor(item, actor, online).kind === 'yours') waitingForYou++
    else waitingOnOthers++
    if (isOverdue(item, now)) overdue++
  }
  return { waitingForYou, waitingOnOthers, overdue }
}

/** Oldest first — the longest wait is the top of the list. Stable on ties. */
export function oldestFirst(items: readonly ApprovalItem[]): ApprovalItem[] {
  return [...items].sort((a, b) => Date.parse(a.raisedAtAd) - Date.parse(b.raisedAtAd) || a.key.localeCompare(b.key))
}
