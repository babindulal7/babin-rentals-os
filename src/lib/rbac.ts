/**
 * RBAC Engine — Law 6 & Law 11
 *
 * Implements capability checks for the business 9 (Manager reopened 9 Aug
 * 2026 by Hover Intel System v2.1 — see the SystemRole doc comment):
 *   - Owner
 *   - Admin        (was also "the Ops Manager" until 9 Aug; now its own seat)
 *   - Manager      (grants mirror Admin everywhere unless a spec says otherwise)
 *   - Coordinator  (bookings, clients, takes the advance)
 *   - Warehouse    (STRICT ZERO-MONEY VISIBILITY)
 *   - Technician   (AC/prep — shares return triage; money-blind)
 *   - Accounts
 *   - Driver       (trips and delivery legs; money-blind)
 *   - Client       (EXTERNAL — portal only, never a staff surface)
 *
 * Every rule below mirrors a function in migration 0014/0018, so a capability
 * can never be granted in the UI and denied by RLS, or the reverse.
 *
 * Rule: Forbidden items are ABSENT from UI / Data, not merely disabled.
 */

import type { SystemRole } from '../types/database'

export type Role = SystemRole
export type { SystemRole }

export interface UserSession {
  id: string
  fullName: string
  email: string
  role: SystemRole
  branchId: string
  warehouseId: string | null
}

/** Law 6: Warehouse sees zero financial numbers anywhere in the application */
export function canViewMoney(role: SystemRole): boolean {
  return !MONEY_BLIND.has(role)
}

/**
 * Law 6, widened from Warehouse to the whole floor. A technician holding a
 * tablet in front of a client and a driver at the door are in the same position
 * the rule was written for. Mirrors `auth_can_view_money()` in 0014.
 */
const MONEY_BLIND: ReadonlySet<SystemRole> = new Set<SystemRole>([
  'Warehouse',
  'Technician',
  'Driver',
  'Client',
])

/** Client is external. Guard every staff surface with this. */
export function isStaff(role: SystemRole): boolean {
  return role !== 'Client'
}

/**
 * Role task group classification for role-specific home screens (W61, W79).
 */
export function getRoleTaskDesk(role: SystemRole): 'floor' | 'desk' | 'finance' | 'management' | 'executive' | 'driver' | 'client' {
  switch (role) {
    case 'Warehouse':
    case 'Technician':
      return 'floor'
    case 'Coordinator':
      return 'desk'
    case 'Accounts':
      return 'finance'
    case 'Manager':
      return 'management'
    case 'Owner':
      return 'executive'
    case 'Admin':
      return 'management'
    case 'Driver':
      return 'driver'
    case 'Client':
      return 'client'
  }
}

/**
 * W61: Primary home route for each role.
 * - Warehouse, Technician, Coordinator, Accounts, Manager, Owner, Admin: /today (tailored cockpit)
 * - Driver: /operations
 * - Client: /clients
 */
export function getRoleHomeRoute(role?: SystemRole): string {
  if (!role) return '/login'
  if (role === 'Client') return '/rentals'
  if (role === 'Driver') return '/operations'
  return '/today'
}

/**
 * The booking desk and the floor: every role the database lets write a booking,
 * its lines, its client, or a stage transition.
 *
 * Read off the live project on 15 Aug 2026, where four separate policies carry
 * this identical array — `bookings_insert`, `booking_lines_all`,
 * `clients_insert` and `booking_stage_transitions_insert`. It is named once here
 * for the same reason `MONEY_BLIND` is: a set repeated at four call sites drifts
 * at one of them.
 *
 * Note who is NOT in it — **Technician**, who `canPerformOperations` does admit.
 * The two sets are genuinely different jobs: a technician may pack and reset the
 * gear on a booking they cannot create or commit.
 */
const BOOKING_DESK: ReadonlySet<SystemRole> = new Set<SystemRole>([
  'Owner',
  'Admin',
  'Manager',
  'Coordinator',
  'Warehouse',
])

/**
 * The floor. `BOOKING_DESK` minus Coordinator, plus Technician per Ruling D3 (26 Oct 2026).
 *
 * Mirrors the live write policy shared by `operation_sessions`, `session_line_movements`,
 * `packing_lines`, `handover_lines`, `return_lines`, `signatures`, `cleaning_queue_entries`,
 * `maintenance_records` and `evidence_files` (updated in migration 0180):
 * Owner, Admin, Manager, Warehouse, Technician. Coordinator is absent — taking a
 * booking is desk work, moving the gear is not.
 */
const FLOOR: ReadonlySet<SystemRole> = new Set<SystemRole>(['Owner', 'Admin', 'Manager', 'Warehouse', 'Technician'])

/**
 * Back office. Mirrors `client_merges_all` and `suppliers_all` (live, 16 Aug
 * 2026): Owner, Admin, Manager. Narrower than the desk because these acts are
 * irreversible or contractual.
 */
const BACK_OFFICE: ReadonlySet<SystemRole> = new Set<SystemRole>(['Owner', 'Admin', 'Manager'])

/**
 * Check if role can confirm a rental — the Quote → Booked commitment.
 *
 * **Ruled 15 Aug 2026 by mirroring the database**, closing PLAN.md §4.20. This
 * was the last of four capabilities that `actions/core.ts:checkCapability` did
 * not resolve, which the dispatcher read as a denial for *every* role, Owner
 * included: Confirm Rental was permission-denied rather than unbuilt, with a
 * real body behind it.
 *
 * The role set is not invented here. `confirmRental` writes exactly one row, to
 * `booking_stage_transitions`, and that table's INSERT policy (live, 15 Aug)
 * already states who may:
 *
 *     with check (
 *       auth_user_role() = any (array['Owner','Admin','Manager','Coordinator','Warehouse'])
 *       and actor_id = nullif(current_setting('app.current_user_id', true), '')::uuid
 *     )
 *
 * `confirmRental.ts`'s own header argued this exact set and refused to borrow
 * `operations.perform` for it, because that one admits Technician and excludes
 * Coordinator — the booking desk, the seat whose job this is.
 *
 * ⚠ The policy's second clause — the actor must BE the session — is not mirrored
 * here and deliberately so. This function answers "may this role", a question
 * about rank; identity is enforced at the row by RLS, where it cannot be talked
 * past. `lib/bookingTransition` passes `ctx.userId` as `actor_id`.
 *
 * No offline degradation: a stage move is not a money action, and
 * `confirmRental.execute` already refuses offline outright with its own reason
 * (a queued transition is checked against the stage at drain time, which may be
 * hours later). Adding a second, quieter offline rule here would duplicate that.
 */
export function canConfirmRental(role: SystemRole): boolean {
  return BOOKING_DESK.has(role)
}

/**
 * Check if role can create a client.
 *
 * **Ruled 15 Aug 2026 by mirroring the database**, closing PLAN.md §4.20.
 * `createClient` inserts into `clients`, whose live INSERT policy is
 * `clients_insert`: Owner, Admin, Manager, Coordinator, Warehouse. Coordinator
 * is in it because taking a walk-in's details is the booking desk's work.
 */
export function canCreateClient(role: SystemRole): boolean {
  return BOOKING_DESK.has(role)
}

