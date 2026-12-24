// =============================================================================
// src/lib/queries/approvals.ts — Unified Approvals Inbox Query Engine (T5-10)
//
// Rulings & Spec:
//   - W57: Approver when Babin is away: A Manager (for all manager-eligible approvals).
//   - W58: How approvals reach Babin: In-app notification + email (W60: no WhatsApp API).
//   - PERMISSIONS.md §6.2: Owner-only list (items ≥ Rs 25,000 damage/write-off, system settings,
//     numbering resets, restore). Never delegated to Manager.
//   - PERMISSIONS.md P7: Approval follows ladder. Nobody approves their own submission.
//   - PERMISSIONS.md F-d: Purchase approvals: Manager < Rs 50,000; Owner ≥ Rs 50,000.
//   - Law 6: Zero monetary figures exposed to floor roles (Warehouse, Technician, Driver, Client).
//   - Law 3: Nothing is deleted; items transition to terminal states (Approved, Declined).
// =============================================================================

import { supabase } from '../supabase'
import { canApproveDamage, canApprovePurchase, canViewMoney, type ManagerApprovalRouting } from '../rbac'
import type { SystemRole } from '../../types/database'
import { rupees, type Paisa } from '../money'
import { formatBs, toBs } from '../bs'
import { approverFor } from '../damage'
import { castRows } from './queryTypes'
import { createNotification } from './notifications'
import { sendEmail } from '../email/client'

export type ApprovalType =
  | 'damage_charge'
  | 'late_fee_waiver'
  | 'commercial_override'
  | 'purchase_request'
  | 'refund'
  | 'write_off'

export type ApprovalStatus = 'Pending' | 'Approved' | 'Declined'

export type RequiredApprovalLevel = 'Manager' | 'Owner'

export interface ApprovalItem {
  id: string
  type: ApprovalType
  status: ApprovalStatus
  entityId: string
  entityNumber: string
  title: string
  description: string
  /** Stored as Paisa integer. Law 6: concealed for money-blind roles */
  amountPaisa: Paisa | null
  requiredLevel: RequiredApprovalLevel
  submittedBy: {
    id: string
    name: string
    /** null when this session cannot read the person's row. Never guessed. */
    role: SystemRole | null
  }
  submittedAtAd: string
  submittedAtBs: string
  decidedBy?: {
    id: string
    name: string
    role: SystemRole | null
  }
  decidedAtAd?: string
  decidedAtBs?: string
  decisionReason?: string
  linkUrl: string
}

export interface CanApproveResult {
  allowed: boolean
  reason?: string
}

// -----------------------------------------------------------------------------
// Seed & Mock Store
// -----------------------------------------------------------------------------

