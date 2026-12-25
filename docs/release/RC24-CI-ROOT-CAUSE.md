# RC24 — CI Root Cause Analysis (`FIX-01`)

- **Date:** 2026-12-25
- **Repository:** `babindulal7/babin-rentals-os`
- **Branch:** `rc24/post-verification-repair` (PR #717)
- **Failed CI Run:** [51700875632](https://github.com/babindulal7/babin-rentals-os/actions/runs/51700875632) (Job `159821703987`, `Standard CI`)
- **Failed SHA:** `0a9c69840068f8ff35ae97e5d5feeb3d4c8af26c`
- **Failed Step:** Step 9 — `Unit tests and coverage (single pass)`
- **Runtime:** Node `v24.19.0` (verified locally on matching Node `v24.19.0`)

## 1. Exact Failing Tests

Out of 907 test files (9,536 tests), **905 test files (9,534 tests) passed** and **2 test files (2 tests) failed**:

1. `src/lib/__tests__/migrationRollbacks0346to0349.test.ts` (line 89)
   - Failure: `0349 revert restores the catalogue its forward file started from`
   - Diff: `refund_online_payment` body before `0349` had `-- Role check: Owner-only until approval limits are configured (R-1220.5 / OS-035)`, whereas `0349_revert.sql` restored `-- Role check: money-viewing management/finance roles only`.
2. `src/lib/__tests__/stagingInventory20261121.test.ts` (line 64)
   - Failure: `AssertionError: expected 376 to be 373 // Object.is equality`

## 2. Root Cause

The failure was a **code / merge-integration defect**, NOT a coverage, memory, timeout, or runner issue.

In commit `0a9c69840` (`merge: resolve origin/main conflicts preserving RC24 + R01-R04 repairs`), merging `origin/main` (which contained PR #695) reintroduced two migrations under their pre-RC24 numbers:
- `supabase/migrations/0330_os035_owner_only_deposit_release_and_refunds.sql`
- `supabase/migrations/0331_manager_approvals_standard_default.sql`

Both migrations had **already been ported and renumbered in RC24** as:
- `supabase/migrations/0368_os035_owner_only_deposit_release_and_refunds.sql`
- `supabase/migrations/0369_manager_approvals_standard_default.sql` (`0331_manager_approvals_standard_default.sql` was byte-for-byte identical at 2,483 bytes).

Keeping the duplicate `0330_` and `0331_` files caused three cascading defects:
1. Numeric prefix collisions with `0330_client_identity_suspended_and_role_gate.sql` and `0331_rc19_client_write_and_identity_privacy.sql`.
2. `0330_os035` executed **before** `0349_payment_integrity_and_identity.sql`, mutating `refund_online_payment` to the OS-035 Owner-only definition before `0349` ran, so `0349_revert.sql` (which restores the pre-0349 catalogue without OS-035) could not match the pre-0349 snapshot.
3. `stagingInventory20261121.test.ts` saw `376` migration files (`373` RC24 baseline + 2 duplicates + `0380_sole_owner_purchase_self_approval.sql`) instead of the expected `374` (`373` + `0380`).

## 3. Fix Applied

1. Removed the two duplicate migrations introduced by the `origin/main` merge:
   - `git rm supabase/migrations/0330_os035_owner_only_deposit_release_and_refunds.sql`
   - `git rm supabase/migrations/0331_manager_approvals_standard_default.sql`
2. Updated `src/lib/__tests__/stagingInventory20261121.test.ts` to expect `374` migration files and include `'0380_sole_owner_purchase_self_approval.sql: absent from pinned inventory'` in the fail-closed drift list.
3. No tests were skipped, no coverage thresholds were lowered, and no errors were suppressed.

## 4. Before-and-After Verification Evidence

- **Before (`0a9c69840`, Node `v24.19.0`):**
  - `npx vitest run src/lib/__tests__/migrationRollbacks0346to0349.test.ts src/lib/__tests__/stagingInventory20261121.test.ts`
  - Result: **2 failed | 1 passed** (exact reproduction of CI run `51700875632`).
- **After (fix applied, Node `v24.19.0`):**
  - `npx vitest run src/lib/__tests__/stagingInventory20261121.test.ts src/lib/__tests__/migrationRollbacks0346to0349.test.ts`
  - Result: **2 test files passed (3/3 tests passed)** in `23.99s`.