/**
 * Check if role can block a client.
 *
 * **Ruled 15 Aug 2026 by mirroring the database**, closing PLAN.md §4.20.
 * Narrower than `canCreateClient` — Owner, Admin, Manager — and the database
 * draws that line itself. `client_flags_insert` (live) splits on the flag:
 *
 *     ((flag_type =  'Blocked' and auth_user_role() = any (array['Owner','Admin','Manager']))
 *   or (flag_type <> 'Blocked' and auth_user_role() = any (array['Owner','Admin','Manager','Coordinator','Warehouse'])))
 *
 * So Coordinator and Warehouse may raise any other flag on a client and may not
 * raise this one. `blockClient` writes `flag_type = 'Blocked'`, so it takes the
 * narrow branch. A capability named for the general act of flagging would be
 * wrong here; this one is named for the block specifically.
 */
export function canBlockClient(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager'
}

/**
 * R-22.1 / R-22.8: Manager-level approval routing mode.
 * - 'standard': Manager, Admin, and Owner can decide Manager-level approvals.
 * - 'owner_only': Routes all Manager-level approvals directly to the Owner seat.
 */
export type ManagerApprovalRouting = 'standard' | 'owner_only'

/**
 * Check if role may decide a Manager-level approval.
 * Covers four approval categories (R-22.8 / O-33):
 *   1. Damage findings below Rs 25,000 (today decided by a Manager).
 *   2. Late-fee waivers (today decided by a Manager or Owner).
 *   3. Extension availability clashes (T3-29, "the Manager decides").
 *   4. The unified approvals inbox (T5-10).
 *
 * When routing is 'owner_only' (R-22.1), only Owner may decide; Manager and Admin are excluded.
 */
export function canDecideManagerApproval(role: SystemRole, routing: ManagerApprovalRouting = 'standard'): boolean {
  if (routing === 'owner_only') {
    return role === 'Owner'
  }
  return role === 'Owner' || role === 'Admin' || role === 'Manager'
}

/**
 * Check if role may decide an extension clash (Owner · Admin · Manager only).
 * Mirrors gate.extend.clash (0241, T3-29, B41, B42). Coordinator and floor roles
 * cannot decide or override alone.
 *
 * When routing is 'owner_only' (R-22.1 / R-22.8), strictly routes to Owner.
 */
export function canDecideExtensionClash(role: SystemRole, routing: ManagerApprovalRouting = 'standard'): boolean {
  return canDecideManagerApproval(role, routing)
}

/**
 * Check if role may resolve an at-risk booking (Owner · Admin · Manager · Coordinator).
 * Mirrors gate.pack.at_risk resolution (0241, T3-29).
 */
export function canResolveAtRisk(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Coordinator'
}

/**
 * Check if role can put a client on a membership plan, or move them to another.
 *
 * RULING 2026-10-22, by mirroring the database like the two rules above.
 * `changeMembership` writes `client_memberships`, whose policy
 * `client_memberships_all` (0037) admits Owner, Admin, Manager and Coordinator,
 * and PERMISSIONS C5 says the same ("create and edit clients incl.
 * membership"). Warehouse and Accounts are NOT in it (A5: "no membership
 * edits"), which is why this is not `client.update`: that capability is
 * `canWriteBookingDesk`, whose set admits Warehouse (the walk-in desk).
 * `change_client_membership` (0174) repeats this list because SECURITY DEFINER
 * bypasses RLS — the two must change together, and never widen.
 */
export function canChangeMembership(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Coordinator'
}

/**
 * Desk staff change confirmed booking (T3-18, W88).
 * Admits Owner, Admin, Manager, Coordinator (C+).
 * Warehouse and floor roles are excluded because changing prices, discounts, and line rates violates Law 6.
 */
export function canChangeBooking(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Coordinator'
}

/**
 * Check if role can add, edit, or remove tags on bookings.
 * Owner, Admin, Manager, Coordinator (Booking desk roles). Floor roles and Client are read-only.
 *
 * Mirrors `set_booking_tags` RPC (0228, T3-25, B16, B55).
 */
export function canSetBookingTags(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Coordinator'
}

/**
 * Check if role can manage membership plans (create, edit, retire, reactivate).
 * Owner, Admin, Manager only. Coordinator is read-only (T8-02, Law 3).
 *
 * Mirrors `save_membership_plan` and `retire_membership_plan` RPCs (0196).
 */
export function canManageMembershipPlans(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager'
}

/**
 * Check if role can create a bundle.
 *
 * **Ruled 15 Aug 2026 by mirroring the database**, closing the fourth gap —
 * `inventory.create` — which PLAN.md §4.20 did not name and no document had
 * logged before 15 Aug.
 *
 * `createBundle` writes two tables and their policies disagree:
 *
 *   - `bundles_manage`    — Owner, Admin, Manager
 *   - `bundle_items_all`  — Owner, Admin, Manager, **Warehouse**
 *
 * The intersection is what the action can actually complete, so it is what this
 * returns. Warehouse may add items to a bundle that exists and may not create
 * one; granting `inventory.create` to Warehouse would pass this check and then
 * fail at the first insert, which is the failure shape Law 6's UI rule exists to
 * prevent — forbidden is absent, not attempted and refused.
 */
export function canCreateBundle(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager'
}

/**
 * Check if role can **edit** a bundle that already exists.
 *
 * Same role set as `canCreateBundle`, and named separately anyway — because it
 * is a different act on the same two tables, and the file's convention is to
 * name a capability for the act rather than for the role set that happens to
 * answer it today (see `canBlockClient`, which is narrower than "flagging" for
 * exactly this reason). If `bundles_manage` is ever narrowed for edits without
 * being narrowed for creates, this is the line that changes.
 *
 * The derivation is unchanged, re-read from the live project 8 Sep 2026:
 *
 *   - `bundles_manage`    — Owner, Admin, Manager        (0035:61-65, `for all`)
 *   - `bundle_items_all`  — Owner, Admin, Manager, **Warehouse** (0033:84-88)
 *
 * `updateBundle` writes both, so the intersection is what it can complete.
 * Warehouse may change the items of a bundle and may not rename or re-rate one;
 * granting it here would pass the dispatcher and fail at the `bundles` UPDATE,
 * which is the shape "forbidden is absent, not attempted and refused" exists to
 * prevent.
 */
// RULING 2026-09-08 (R-34): `inventory.update` is named for the act, not the role set;
// revert = point `case 'inventory.update'` at `canCreateBundle` and delete this function.
export function canUpdateBundle(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager'
}

/**
 * Check if role can set a product model's **preventive-service plan** — the
 * three intervals and the grace window R-28 puts on `products`.
 *
 * Owner · Admin · Manager, from `PERMISSIONS.md` §4.3
 * (`inventory.edit_service_plan`), which is itself the `products_update` policy
 * read off the project. Deliberately NOT the wider set that may *record a meter
 * reading* (`inventory.record_meter`: M+ · Warehouse · Technician): reading a
 * meter at Return is floor work, and deciding how often a model is serviced is
 * a fleet policy that costs money and takes gear off the shelf.
 *
 * A separate predicate from `canUpdateBundle` although the three roles are the
 * same today: they are the same by coincidence of two different policies, and
 * one function serving both would silently move this the day either moves.
 */