const SEED_APPROVALS: ApprovalItem[] = [
  {
    id: 'appr-001',
    type: 'damage_charge',
    status: 'Pending',
    entityId: 'DMG-2026-0041',
    entityNumber: 'DMG-2026-0041',
    title: 'Manfrotto 504X Tripod Collar Damage',
    description: 'Centre column locking collar cracked; leg will not hold at full extension. Proposing client repair charge.',
    amountPaisa: rupees(8000), // Rs 8,000 (< 25,000 -> Manager eligible)
    requiredLevel: 'Manager',
    submittedBy: {
      id: 'usr-wh-01',
      name: 'Sagar Maharjan',
      role: 'Warehouse',
    },
    submittedAtAd: '2026-10-28T09:30:00Z',
    submittedAtBs: '2083-07-12',
    linkUrl: '/inventory/damage/DMG-2026-0041',
  },
  {
    id: 'appr-002',
    type: 'damage_charge',
    status: 'Pending',
    entityId: 'DMG-2026-0042',
    entityNumber: 'DMG-2026-0042',
    title: 'RED Komodo X Body Sensor Shatter',
    description: 'Sensor cover shattered and mount flange bent — returned in a bag with no case. Replacement required.',
    amountPaisa: rupees(185000), // Rs 185,000 (>= 25,000 -> Owner only §6.2)
    requiredLevel: 'Owner',
    submittedBy: {
      id: 'usr-coord-01',
      name: 'Sunil Shrestha',
      role: 'Coordinator',
    },
    submittedAtAd: '2026-10-29T11:15:00Z',
    submittedAtBs: '2083-07-13',
    linkUrl: '/inventory/damage/DMG-2026-0042',
  },
  {
    id: 'appr-003',
    type: 'late_fee_waiver',
    status: 'Pending',
    entityId: 'WAIVE-2026-0015',
    entityNumber: 'BK-712-LF',
    title: 'Traffic & Flight Delay Late-Fee Waiver',
    description: 'Client was stuck in landslide on Mugling-Kathmandu highway returning from Pokhara shoot. Waiving 3-hour late fee.',
    amountPaisa: rupees(4500),
    requiredLevel: 'Manager',
    submittedBy: {
      id: 'usr-tech-01',
      name: 'Anish Thapa',
      role: 'Technician',
    },
    submittedAtAd: '2026-10-30T07:45:00Z',
    submittedAtBs: '2083-07-14',
    linkUrl: '/rentals/B-712',
  },
  {
    id: 'appr-004',
    type: 'purchase_request',
    status: 'Pending',
    entityId: 'pr-001',
    entityNumber: 'PR-2026-0012',
    title: 'Sony FX3 Cinema Camera Bodies (x2)',
    description: 'Demand exceeded across 4 commercial shoots in Shrawan. Sub-renting frequently.',
    amountPaisa: rupees(930000), // Rs 930,000 (>= 50,000 -> Owner only PERMISSIONS F-d)
    requiredLevel: 'Owner',
    submittedBy: {
      id: 'usr-coord-02',
      name: 'Sunil Sharma',
      role: 'Coordinator',
    },
    submittedAtAd: '2026-10-27T14:00:00Z',
    submittedAtBs: '2083-07-11',
    linkUrl: '/inventory/purchase-requests',
  },
  {
    id: 'appr-005',
    type: 'commercial_override',
    status: 'Pending',
    entityId: 'co-001',
    entityNumber: 'CO-CL-0089',
    title: 'Credit Limit Extension — Shree Production',
    description: 'Feature film shoot spanning 3 weeks. Requesting credit limit extension to Rs 150,000.',
    amountPaisa: rupees(150000),
    requiredLevel: 'Manager',
    submittedBy: {
      id: 'usr-coord-01',
      name: 'Sunil Shrestha',
      role: 'Coordinator',
    },
    submittedAtAd: '2026-10-29T16:20:00Z',
    submittedAtBs: '2083-07-13',
    linkUrl: '/clients/CL-0089',
  },
  {
    id: 'appr-006',
    type: 'write_off',
    status: 'Pending',
    entityId: 'wo-001',
    entityNumber: 'WO-2026-0003',
    title: 'De-registered Battery Pack Write-Off',
    description: '2x Core SWX batteries swollen beyond safe charging cycle after 450 charges.',
    amountPaisa: rupees(36000), // Rs 36,000 (>= 25,000 -> Owner only §6.2)
    requiredLevel: 'Owner',
    submittedBy: {
      id: 'usr-mgr-01',
      name: 'Pradeep Giri',
      role: 'Manager',
    },
    submittedAtAd: '2026-10-30T08:00:00Z',
    submittedAtBs: '2083-07-14',
    linkUrl: '/inventory',
  },
]

let mockApprovals: ApprovalItem[] = [...SEED_APPROVALS]

export function _resetMockApprovals(initial?: ApprovalItem[]): void {
  mockApprovals = initial ? [...initial] : [...SEED_APPROVALS]
}

export function _getMockApprovals(): ApprovalItem[] {
  return [...mockApprovals]
}

// -----------------------------------------------------------------------------
// Permission & Authorization Rules
// -----------------------------------------------------------------------------

/**
 * Validates whether the given user and role may approve this item.
 * Enforces:
 *   - Law 6: Floor roles (Warehouse, Technician, Driver, Client) have no approval powers.
 *   - PERMISSIONS.md P7: Nobody approves their own submission.
 *   - PERMISSIONS.md §6.2: Owner-only list items (damage/write-off >= 25k, PR >= 50k) require Owner.
 *   - W57: When Babin is away, Manager approves manager-eligible items.
 */
