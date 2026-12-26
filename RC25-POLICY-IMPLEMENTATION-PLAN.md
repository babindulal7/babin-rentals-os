# RC25 — Policy Implementation Plan (For Owner Review, 2026-12-26)

**Status:** PLAN ONLY — submitted for Owner review before modifying any executable code or database migration. Current hosted CI on Draft PR #724 proceeds undisturbed.

## Proposed Sequence & Effort Estimates (Next Free Migration: `0389+`)

### Phase 1 — Trial-Blocking Changes (Before Dec 31 Internal Parallel Trial)
1. **INV-04 — UI Stale-Feed Warning Banner (~0.5 day, no new migration required)**
   - Call existing `supabase.rpc('booqable_feed_status', { p_max_age_minutes: 360 })` in availability & booking-creation screens.
   - Render an explicit inline warning banner whenever `status` is `'STALE'`, `'ERROR'`, or `'MISSING_SYNC_STATE'` (never silently show unverified availability as live).
   - **Regression:** UI tests for `FRESH`, `STALE`, `ERROR`, `MISSING_SYNC_STATE`, and RPC failure (fail-closed warning).
2. **BRG-05 — Align Tolerance to NPR 0.01 / 1 Paisa (~0.25 day, no blocking migration)**
   - Align `scripts/reconcile-booqable-backup.mjs` reporting flag with approved max tolerance `1 paisa` (`abs(deltaPaisa) <= 1` reported as within tolerance; `> 1` flagged as discrepancy — **never auto-adjusted**).
   - Keep `0376`'s `v_tol := 0.01` (`numeric`) and verify exact integer-paisa math in `bridge-invariants.test.mjs`.
   - **Regression:** Tests for `0` paisa (clean), `1` paisa (within tolerance, logged), `2` paisa (flagged discrepancy).

### Phase 2 — Security & Accounting Hardening (Before Production Cutover)
3. **EXP — Structured `expenses.payment_method` (`0389`, ~1 day)**
   - Add nullable `payment_method text` with CHECK constraint: `('Cash', 'Bank Transfer', 'Fonepay', 'eSewa', 'Khalti', 'Card', 'Cheque', 'Unspecified')` plus nullable `bank_account_id uuid references public.bank_accounts(id)`.
   - **Historical records:** leave existing rows `NULL` (do **not** invent payment methods); require explicit `payment_method` on all **new** `Paid` expenses via `NOT VALID` CHECK or trigger on new inserts/transitions.
   - Update `compute_daily_closing_expected_cash()` to deduct `e.payment_method = 'Cash'` (falling back to explicit `Method: Cash` only when `payment_method is null` for legacy records) and update expense entry forms & exports.
   - **Regression:** PGlite + PG17 tests for Cash deducted, Bank Transfer excluded, historical `NULL` not silently guessed, and invalid method refused.
4. **WH-04 — Collector ID Default Masking + Audited Unmask (`0390`, ~1 day)**
   - Enforce default masking at the DB/view level (`••••-••••-1234` or last-4 only) for `client_collectors.id_number`.
   - Provide an explicit `SECURITY DEFINER` RPC `reveal_collector_id(p_collector_id, p_reason)` restricted to `Owner`/`Admin`/`Manager` (and assigned-branch `Coordinator` if Owner confirms), writing an immutable `audit_events` row on every unmasked read.
   - Update `HandoverWorkspace.tsx` and client detail UI to show masked by default with an explicit audited Reveal action.
   - **Regression:** PGlite negative tests across all 9 roles + audit row assertion + branch isolation.
5. **RBAC — Complete `Manager` & `Accounts` Branch Scope (`0391`, ~1.5 days)**
   - Audit and tighten RLS policies, reporting views, export RPCs, and `syncEngine.ts` offline pull filters so `Manager` and `Accounts` are strictly scoped to `auth_user_branch_id()` while preserving `Owner` and `Admin` org-wide authority.
   - Clear client cache on branch reassignment / logout (`SYNC-04`).
   - **Regression:** Full 2-branch, 9-role matrix (PGlite + PG17 + Vitest) proving zero cross-branch financial/customer leakage for `Manager`, `Accounts`, and `Coordinator`, and full org-wide visibility for `Owner` and `Admin`.

## Verification Gate Requirement
Once approved and implemented in one follow-up PR/commit series (no competing RC26 branch), run targeted unit/PGlite/PG17 suites plus full `npm run gates` (18/18), `test:backup`, and `test:bridge`. Never push or apply to hosted databases without separate Owner approval.