// RULING 2026-09-08 (R-28): the service plan lives on the model, and Owner/Admin/Manager set it;
// revert = point `case 'inventory.edit_service_plan'` at `canUpdateBundle` and delete this.
export function canEditServicePlan(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager'
}

// RULING 2026-12-23 (R-1223.6, O-111): clearing a failed equipment check is Owner, Admin or Manager, as clear_failed_equipment_check (0366);
// revert = remove this function, its case in core.ts and the button in AssetDetail.
export function canClearFailedCheck(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager'
}

/**
 * T2-17 — editable per-unit identity and shelf coordinates.
 * Mirrors product_units_update (0018): Owner, Admin, Manager, Warehouse.
 * Technician may inspect condition at intake, but may not edit identity/location.
 * This predicate gates the UI only; database RLS remains authoritative.
 */
export function canEditUnitIdentity(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Warehouse'
}

/** RULING 2026-09-29: product-wide bulk stock corrections require Manager+. */
export function canAdjustStock(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager'
}

/* ────────────────────────────────────────────────────────────────────────────
 * The remaining capability rules — ruled 16 Aug 2026, same method as the four
 * above. Derivation table: `CAPABILITY_MAPPING_2026-08-16.md` §4.
 *
 * One predicate per **role set**, not per capability. Twenty-one near-identical
 * functions would hide the fact that four rules do all the work, and each of the
 * four is a table's policy rather than a product opinion.
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Booking-desk writes: `bookings`, `booking_lines`, `clients`,
 * `inventory_reservations`, `document_registry`.
 *
 * Mirrors `bookings_insert` / `booking_lines_all` / `clients_update` (live,
 * 16 Aug 2026) — the same array `BOOKING_DESK` was named for.
 *
 * Covers `rental.create`, `rental.draft`, `rental.extend`,
 * `client.update`, `inventory.reserve`, `document.create` and
 * `subrental.create`. The last has no table of its own: a sub-rental is a
 * `booking_lines` row with `line_type = 'Sub-rental'`, carrying `supplier_id`,
 * `supplier_cost` and `markup_amount`, so it mirrors `booking_lines_all`.
 * Creating a **supplier** is a different act on `suppliers`, which is
 * `canWriteBackOffice` — a sub-rental flow that creates suppliers inline needs
 * both.
 */
export function canWriteBookingDesk(role: SystemRole): boolean {
  return BOOKING_DESK.has(role)
}

/**
 * `rental.cancel`. RULING 2026-12-23 (R-1223.1): floor staff may cancel an approved booking.
 *
 * Mirrors the roles `cancel_booking` admits (20261223150000). The function also decides the stage and the branch: the
 * desk cancels a quote or a booking, Warehouse and Technician only a booking at Booked in their own branch, and from
 * Packed on only Manager and above. Revert = `canWriteBookingDesk(role)`.
 */
export function canCancelRental(role: SystemRole): boolean {
  return BOOKING_DESK.has(role) || role === 'Technician'
}

/**
 * Floor writes: `operation_sessions`, `stock_audits`, `stock_transfers`,
 * `maintenance_records`, `evidence_files`. Mirrors `operation_sessions_all`.
 *
 * Covers `rental.pickup`, `rental.return`, `inventory.pack`, `inventory.ready`,
 * `inventory.audit`, `inventory.transfer`, `maintenance.create`,
 * and `evidence.review`.
 */
export function canWriteFloor(role: SystemRole): boolean {
  return FLOOR.has(role)
}

/**
 * Closing / completing a maintenance job (Ruling D4, 26 Oct 2026, T2-06).
 * Admits Technician or Manager+ (Owner, Admin, Manager, Technician).
 * Warehouse can create maintenance jobs (W8) but cannot clear them.
 */
export function canCompleteMaintenance(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Technician'
}

/**
 * Irreversible client-record acts. Mirrors `client_merges_all`.
 *
 * Deliberately narrower than `canWriteBookingDesk`: both touch clients, but
 * `client_merges_all` is Owner/Admin/Manager while `clients_update` is the desk
 * five. Merging cannot be undone in the way editing can, and the database
 * already draws that line — this only repeats it.
 */
export function canMergeClients(role: SystemRole): boolean {
  return BACK_OFFICE.has(role)
}

/**
 * Shared-triage surfaces: `cases`, `crew_assignments`, `purchase_requests`
 * (raising, editing, submitting, cancelling, and post-approval legwork).
 * Mirrors `auth_is_staff()` — every staff role, Client excluded.
 *
 * `purchase.approve` no longer lives here. It did until 23 Aug 2026, when
 * migration 0064 (`purchase_requests_approval_rank`, RESTRICTIVE) went live on
 * the project and the verb moved to `canApprovePurchase` below, per the
 * mirror rule this file works by. 0064 deliberately left everything else on
 * `purchase_requests_all` = `auth_is_staff()`, which is what this predicate
 * continues to mirror for the non-deciding verbs. History: PLAN.md §4.29.
 */
export function canWriteSharedTriage(role: SystemRole): boolean {
  return isStaff(role)
}

/**
 * Deciding a purchase request — landing it on Approved or Rejected.
 *
 * Mirrors `purchase_requests_approval_rank` (0069, applied 25 Aug 2026): a
 * RESTRICTIVE UPDATE policy gating any update whose RESULTING row is Approved
 * or Rejected on `auth_can_approve_purchase()` — Owner and Manager only.
 *
 * Rejected is gated alongside Approved because refusing spend is deciding
 * spend, and the enum allows Rejected from Approved — an ungated Reject would
 * let a lower tier revoke an owner's decision.
 *
 * ## Why narrower than the money-visibility tier
 *
 * 0064 (23 Aug 2026) moved this verb off `auth_is_staff()` onto
 * `auth_is_finance_or_admin()` — Owner, Admin, Manager, Coordinator, Accounts
 * — closing the real incoherence of a Driver authorising spend it is forbidden
 * by Law 6 from even reading. 0069 narrows it again: seeing a cost and being
 * allowed to commit the business to it are different powers. Admin,
 * Coordinator and Accounts keep every non-deciding verb — raising, editing,
 * submitting, cancelling, and the Ordered/Received procurement legwork after a
 * decision — through `purchase_requests_all`, which 0069 does not touch.
 */
/**
 * RULING 2026-12-25 (DEC-UAT2-4): Manager approves < NPR 50,000 (5,000,000 paisa);
 * Owner approves >= NPR 50,000 (and any NULL/unknown amount); Admin and all other
 * roles are unauthorized.
 */
export const PURCHASE_OWNER_THRESHOLD_RUPEES = 50_000

export function canApprovePurchase(role: SystemRole, amountRupees?: number | null): boolean {
  if (role === 'Owner') return true
  if (role === 'Manager') {
    if (amountRupees === undefined) return true
    return amountRupees !== null && Number.isFinite(amountRupees) && amountRupees < PURCHASE_OWNER_THRESHOLD_RUPEES
  }
  return false
}