export function canUserApprove(
  item: ApprovalItem,
  role: SystemRole,
  userId: string,
  routing: ManagerApprovalRouting = 'standard',
  activeOwnerCount?: number | null,
): CanApproveResult {
  // 1. Floor roles have no approval permissions
  if (!canViewMoney(role)) {
    return {
      allowed: false,
      reason: 'Floor roles (Warehouse, Technician, Driver) cannot approve management items.',
    }
  }

  // 2. Client role has no internal approvals
  if (role.toLowerCase() === 'client') {
    return {
      allowed: false,
      reason: 'Client accounts cannot access internal approvals.',
    }
  }

  // 3. No self-approval (PERMISSIONS.md P7)
  // RULING 2026-12-25: Allow sole-Owner self-approval for Rs 50,000+ purchase requests
  // only when the authoritative active Owner count is strictly 1 (fail closed otherwise).
  const allowSoleOwnerPurchaseSelfApproval =
    role === 'Owner' &&
    activeOwnerCount === 1 &&
    item.type === 'purchase_request' &&
    item.requiredLevel === 'Owner' &&
    item.amountPaisa !== null &&
    item.amountPaisa >= rupees(50000)
  if (item.submittedBy.id === userId && !allowSoleOwnerPurchaseSelfApproval) {
    return {
      allowed: false,
      reason: 'Self-approval forbidden (P7): You cannot approve your own submission.',
    }
  }

  // 4. Owner can approve everything
  if (role === 'Owner') {
    return { allowed: true }
  }

  // R-22.1 / R-22.8: Single owner routing mode
  if (routing === 'owner_only') {
    return {
      allowed: false,
      reason: 'Manager-level approvals are currently routed directly to the Owner (R-22.1 / R-22.8).',
    }
  }

  // 5. Owner-only threshold checks (PERMISSIONS §6.2)
  if (item.requiredLevel === 'Owner') {
    return {
      allowed: false,
      reason: 'Owner-only approval required (Babin). This item is at or above the authorization threshold.',
    }
  }

  // 6. Damage and purchases follow the database's own rank, so the screen never
  //    offers a decision the database refuses (N-3): Owner and Manager only
  //    (0057 and R-3.4(b) for damage, 0069 for purchases).
  if (item.type === 'damage_charge' || item.type === 'purchase_request') {
    const ranked = item.type === 'damage_charge' ? canApproveDamage(role, 'Manager') : canApprovePurchase(role)
    return ranked
      ? { allowed: true }
      : { allowed: false, reason: `Role '${role}' cannot decide this. Requires Manager or Owner.` }
  }

  // 7. Manager and Admin can approve other Manager-level items (W57)
  if (role === 'Manager' || role === 'Admin') {
    return { allowed: true }
  }

  // 8. Refunds and payment reversals are Owner-only (R-1220.5 / RC-21; handled by step 4 above).
  if (item.type === 'refund') {
    return {
      allowed: false,
      reason: 'Refunds and payment reversals require Owner approval (R-1220.5 / RC-21).',
    }
  }

  return {
    allowed: false,
    reason: `Role '${role}' is not authorized to approve this category. Requires Manager or Owner.`,
  }
}

// -----------------------------------------------------------------------------
// Queries & Data Access
// -----------------------------------------------------------------------------

export interface FetchApprovalsFilters {
  type?: ApprovalType
  status?: ApprovalStatus
  search?: string
}

/** Sample data is for mock mode only. A live read that fails must say so. */
export function isMockApprovals(): boolean {
  return import.meta.env.VITE_DATA_SOURCE === 'mock' || !supabase
}

/** Purchases at or above this figure need the Owner (PERMISSIONS F-d). */
const OWNER_PURCHASE_THRESHOLD: Paisa = rupees(50000)

const LIVE_LIMIT = 200

interface DamageApprovalRow {
  id: string
  description: string
  estimated_cost: number | string | null
  approval_state: string
  created_at: string
  created_by: string
  approved_by: string | null
  approved_at: string | null
  declined_at?: string | null
  declined_by?: string | null
  decline_reason?: string | null
}

interface PurchaseApprovalRow {
  id: string
  pr_no: string
  product_id: string
  quantity: number
  total_estimated_cost: number | string | null
  reason_type: string
  status: string
  requested_by: string
  approved_by: string | null
  rejection_reason: string | null
  created_at: string
  /** 0334 (O-98): absent on a database that predates it. */
  owner_decision_required?: boolean | null
}

const PURCHASE_APPROVAL_COLUMNS =
  'id, pr_no, product_id, quantity, total_estimated_cost, reason_type, status, requested_by, approved_by, rejection_reason, created_at'

