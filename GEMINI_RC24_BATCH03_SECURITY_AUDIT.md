# GEMINI RC-24 Batch 03 — Independent Security Audit

**Branch:** `gemini/rc24-batch03-security-audit`  
**Worktree:** `C:/Users/use/.gemini/antigravity/worktrees/babin-rentals-os/verify_environment_variables`  
**Base Commit SHA:** `a9ea5a0260de1f33a9dbad667125cc979f72c1a3`  
**Date:** 2026-12-25  
**Scope:** Independent security audit across the 10 RC-24 Batch 03 areas (no unauthorized migration allocations).

---

## 1. Effective RLS Policies
- **Status:** Hardened through `0325_collateral_documents_row_scope.sql`, `0329_backend_security_hardening.sql`, and `0330_os035_owner_only_deposit_release_and_refunds.sql`.
- **Observations:**
  - `purchase_requests` broad `ALL` policy (`0036`) is constrained by `0069` (`purchase_requests_approval_rank` RESTRICTIVE) and `0328_law6_floor_cost_and_id_write_guards.sql` (`trg_floor_purchase_cost_write_guard`).
  - `deposit_movements` and `payment_reversals` are restricted to Owner-only in `0330_os035_owner_only_deposit_release_and_refunds.sql`.

## 2. Inherited Database Privileges
- **Status:** Hardened (`0329_backend_security_hardening.sql`).
- **Observations:**
  - `0329` revokes `TRUNCATE` and direct DML where `SECURITY DEFINER` RPCs own writes (including `qr_tokens` and `calendar_feed` tokens).
  - `0130` + `0328` revoke `purchase_requests.estimated_unit_cost` and `total_estimated_cost` from floor roles.

## 3. SECURITY DEFINER Authorization
- **Status:** Verified pattern; `search_path = public` pinned.
- **Observations:**
  - `auth_manager_approvals_to_owner()` (`0331_manager_approvals_standard_default.sql`) uses `SECURITY DEFINER` with `set search_path = public`.
  - `0328` intentionally keeps `reject_floor_purchase_cost_write` as `SECURITY INVOKER` (not `SECURITY DEFINER`) so `current_user` is preserved and floor roles cannot bypass cost-write guards.

## 4. Cross-Branch Isolation
- **Status:** Enforced in `20261125150654_cancellation_branch_boundary.sql` and `0325_collateral_documents_row_scope.sql`.
- **Observations:**
  - Booking cancellation and collateral document access enforce branch/row-level scoping.

## 5. Financial Authority Bypass
- **Status:** Mitigated; sole-Owner PR #715 exception scoped.
- **Observations:**
  - `0330` restricts `deposit_movements_insert`, `payment_reversals_insert`, and `record_online_payment_refund` to Owner-only.
  - `0331` flips Manager-level approvals below threshold to standard ladder while failing closed to owner-only on invalid stored values.
  - PR #715 (`a9ea5a026`) scopes sole-Owner self-approval strictly to `role === 'Owner' && activeOwnerCount <= 1 && item.type === 'purchase_request' && item.requiredLevel === 'Owner'` (Rs 50,000+ threshold).

## 6. Audit Log Integrity
- **Status:** Trigger-backed + application-logged.
- **Observations:**
  - `0157_audit_triggers_for_trigger_less_tables.sql` attaches `trg_audit_purchase_requests` (`AFTER INSERT OR UPDATE`) on `purchase_requests`.
  - `approvePurchaseRequest.ts` also logs decisions via `logAuditEvent`.

## 7. Storage Access
- **Status:** Scoped by `0325_collateral_documents_row_scope.sql`.
- **Observations:**
  - Collateral document access is row-scoped rather than broad bucket-wide access.

## 8. Client Privacy
- **Status:** Enforced via money-blind role guards (`auth_can_view_money()` / `canViewMoney`) and `client-unsubscribe` Edge Function.
- **Observations:**
  - Floor roles (`Warehouse`, `Technician`, `Driver`) and `Client` are blocked from internal financial figures and approvals.

## 9. Public API Security
- **Status:** CORS and Edge Function surface isolated in `supabase/functions/_shared/cors.ts` and individual functions (`calendar-feed`, `client-unsubscribe`, `pay-init`, `pay-verify`, `rider-link`, `send-email`, `push-send`, `morning-digest`).

## 10. Token Replay and Session Security
- **Status:** Hardened.
- **Observations:**
  - `qr_tokens` is read-only to signed-in users (`0327` / `0329`).
  - Password minimum length set to `8` in `supabase/config.toml` and applied on both staging and live Supabase dashboards (25 Dec 2026).

---

## Reporting Summary (RC-24 §14)
- **Completed:** Independent review of the 10 Batch 03 security areas; `GEMINI_RC24_BATCH03_SECURITY_AUDIT.md` created.
- **Remaining:** Run full `npm run gates` (`check:pglite`, `check:lifecycle`, `check:security`, `vitest`) in a checkout with `node_modules` installed against the frozen RC-24 candidate SHA.
- **Blockers:** `node_modules` is not installed in this worktree (`verify_environment_variables`).
- **Owner decisions required:** None new (PR #715 sole-Owner ruling already recorded in `RULINGS-2026-12-25.md`).