/**
 * Check if user can approve a given discount percentage.
 *
 * ⚠ **`percent < 0` is refused, and this used to grant it to everyone.** The
 * guard read `if (percent <= 0) return true`, which sits *above* every role
 * check — so `canApproveDiscount('Client', -5)` returned **true**, as did the
 * offline-adjacent path for any role. Fixed 16 Aug 2026 (`R3-1`, PLAN.md §4.35).
 *
 * Zero still needs no approval — there is nothing to approve. A NEGATIVE percent
 * is not a small discount, it is a **price increase**, and nothing in this
 * product may raise a price through the discount path. This is not a new rule:
 * `lib/discount.ts:validateDiscount` already rejects it and so does the database
 * (`booking_discounts_hard_cap`, `0002_bookings.sql`). This function and
 * `money.ts:discountGate` were the two that disagreed.
 */
export function canApproveDiscount(_role: SystemRole, percent: number, _isOnline: boolean = true): boolean {
  /* The gate is GONE — D3 (30 Aug), Babin's final word 31 Aug: "don't put any
     gate on discount." No approval exists, so nothing is ever blocked on an
     approver, a role tier, the old 25% cap, or being offline. The function
     survives (absent-not-disabled applies to UI, not to engine exports with
     six call sites) and now answers the only questions left — arithmetic
     validity, keeping the R3-1 hole closed: */
  if (!Number.isFinite(percent)) return false
  if (percent < 0) return false // a negative discount is a price rise, not approvable-because-not-a-discount
  if (percent > 100) return false // a >100% discount is a negative price
  return true
}

/** Check if role can void an invoice */
export function canVoidInvoice(role: SystemRole, isOnline: boolean = true): boolean {
  if (!isOnline) return false // Money action blocked offline
  // RULING 2026-11-01 (R-3): Owner · Admin · Manager · Accounts — Babin: "1 yes". This is R-05 /
  // PERMISSIONS `invoice.void` and exactly the database gate `auth_is_finance_or_admin()`. Coordinator
  // is excluded (PERMISSIONS C6: cannot void). Commit 68485549 had added Coordinator; that is undone.
  // Revert = `role === 'Owner' || role === 'Accounts'` (and the three test files named in R-3).
  return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Accounts'
}

/**
 * Create, issue or close against an invoice — **R-05, R-08 and SPEC-P0-1 §3.1.**
 *
 * Owner · Admin · Manager · Accounts.
 *
 * ⚠ This one is **ruled, not mirrored**, and that is a deliberate departure
 * from §4.20's usual method. `RULINGS-2026-09-04.md` is binding and outranks
 * PLAN.md (R-00), and R-05 names this set outright. The live policy on 4 Sep
 * said something different:
 *
 *   R-05 / SPEC-P0-1 §3.1   Owner, Admin, Manager, Accounts     (ruled)
 *   invoices_insert         Owner, Admin, Manager, Coordinator  (live, 4 Sep)
 *   invoices_update         Owner, Admin, Manager, Coordinator  (live, 4 Sep)
 *
 * Accounts — the role the ruling names — was absent from the database, and
 * Coordinator, which the ruling does not name, was present. §4.20 is explicit
 * about the order when the two disagree: **change the POLICY first, then the
 * predicate.** `0086_invoice_write_rights_and_draft_without_number.sql` is that
 * change, and this function is written to match it. The migration is drafted and
 * NOT applied, so until it lands an Accounts user is offered a control Postgres
 * still refuses — which is why the two must ship together.
 *
 * ⚠ **Not `canVoidInvoice`**, which `Finance.tsx:492` was borrowing to gate the
 * Issue control. No 4 Sep ruling restates who may void, so per R-00 (silence is
 * not supersession) `canVoidInvoice` keeps its older Owner/Accounts position and
 * is left alone here. Its disagreement with the policy set is the remaining half
 * of AUTHSEC-01 and needs a ruling, not a refactor.
 *
 * Offline: refused, like every other money action in this file. An invoice
 * number comes from `next_document_number('invoice')` at issue (R-15), which is
 * a server round trip by definition — there is nothing to queue.
 */
export function canIssueInvoice(role: SystemRole, isOnline: boolean = true): boolean {
  if (!isOnline) return false // Money action blocked offline
  return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Accounts'
}

/**
 * Confirm a Close — **R-08**, which names the same set as R-05:
 * Owner · Admin · Manager · Accounts.
 *
 * Ruled rather than mirrored, and the distinction matters here. `closeRental`
 * writes a `booking_stage_transitions` row, whose live INSERT policy is the desk
 * five (Owner, Admin, Manager, Coordinator, **Warehouse**) — so the §4.20 mirror
 * would hand Close to Warehouse. R-08 does not, and R-07 explains why: the close
 * gate is a hard block on money (outstanding 0, deposit resolved), so closing is
 * a finance act that happens to be recorded as a stage move.
 *
 * The gates themselves are not enforced here. `lib/workflow.closeGates` refuses
 * a booking with anything outstanding whoever asks, and this only decides who
 * may confirm once they pass.
 *
 * ⚠ The policy is wider than this predicate, which is the safe direction (the UI
 * grants less than the database, never more) but still a divergence: Warehouse
 * can insert a Closed transition by direct PostgREST call. That is compounded by
 * P1-11 — `bookings.stage` and `closed_at` are directly writable because 0021's
 * column revoke never took. Narrowing the policy to R-08 belongs with that fix.
 */
export function canCloseRental(role: SystemRole, isOnline: boolean = true): boolean {
  if (!isOnline) return false // Reads live money to evaluate the gates
  return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Accounts'
}

// RULING 2026-10-16: corrections before handover and terminal archive are M+, online.
export function canManageRentalLifecycle(role: SystemRole, isOnline = true): boolean {
  return isOnline && (role === 'Owner' || role === 'Admin' || role === 'Manager')
}

export type OperationName = 'pack' | 'handover' | 'return' | 'reset'

/**
 * **Per-operation grants (Booqable adoption spec P0-B, 17 Oct 2026).**
 *
 * Booqable ships a single coarse `canPerformOperations`-shaped permission: one
 * grant covers *every* operational action, so its model cannot express "may
 * pack and reset but not hand over". Babin's four global operations
 * (Packing, Handover, Return & Inspection, Cleaning & Reset) are the natural
 * authorisation boundary, so each is its own grant, checked server-side per
 * request — not a page-level check.
 *
 * These four are the **frontend half** of that boundary: a UI control for an
 * operation the caller's role may not perform is absent, not disabled (Law 6's
 * absent-not-disabled rule). They are deliberately finer than
 * `canPerformOperations`, which stays as the coarse "may touch operations at
 * all" gate; a role that passes `canPerformOperations` may still fail one of
 * these, and a role that fails `canPerformOperations` fails all four.
 *
 * Role matrix (ruled 17 Oct 2026 by mirroring the existing floor / technician
 * split already in this file):
 *   - **Pack** (preparation, `canWriteFloor` + Technician) — gear prep is floor
 *     work and technicians do it.
 *   - **Handover** (client-facing handoff) — floor only. Giving gear to a
 *     client is not prep work, so Technician is excluded even though
 *     `canPerformOperations` admits them.
 *   - **Return** (receiving + triage) — floor + Technician. Technicians share
 *     return triage per the `canPerformOperations` comment.
 *   - **Reset** (QC / cleaning) — floor + Technician. Reset absorbs Cleaning,
 *     which is floor work technicians perform.
 *
 * ⚠ **Location scoping is now expressed — in the database (0171, RULING
 * 2026-10-23).** The session carries `branchId`/`warehouseId` (see
 * `UserSession`), and migration 0171's `operations_grants` table +
 * `auth_may_perform_operation()` narrow the four grants per branch, enforced
 * fail-closed inside `apply_booking_stage_transition()` and asked early by
 * `runFloorVerb` step 1b (`assert_operation_branch_grant`) — Reset's only
 * branch gate. These functions still answer "may this role"; "may this role
 * at this site" is the DB's, and an empty grants table keeps this file's
 * matrix exactly as it was (narrowing-only).
 *
 * Offline: all four are pure role checks and do not depend on connectivity,
 * matching `canPerformOperations` (the floor works offline). Money gates are
 * separate and stay online.
 */