const DAMAGE_APPROVAL_COLUMNS =
  'id, description, estimated_cost, approval_state, created_at, created_by, approved_by, approved_at, declined_at, declined_by, decline_reason'
const LEGACY_DAMAGE_APPROVAL_COLUMNS =
  'id, description, estimated_cost, approval_state, created_at, created_by, approved_by, approved_at'

function isMissingDamageDecisionColumns(error: { code?: string; message: string }): boolean {
  const message = error.message.toLowerCase()
  const schemaError =
    error.code === '42703' || error.code === 'PGRST204' || error.code === 'PGRST205' ||
    message.includes('does not exist') || message.includes('schema cache')
  return schemaError && ['declined_at', 'declined_by', 'decline_reason'].some((column) => message.includes(column))
}

type Person = { id: string; name: string; role: SystemRole | null }

async function readPeople(ids: Array<string | null>): Promise<(id: string) => Person> {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))]
  const found = new Map<string, Person>()
  if (wanted.length > 0) {
    const { data, error } = await supabase.from('users').select('id, full_name, primary_role').in('id', wanted)
    if (error) throw new Error(`Could not read who raised these approvals: ${error.message}`)
    for (const row of castRows<{ id: string; full_name: string | null; primary_role: SystemRole }>(data)) {
      found.set(row.id, { id: row.id, name: row.full_name ?? 'Staff', role: row.primary_role })
    }
  }
  return (id) => found.get(id) ?? { id, name: 'Staff', role: null }
}

const asBs = (iso: string): string => {
  const bs = toBs(new Date(iso))
  return bs === null ? '' : formatBs(bs)
}