/** Check if role can manage operations sessions (pack, handover, return, reset) */
export function canPerformOperations(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Warehouse' || role === 'Technician'
}

export function canPack(role: SystemRole): boolean {
  return canPerformOperations(role) // prep is floor + technician work (D3)
}

export function canHandover(role: SystemRole): boolean {
  return canPerformOperations(role) // client-facing handoff admits Technician (D3, 26 Oct 2026)
}

/**
 * Gate 1 override (receiver unverified) permission check (D2, T2-04, PERMISSIONS §6.1).
 * Any staff member allowed to hand over may override gate 1 with an audited reason of >= 10 characters.
 */
export function canOverrideReceiverVerification(role: SystemRole): boolean {
  return canHandover(role)
}

export function canReturn(role: SystemRole): boolean {
  return canPerformOperations(role) // receiving + triage is floor + technician work
}

/**
 * RULING 2026-10-26 (D1, Task T2-03, migration 0181):
 * Collateral documents (ID cards held in lieu of cash deposit) may be received
 * or returned by any staff member capable of handover or desk operations
 * (Owner, Admin, Manager, Coordinator, Warehouse, Technician).
 */
export function canManageCollateral(role: SystemRole): boolean {
  return canPerformOperations(role) || canWriteBookingDesk(role)
}

/**
 * Record or update client identity documents and authorized collectors (T2-12, W28, W34, W50).
 * Handover staff, warehouse, technicians and booking desk staff can capture client ID / collectors on the spot.
 */
export function canManageClientCollectors(role: SystemRole): boolean {
  return canPerformOperations(role) || canWriteBookingDesk(role)
}

/**
 * Record a client's government ID document (W50, W51). RULING 2026-12-19 (R-1219.11, O-72):
 * the booking desk and Manager and above only. Warehouse sees no ID documents (W10), so it
 * and Technician may not record one; the database refuses the same write (0321,
 * client_id_documents_insert / _update). Collectors stay with `canManageClientCollectors`.
 */
export function canRecordClientIdDocument(role: SystemRole | null | undefined): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Coordinator'
}

/**
 * Read a client's ID document: its number, type, evidence and dates. RULING 2026-12-19 (R-1219.16, O-75):
 * Owner, Admin, Manager, Coordinator and Accounts. The floor and drivers read no row (0321 section 2); they learn
 * only whether an ID is on file, through `client_id_on_file()`.
 */
export function canReadClientIdDocument(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Coordinator' || role === 'Accounts'
}

/**
 * ID number and document photo unmasked view (T2-03, T2-12).
 * Strictly Owner, Admin, Manager. Warehouse, Technician, Driver see masked ID numbers.
 */
export function canViewUnmaskedId(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager'
}

export function canReset(role: SystemRole): boolean {
  return canPerformOperations(role) // QC / cleaning is floor + technician work
}

/**
 * T4-03: Attach proof of delivery (evidence photo + recipient signature).
 * Allowed for Manager/Coordinator/Warehouse/Driver at the branch, plus Owner/Admin.
 * Technician is NOT permitted — proof attachment is a custodial completion action.
 */
export function canAttachDeliveryProof(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Coordinator' || role === 'Warehouse' || role === 'Driver'
}

export function canPerformOp(role: SystemRole, op: OperationName): boolean {
  switch (op) {
    case 'pack':
      return canPack(role)
    case 'handover':
      return canHandover(role)
    case 'return':
      return canReturn(role)
    case 'reset':
      return canReset(role)
  }
}

/** Check if role can record payments or security deposits (R-1225.1 / DEC-UAT2-1: 5 roles, matching 0018:50-55) */
export function canRecordPayment(role: SystemRole, isOnline: boolean = true): boolean {
  if (!isOnline) return false // Money action blocked offline
  return (
    role === 'Owner' ||
    role === 'Admin' ||
    role === 'Manager' ||
    role === 'Coordinator' ||
    role === 'Accounts'
  )
}

/**
 * Check if role can release a security deposit.
 * RC-19.5 (22 Dec 2026), R-1220.5 (O-86, ADM-5): an approval type with no approved figure is Owner-only
 * until the owner sets one, and deposit release is one of those types. Owner only. The database enforces
 * the same rule (migration 0333, deposit_release_owner_only). Recording a received deposit is not affected.
 */
export function canReleaseDeposit(role: SystemRole, isOnline: boolean = true): boolean {
  if (!isOnline) return false // Money action blocked offline
  return role === 'Owner'
}

/**
 * Payment reversal execution is Owner-only (R-1220.5 / RC-21), matching the
 * `payment_reversals_insert` RLS policy (0362).
 */
export function canReversePayment(role: SystemRole, isOnline: boolean = true): boolean {
  if (!isOnline) return false
  return role === 'Owner'
}

/**
 * Managers and Admins may request a payment reversal with a mandatory reason
 * via `request_payment_reversal` (0362); execution remains Owner-only.
 */
export function canRequestPaymentReversal(role: SystemRole, isOnline: boolean = true): boolean {
  if (!isOnline) return false
  return role === 'Owner' || role === 'Admin' || role === 'Manager'
}

/**
 * Approve a daily closing — **§4.20's method, mirrored not invented.**
 *
 * The RLS policy on the table this writes is `daily_closings_finance_insert`
 * (0078, applied 1 Sep 2026), whose predicate is `auth_is_finance_or_admin()`:
 *
 *     select auth_user_role() in ('Owner','Admin','Manager','Coordinator','Accounts')
 *
 * — read from `pg_get_functiondef` on the live project the day 0078 landed, not
 * from a migration file. This function is that list and nothing else, so a
 * refusal here and a refusal from Postgres cannot disagree.
 *
 * ⚠ **PLAN.md §4.40(a) is OPEN and this is the wider of the two readings.** The
 * schema also carries `auth_can_approve_late_fee_waiver()` = Owner/Manager, and
 * a closing is arguably that class of act. When Babin rules, change the POLICY
 * first and this function second — in that order, so the database is never the
 * looser of the two.
 *
 * Offline is refused, like every other money write (`canRecordPayment`,
 * `canVoidInvoice`, `canOverrideCreditLimit`): a signed record the database has
 * not confirmed is the one thing a closing must never be.
 */
// RULING 2026-10-18: closing.approve is Owner/Admin/Manager/Accounts — the set 0117's auth_is_finance_or_admin() admits.
export function canApproveDailyClosing(role: SystemRole, isOnline: boolean = true): boolean {
  if (!isOnline) return false
  return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Accounts'
}

/**
 * Check if role can override client credit limits. RULING 2026-12-19 (R-1219.15, O-74): Coordinator and above,
 * so a Coordinator may set a client's approved credit limit (PERMISSIONS C5 and credit.override amended to match).
 * The database has never refused a Coordinator's direct update of approved_credit_limit (0321 and 0322 guard it for
 * the money-blind roles only).
 */
export function canOverrideCreditLimit(role: SystemRole, isOnline: boolean = true): boolean {
  if (!isOnline) return false // Approval action blocked offline
  return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Coordinator'
}

/**
 * Check if role can sign off a damage charge at the level the engine requires.
 *
 * **Ruled 12 Aug 2026: Owner and Manager only.** Previously this rule did not
 * exist here at all — `DamageTab.tsx` computed it inline as
 * `approver === 'Owner' ? role === 'Owner' : role === 'Owner' || role === 'Admin' || role === 'Manager'`,
 * which put a business rule in a page (against Law 1) and quietly granted damage
 * sign-off to **Admin**, a role the ruling excludes.
 *
 * The database does not settle this: RLS on `damage_findings` is a single
 * `auth_is_staff()` policy, and its only relevant CHECK
 * (`damage_findings_approved_needs_approver`) requires an approver be *named*,
 * not that they hold any particular rank. So this is the app's rule to state,
 * and an RLS predicate mirroring it is the natural follow-up.
 *
 * `requiredApprover` comes from `lib/damage`'s `approverFor(chargePaisa)` — the
 * Rs 25,000 banding lives there and is NOT duplicated here. This function
 * answers only "may this role act at that level", which keeps the threshold in
 * one place and the role rule in the other. That split is deliberate: importing
 * the threshold into `rbac` would let a later change to one silently re-rule the
 * other, which is exactly the trap `canOverrideCreditLimit` sets if it is
 * borrowed for this.
 */
export function canApproveDamage(role: SystemRole, requiredApprover: 'Manager' | 'Owner'): boolean {
  if (requiredApprover === 'Owner') return role === 'Owner'
  return role === 'Owner' || role === 'Manager'
}

/**
 * Check if role can approve a late-fee waiver.
 *
 * **Not a new ruling** — `lib/lateFee.ts:26` already states it: "Any staff member
 * may raise a waiver; a Manager or Owner must approve it." This function is that
 * sentence made enforceable. There is deliberately **no threshold**, matching
 * `WAIVER_NEEDS_APPROVER = true`: unlike a discount, every waiver needs an
 * approver regardless of size, because waiving is giving money away and the
 * direction — not the amount — is what makes it an approval.
 *
 * Distinct from `canApproveDiscount`, which is percentage-banded, and from
 * `canApproveDamage`, which bands at Rs 25,000. Three money approvals, three
 * different shapes, each stated where it is ruled.
 *
 * ⚠ This governs the SESSION performing the approval. `LateFeePanel` separately
 * collects `approverName` as free-typed text, and `validateWaiver` checks only
 * that it is non-empty — so a typed name is not an authenticated approver.
 * TODO(decision): whether the typed approver field should be replaced by the
 * session's own identity, or kept as a second countersignature alongside it.
 */
// RULING 2026-12-23: standard routing by default; owner_only routing (explicit 'true') limits waivers to Owner.
export function canApproveLateFeeWaiver(
  role: SystemRole,
  routing: ManagerApprovalRouting = 'standard',
): boolean {
  if (routing === 'owner_only') return role === 'Owner'
  return role === 'Owner' || role === 'Manager'
}

/** Check if role can manage users and system configuration */
// RULING 2026-12-22 (R-1222.20): only the Owner switches actions off (0355); offline is refused.
export function canSwitchPermissions(role: SystemRole, isOnline: boolean = true): boolean {
  return isOnline && role === 'Owner'
}

export function canManageSettings(role: SystemRole): boolean {
  return role === 'Owner'
}

/** RULING 2026-12-25 (DEC-UAT2-5): Only operationalDayStart (B26) and rentalIntelligenceEnabled (R-1219.5) are Admin-writable. */
export const ADMIN_WRITABLE_SETTING_KEYS: ReadonlySet<string> = new Set([
  'operationalDayStart',
  'rentalIntelligenceEnabled',
])

export function canEditSettingKey(role: SystemRole, key: string): boolean {
  if (role === 'Owner') return true
  if (role === 'Admin') return ADMIN_WRITABLE_SETTING_KEYS.has(key)
  return false
}

/**
 * Settings ▸ General (the Business tab's organisation card: name, VAT number,
 * contact numbers, usual times) and Settings ▸ People & Access.
 * Own profile (theme, language, PIN, on Settings ▸ System) is ✅ for every role
 * and is not gated by these.
 *
 * RULING 2026-12-12 R-1212.9 (S-1a, Babin picked 9A): follow the PERMISSIONS §3 grid.
 *  - General: Owner ✅ · Admin ✅ · Manager 👁 · Coordinator 👁 · Accounts 👁;
 *    Warehouse, Technician, Driver and Client ✕.
 *  - People & Access: Owner ✅ · Admin ◐ · Manager 👁; every other role ✕.
 * A missing role is denied (fail closed, B-1).
 * Revert = return the 8 Dec 2026 set (every staff role except Warehouse).
 */
const SETTINGS_GENERAL_ROLES: readonly SystemRole[] = ['Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts']
const SETTINGS_PEOPLE_ROLES: readonly SystemRole[] = ['Owner', 'Admin', 'Manager']

export function canViewSettingsGeneral(role: SystemRole | null | undefined): boolean {
  if (!role) return false
  return SETTINGS_GENERAL_ROLES.includes(role)
}

export function canViewSettingsPeople(role: SystemRole | null | undefined): boolean {
  if (!role) return false
  return SETTINGS_PEOPLE_ROLES.includes(role)
}

// RULING 2026-12-08: R-08.2 closes the branch directory, its CSV, Add Branch and the rail to Warehouse; Client and a missing role are denied too (B-1, PERMISSIONS §3 X).
// RULING 2026-12-12: R-1212.10 (S-1b, Babin picked 10A) closes it to every role the grid marks ✕.
/**
 * Settings ▸ Branches — the branch directory (manager, phone, staff and warehouse
 * counts), its Export CSV, the Add Branch control and the Branch Summary rail.
 * PERMISSIONS §3 "Settings — Branches": Owner ✅ · Admin ✅ · Manager 👁; Coordinator,
 * Warehouse, Technician, Accounts, Driver and Client ✕. A role without the
 * directory reaches Warehouse management from Inventory ▸ More ▸ Warehouses
 * (`/inventory/warehouses`), not from Settings. Revert = return the 8 Dec 2026 set
 * (every staff role except Warehouse).
 */
const BRANCH_DIRECTORY_ROLES: readonly SystemRole[] = ['Owner', 'Admin', 'Manager']

export function canViewBranchDirectory(role: SystemRole | null | undefined): boolean {
  if (!role) return false
  return BRANCH_DIRECTORY_ROLES.includes(role)
}