async function fetchLiveApprovals(): Promise<ApprovalItem[]> {
  // The `_v` views, never the base tables: 0130 closed the cost columns there,
  // so reading them fails for every role (Law 6).
  const [damageResult, purchaseResult] = await Promise.all([
    supabase
      .from('damage_findings_v')
      .select(DAMAGE_APPROVAL_COLUMNS)
      .is('voided_at', null)
      .order('created_at', { ascending: false })
      .limit(LIVE_LIMIT),
    supabase
      .from('purchase_requests_v')
      .select(`${PURCHASE_APPROVAL_COLUMNS}, owner_decision_required`)
      .in('status', ['Submitted', 'Approved', 'Rejected'])
      .order('created_at', { ascending: false })
      .limit(LIVE_LIMIT),
  ])
  let purchaseData: unknown = purchaseResult.data
  let purchaseError = purchaseResult.error
  if (purchaseError && /owner_decision_required/i.test(purchaseError.message)) {
    // Before 0334 the view has no flag; the current price still decides.
    const legacyPurchases = await supabase
      .from('purchase_requests_v')
      .select(PURCHASE_APPROVAL_COLUMNS)
      .in('status', ['Submitted', 'Approved', 'Rejected'])
      .order('created_at', { ascending: false })
      .limit(LIVE_LIMIT)
    purchaseData = legacyPurchases.data
    purchaseError = legacyPurchases.error
  }
  let damageData: unknown = damageResult.data
  let damageError = damageResult.error
  if (damageError && isMissingDamageDecisionColumns(damageError)) {
    // 0303 adds these decision fields to damage_findings_v. Older staging/live
    // schemas can still show pending and approved rows through the prior view.
    const legacyDamage = await supabase
      .from('damage_findings_v')
      .select(LEGACY_DAMAGE_APPROVAL_COLUMNS)
      .is('voided_at', null)
      .order('created_at', { ascending: false })
      .limit(LIVE_LIMIT)
    damageData = legacyDamage.data
    damageError = legacyDamage.error
  }
  if (damageError) throw new Error(`Could not load damage approvals: ${damageError.message}`)
  if (purchaseError) throw new Error(`Could not load purchase approvals: ${purchaseError.message}`)

  const damageRows = castRows<DamageApprovalRow>(damageData)
  const purchaseRows = castRows<PurchaseApprovalRow>(purchaseData)

  const productNames = new Map<string, string>()
  if (purchaseRows.length > 0) {
    const { data, error } = await supabase
      .from('products_v')
      .select('id, name')
      .in('id', [...new Set(purchaseRows.map((r) => r.product_id))])
    if (error) throw new Error(`Could not load the requested products: ${error.message}`)
    for (const row of castRows<{ id: string; name: string }>(data)) productNames.set(row.id, row.name)
  }

  const person = await readPeople([
    ...damageRows.flatMap((r) => [r.created_by, r.approved_by, r.declined_by ?? null]),
    ...purchaseRows.flatMap((r) => [r.requested_by, r.approved_by]),
  ])

  const damageItems = damageRows.map((row): ApprovalItem => {
    const amountPaisa = row.estimated_cost === null ? null : rupees(Number(row.estimated_cost))
    const declinedAt = row.declined_at ?? null
    const declinedBy = row.declined_by ?? null
    const declineReason = row.decline_reason ?? null
    const status: ApprovalStatus =
      row.approval_state === 'Approved' ? 'Approved' : declinedAt !== null ? 'Declined' : 'Pending'
    const decidedBy = status === 'Approved' ? row.approved_by : declinedBy
    const decidedAt = status === 'Approved' ? row.approved_at : declinedAt
    return {
      id: `db-dmg-${row.id}`,
      type: 'damage_charge',
      status,
      entityId: row.id,
      entityNumber: `DMG-${row.id.slice(0, 8)}`,
      title: 'Damage finding charge decision',
      description: row.description,
      amountPaisa,
      // An unknown charge may be any figure, so it needs the Owner (0057).
      requiredLevel: amountPaisa === null ? 'Owner' : approverFor(amountPaisa),
      submittedBy: person(row.created_by),
      submittedAtAd: row.created_at,
      submittedAtBs: asBs(row.created_at),
      ...(decidedBy === null ? {} : { decidedBy: person(decidedBy) }),
      ...(decidedAt === null ? {} : { decidedAtAd: decidedAt, decidedAtBs: asBs(decidedAt) }),
      ...(status === 'Declined' && declineReason !== null ? { decisionReason: declineReason } : {}),
      linkUrl: '/inventory?tab=maintenance',
    }
  })

  const purchaseItems = purchaseRows.map((row): ApprovalItem => {
    const amountPaisa = row.total_estimated_cost === null ? null : rupees(Number(row.total_estimated_cost))
    const status: ApprovalStatus =
      row.status === 'Approved' ? 'Approved' : row.status === 'Rejected' ? 'Declined' : 'Pending'
    return {
      id: `db-pr-${row.id}`,
      type: 'purchase_request',
      status,
      entityId: row.id,
      entityNumber: row.pr_no,
      title: `${productNames.get(row.product_id) ?? 'Product'} (x${row.quantity})`,
      description: `Reason: ${row.reason_type}`,
      amountPaisa,
      // RULING 2026-12-22 (O-98): once priced at the threshold, lowering the price does not move it to a Manager.
      requiredLevel:
        row.owner_decision_required === true || amountPaisa === null || amountPaisa >= OWNER_PURCHASE_THRESHOLD ? 'Owner' : 'Manager',
      submittedBy: person(row.requested_by),
      submittedAtAd: row.created_at,
      submittedAtBs: asBs(row.created_at),
      // The table records who approved, not who rejected; that is in the audit log.
      ...(status === 'Approved' && row.approved_by !== null ? { decidedBy: person(row.approved_by) } : {}),
      ...(row.rejection_reason === null ? {} : { decisionReason: row.rejection_reason }),
      linkUrl: '/inventory/purchase-requests',
    }
  })

  return [...damageItems, ...purchaseItems].sort((a, b) => b.submittedAtAd.localeCompare(a.submittedAtAd))
}

/** Fetches approval items matching filters. Throws when a live read fails. */
export async function fetchApprovals(
  filters?: FetchApprovalsFilters,
): Promise<ApprovalItem[]> {
  let result = isMockApprovals() ? [...mockApprovals] : await fetchLiveApprovals()
  if (filters?.type) {
    result = result.filter((i) => i.type === filters.type)
  }
  if (filters?.status) {
    result = result.filter((i) => i.status === filters.status)
  }
  if (filters?.search) {
    const q = filters.search.toLowerCase()
    result = result.filter(
      (i) =>
        i.title.toLowerCase().includes(q) ||
        i.entityNumber.toLowerCase().includes(q) ||
        i.submittedBy.name.toLowerCase().includes(q),
    )
  }
  return result
}