/**
 * Settings ▸ System ▸ audit surfaces: the "View audit log" action on Settings,
 * Administration ▸ Audit Log, Audit Settings and Activity Log, and Controls & logs
 * ▸ Audit trail. PERMISSIONS §3 "Tools — Admin: Audit Log" is ✕ for Coordinator,
 * Warehouse, Technician, Driver and Client. The database admits Owner · Admin ·
 * Manager only (0018 `audit_events_select` and `audit_settings_select`), and Activity
 * Log reads `audit_events`, so the link follows the database. RULING 2026-12-12
 * R-1212.14 (S-2a, S-2c, Babin picked 14A): Accounts stays out of the audit log, and
 * the grid's Accounts cell is ✕. Same set as `AUDIT_READ_ROLES`
 * (lib/queries/audit.ts), which the audit screen already gates on.
 * 8 Dec 2026: link visibility only; nothing is widened. Revert = return `true` for
 * the role you want back.
 */
export function canViewAuditLogEntry(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager'
}

/**
 * Settings ▸ System ▸ Administration ▸ Backup & Restore. PERMISSIONS §3: Owner ✅,
 * Admin ◐ (AD1), every other role ✕. The database admits Owner · Admin only
 * (0031 `backup_logs_select`). Same set as `BACKUP_READ_ROLES` (lib/queries/backup.ts).
 */
export function canViewBackupRestoreEntry(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin'
}

/**
 * Settings ▸ System ▸ Administration ▸ Numbering Sequences. PERMISSIONS §3: Owner ✅,
 * Admin · Manager · Accounts 👁, every other role ✕ (Coordinator, Warehouse,
 * Technician, Driver, Client). Migration 0033 `number_sequences_select` still lets
 * every staff role read the registry, so this is a UI gate until a migration follows
 * the grid. The gap and its owner question are in OPEN_DECISIONS S-2. Revert = return
 * `true` for the roles removed.
 */
export function canViewNumberingEntry(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Accounts'
}

/**
 * Check if role can manage operations rules (T3-28, B26: operationalDayStart setting).
 * Owner and Admin only. Enforced in Postgres (0237 `set_setting` with GATE:gate.settings.role).
 */
export function canManageOperationsRules(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin'
}

/** RULING 2026-12-19: R-1219.5 (O-75): the Owner and Admin switch the Rental Intelligence pilot on or off, the same two roles as set_setting (B26). R-1218.4 starts it Off. */
export function canSwitchRentalIntelligencePilot(role: string | undefined): boolean {
  return role === 'Owner' || role === 'Admin'
}

/** R-1219.1 and R-1219.4: the pilot is seen by Owner, Admin, Manager and the system role Coordinator. */
export function canViewRentalIntelligencePilot(role: string | undefined): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Coordinator'
}

/** RULING 2026-11-05 C-6: only Owner approves glossary wording; DB 0225 enforces it. */
export function canManageGlossary(role: SystemRole, online = true): boolean {
  return role === 'Owner' && online
}

/**
 * Check if role can manage message and document wording templates (T5-13, B20).
 * Owner and Admin only.
 *
 * Mirrors `save_message_template` and `restore_message_template` RPCs (0225).
 */
export function canManageMessageTemplates(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin'
}

/**
 * Publish a saved view to the whole team (0159 `save_view`). Anyone on staff may keep a private one.
 * RULING 2026-10-07 (D-3 proposal, ⭐): Manager and above. The database enforces the same list.
 */
export function canPublishTeamViews(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager'
}

/**
 * Client phone, email and tax-id in an exported file (Booqable adoption spec G5 — their finance export
 * shipped seven PII columns to anyone). RULING 2026-10-07: Owner · Admin · Manager. Everyone else may still
 * export the directory, without those three columns. Stricter-wins (B-1); a new gate, no existing one moved.
 */
export function canExportClientPii(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager'
}

/**
 * Create a team note — every staff role (not Client).
 * Mirrors the RLS policy on `team_notes` INSERT (migration 0185, `auth_is_staff()`).
 * RULING 2026-11-01 (O-19): Babin — "all staff yes". Was Coordinator and above; widened to match the
 * database, which already allowed every staff member. Revert = restore the four-role comparison.
 */
export function canCreateTeamNote(role: SystemRole): boolean {
  return isStaff(role)
}

/**
 * Read/list team notes — all staff roles (not Client).
 * Mirrors the RLS policy on `team_notes` SELECT (migration 0185).
 */
export function canReadTeamNotes(role: SystemRole): boolean {
  return isStaff(role)
}

/**
 * Acknowledge a team note — all staff roles (not Client).
 * Mirrors the RLS policy on `team_notes` UPDATE for acknowledge (migration 0185).
 */
export function canAcknowledgeTeamNote(role: SystemRole): boolean {
  return isStaff(role)
}

/**
 * Create a delivery zone — Owner, Admin, Manager (T4-07 build note 3, B-1).
 * Mirrors `delivery_zones_insert_manager_plus` (migration 0189, amended 3 Nov 2026).
 * Coordinator was narrowed out: the card's role set is Owner · Admin · Manager.
 */
export function canCreateDeliveryZone(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager'
}

/**
 * Read/list delivery zones — all staff roles (not Client).
 * Mirrors the RLS policy on `delivery_zones` SELECT (migration 0189).
 */
export function canReadDeliveryZones(role: SystemRole): boolean {
  return isStaff(role)
}

/**
 * Update/deactivate a delivery zone — Owner, Admin, Manager (T4-07 build notes 2–3).
 * Mirrors `delivery_zones_update_manager_plus` (migration 0189, amended 3 Nov 2026):
 * INSERT and UPDATE only — there is no DELETE policy, "Deactivate" is terminal (Law 3).
 */
export function canManageDeliveryZones(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager'
}

/**
 * Pin/unpin a team note — all staff roles (not Client).
 * Mirrors pin_team_note RPC (migration 0185).
 */
export function canPinTeamNote(role: SystemRole): boolean {
  return isStaff(role)
}

/**
 * Archive a team note — all staff roles (not Client).
 * Mirrors archive_team_note RPC (migration 0185).
 */
export function canArchiveTeamNote(role: SystemRole): boolean {
  return isStaff(role)
}

/**
 * Resolve/reopen a team note — all staff roles (not Client).
 * Mirrors resolve_team_note RPC (migration 0185).
 */
export function canResolveTeamNote(role: SystemRole): boolean {
  return isStaff(role)
}

/**
 * Create a shift handover — all staff roles (not Client).
 * Mirrors create_shift_handover RPC and shift_handovers INSERT policy (migration 0186).
 */
export function canCreateShiftHandover(role: SystemRole): boolean {
  return isStaff(role)
}

/**
 * Read/list shift handovers — all staff roles (not Client).
 * Mirrors shift_handovers_v SELECT policy (migration 0186).
 */
export function canReadShiftHandovers(role: SystemRole): boolean {
  return isStaff(role)
}

/**
 * Acknowledge a shift handover — all staff roles (not Client).
 * Mirrors acknowledge_shift_handover RPC (migration 0186).
 */
export function canAcknowledgeShiftHandover(role: SystemRole): boolean {
  return isStaff(role)
}

/**
 * Archive a shift handover — all staff roles (not Client).
 * Mirrors archive_shift_handover RPC (migration 0186).
 */