/** Fetches a single approval item by its ID. */
export async function fetchApprovalItemById(id: string): Promise<ApprovalItem | null> {
  const items = await fetchApprovals()
  return items.find((i) => i.id === id || i.entityNumber === id) ?? null
}

// -----------------------------------------------------------------------------
// Decision Actions
// -----------------------------------------------------------------------------

export interface ApproverIdentity {
  id: string
  name: string
  role: SystemRole
}

export async function fetchActiveOwnerCount(): Promise<number | null> {
  try {
    const { count, error } = await supabase
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('role', 'Owner')
      .eq('is_active', true)
    if (error || typeof count !== 'number') return null
    return count
  } catch {
    return null
  }
}

/** Mock mode only: approves a sample item. Live decisions go through lib/approvals/decideApproval. */
export async function approveApprovalItem(
  id: string,
  approver: ApproverIdentity,
  note?: string,
  activeOwnerCount?: number | null,
): Promise<{ success: boolean; item?: ApprovalItem; error?: string }> {
  const item = mockApprovals.find((i) => i.id === id)
  if (!item) {
    return { success: false, error: 'Approval item not found.' }
  }

  if (item.status !== 'Pending') {
    return { success: false, error: `Item is already in status '${item.status}'.` }
  }

  const check = canUserApprove(item, approver.role, approver.id, 'standard', activeOwnerCount)
  if (!check.allowed) {
    return { success: false, error: check.reason ?? 'Approval not permitted.' }
  }

  const nowAd = new Date().toISOString()
  const updated: ApprovalItem = {
    ...item,
    status: 'Approved',
    decidedBy: approver,
    decidedAtAd: nowAd,
    decidedAtBs: '2083-07-14',
    decisionReason: note || 'Approved by management',
  }

  const idx = mockApprovals.findIndex((i) => i.id === id)
  if (idx >= 0) {
    mockApprovals[idx] = updated
  }

  return { success: true, item: updated }
}

/** Mock mode only: declines a sample item with the mandatory reason check. */
export async function declineApprovalItem(
  id: string,
  approver: ApproverIdentity,
  reason: string,
  activeOwnerCount?: number | null,
): Promise<{ success: boolean; item?: ApprovalItem; error?: string }> {
  const trimmedReason = reason.trim()
  if (trimmedReason.length < 10) {
    return {
      success: false,
      error: 'A mandatory decline reason of at least 10 characters is required.',
    }
  }

  const item = mockApprovals.find((i) => i.id === id)
  if (!item) {
    return { success: false, error: 'Approval item not found.' }
  }

  if (item.status !== 'Pending') {
    return { success: false, error: `Item is already in status '${item.status}'.` }
  }

  const check = canUserApprove(item, approver.role, approver.id, 'standard', activeOwnerCount)
  if (!check.allowed) {
    return { success: false, error: check.reason ?? 'Approval not permitted.' }
  }

  const nowAd = new Date().toISOString()
  const updated: ApprovalItem = {
    ...item,
    status: 'Declined',
    decidedBy: approver,
    decidedAtAd: nowAd,
    decidedAtBs: '2083-07-14',
    decisionReason: trimmedReason,
  }

  const idx = mockApprovals.findIndex((i) => i.id === id)
  if (idx >= 0) {
    mockApprovals[idx] = updated
  }

  return { success: true, item: updated }
}

/** Dispatches in-app notification + email to Babin when a new approval is raised (W58, W60). */
export async function notifyBabinOfApproval(
  item: ApprovalItem,
): Promise<void> {
  const amountStr = item.amountPaisa ? ` (Rs ${(item.amountPaisa / 100).toLocaleString()})` : ''
  const title = `Approval required: ${item.title}`
  const body = `${item.submittedBy.name} requested approval for ${item.entityNumber}${amountStr}. Tap to review.`

  // 1. In-app notification to Owner (T5-01)
  await createNotification({
    recipientId: 'babin-owner-uuid',
    type: 'approval_requested',
    title,
    body,
    linkUrl: `/approvals?id=${item.id}`,
    entityType: item.type,
    entityId: item.entityId,
  })

  // 2. Email alert to Babin from no-reply@babinrentals.com (W58, W80, T5-03)
  await sendEmail({
    templateId: 'custom',
    recipientEmail: 'babin@babinrentals.com',
    entityType: item.type,
    entityId: item.entityId,
  })
}