export function canArchiveShiftHandover(role: SystemRole): boolean {
  return isStaff(role)
}

/**
 * Delivery job creation — Owner, Admin, Manager, Coordinator (migration 0165/0187).
 * Mirrors the authorization in `delivery_create_job`.
 */
export function canCreateDeliveryJob(role: SystemRole | null | undefined): boolean {
  if (!role) return false
  return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Coordinator'
}

/**
 * Driver assignment to delivery job — Owner, Admin, Manager, Coordinator (migration 0165/0187).
 * Mirrors the authorization in `delivery_assign_driver`.
 */
export function canAssignDeliveryDriver(role: SystemRole | null | undefined): boolean {
  if (!role) return false
  return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Coordinator'
}

/**
 * Delivery job status transition — Owner, Admin, Manager, Coordinator, Warehouse, Driver (migration 0165/0187).
 * Specific transition rules and assignment checks are enforced inside `delivery_transition_job`.
 */
export function canTransitionDeliveryJob(
  role: SystemRole | null | undefined,
  _fromStatus?: string,
  toStatus?: string
): boolean {
  if (!role) return false
  if (role === 'Client') return false

  if (toStatus === 'Ready') {
    return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Coordinator' || role === 'Warehouse'
  }
  if (toStatus === 'In Transit') {
    return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Coordinator' || role === 'Warehouse' || role === 'Driver'
  }
  if (toStatus === 'Delivered') {
    return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Driver'
  }
  if (toStatus === 'Failed') {
    return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Coordinator' || role === 'Driver'
  }

  return (
    role === 'Owner' ||
    role === 'Admin' ||
    role === 'Manager' ||
    role === 'Coordinator' ||
    role === 'Warehouse' ||
    role === 'Driver'
  )
}

/**
 * Reschedule delivery job — Owner, Admin, Manager, Coordinator (migration 0191, T4-02, Ruling D8).
 * Mirrors the authorization in `delivery_reschedule_job`.
 */
export function canRescheduleDeliveryJob(role: SystemRole | null | undefined): boolean {
  if (!role) return false
  return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Coordinator'
}

/**
 * Set delivery route position (T4-09) — Owner, Admin, Manager, Coordinator, Warehouse.
 * Mirrors `set_delivery_route_position` authorization.
 */
export function canSetDeliveryRoutePosition(role: SystemRole | null | undefined): boolean {
  if (!role) return false
  return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Coordinator' || role === 'Warehouse'
}

/**
 * Set client map pin (T4-09) — Owner, Admin, Manager, Coordinator, Warehouse.
 * Mirrors `set_client_map_pin` authorization.
 */
export function canSetClientMapPin(role: SystemRole | null | undefined): boolean {
  if (!role) return false
  return role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Coordinator' || role === 'Warehouse'
}

/**
 * View day route and generate map links (T4-09) — any staff role.
 * Mirrors `get_day_route` / `generate_google_maps_links` authorization.
 */
export function canViewDayRoute(role: SystemRole | null | undefined): boolean {
  if (!role) return false
  return ['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician', 'Driver', 'Accounts'].includes(role)
}

/**
 * Create own calendar feed token (T4-10) — any staff role.
 * Mirrors `create_calendar_feed_token` authorization.
 */
export function canCreateCalendarFeedToken(role: SystemRole | null | undefined): boolean {
  if (!role) return false
  return ['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician', 'Driver', 'Accounts'].includes(role)
}

/**
 * Revoke calendar feed token (T4-10) — self or Owner/Admin.
 * Mirrors `revoke_calendar_feed_token` authorization.
 */
export function canRevokeCalendarFeedToken(role: SystemRole | null | undefined, targetUserId?: string, currentUserId?: string): boolean {
  if (!role) return false
  // Self-revoke: any staff
  if (targetUserId === currentUserId) {
    return ['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician', 'Driver', 'Accounts'].includes(role)
  }
  // Revoke others: Owner/Admin only
  return role === 'Owner' || role === 'Admin'
}

/**
 * View calendar feed token status (T4-10) — self or Owner/Admin.
 */
export function canViewCalendarFeedTokenStatus(role: SystemRole | null | undefined, targetUserId?: string, currentUserId?: string): boolean {
  if (!role) return false
  if (targetUserId === currentUserId) {
    return ['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician', 'Driver', 'Accounts'].includes(role)
  }
  return role === 'Owner' || role === 'Admin'
}

/**
 * Create a problem report (T4-11) — any staff role.
 * Mirrors the RLS policy on `problem_reports` INSERT — all staff can submit.
 */
export function canCreateProblemReport(role: SystemRole | null | undefined): boolean {
  if (!role) return false
  return role !== 'Client'
}

/**
 * Read problem reports (T4-11) — staff see own, Owner/Admin see all.
 * Mirrors the RLS policy on `problem_reports` SELECT.
 */
export function canReadProblemReports(role: SystemRole | null | undefined): boolean {
  if (!role) return false
  return role !== 'Client'
}

/**
 * Manage problem report status (T4-11) — Owner/Admin only.
 * Mirrors the RPC authorization for `update_problem_report_status`.
 */
export function canManageProblemReports(role: SystemRole | null | undefined): boolean {
  if (!role) return false
  return role === 'Owner' || role === 'Admin'
}

/**
 * Offer campaigns to clients (T5-12, B43, B50, migration 0224).
 * Owner · Admin · Manager only. Floor roles, Coordinator, and Client are denied.
 */
export function canManageOfferCampaigns(role: SystemRole | null | undefined): boolean {
  if (!role) return false
  return role === 'Owner' || role === 'Admin' || role === 'Manager'
}

/**
 * Check if role can import pricing structures.
 * Owner, Admin, Manager — mirrors inventory.create capability.
 */
export function canImportPricingStructures(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager'
}

/**
 * Role Home & Default Task Surface (W61, W79).
 * Every role opens on its own tasks; this path is where the role lands or defaults.
 */
export function getRoleHomePath(role: SystemRole): string {
  return getRoleHomeRoute(role)
}



/**
 * Company-wide financial reports (the Revenue trend first; P&L, cash flow and
 * working capital belong here as each is wired to real data).
 *
 * RULING 2026-10-17 (R17-1): Owner · Admin · Manager · Accounts, mirroring
 * `auth_is_finance_or_admin()` as 0117 last defined it. Coordinator holds
 * booking money (PERMISSIONS §5) but §3.1 C7 names the reports it may read, and
 * these are not among them; stricter wins (B-1). Invoice rows stay readable to
 * Coordinator through RLS. Revert = return `canViewMoney(role)` here.
 */
const FINANCIAL_REPORTS: ReadonlySet<SystemRole> = new Set<SystemRole>(['Owner', 'Admin', 'Manager', 'Accounts'])

export function canViewFinancialReports(role: SystemRole): boolean {
  return FINANCIAL_REPORTS.has(role)
}

/**
 * Check if role can manage pricing structures.
 * Owner, Admin, Manager only. Coordinator is read-only (T8-02, Law 3).
 */
export function canManagePricingStructures(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager'
}

/**
 * Check if role can import bundles.
 * Owner, Admin, Manager — mirrors inventory.create capability.
 */
export function canImportBundles(role: SystemRole): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager'
}

