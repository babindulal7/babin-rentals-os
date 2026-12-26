# UAT-02-PROPOSED-REPAIRS — Isolated Repair Plan (Post-Approval, Post-RC24)

**Task:** `UAT-02` — Permission and Policy Reconciliation  
**Prepared:** 2026-12-25 (Kathmandu, NPT)  
**Status:** **PROPOSAL ONLY — DO NOT EXECUTE UNTIL OWNER APPROVES `UAT-02-OWNER-DECISIONS.md` AND RC24 VERIFICATION IS COMPLETE.**

> [!CAUTION]
> **Branch & Safety Rules (Never Violate)**
> - Do **not** touch RC24 verification branches or initiate RC25.
> - Work in a **dedicated isolated git worktree** cut from the verified post-RC24 `main`.
> - Claim migration numbers sequentially in `docs/plans/MIGRATION_LEDGER.md` (currently next free: **`0332`**).
> - Never apply migrations to live Supabase (`N-5`). Every migration must include a standalone `supabase/rollbacks/*_revert.sql` and pass `check:pglite` + `check:lifecycle` together (`R-35`).
> - One small PR per repair group — easy to review and revert (`B-6`).

---

## 1. Repair Batch Overview (Ordered by Security Priority)

| Batch | Addresses | Type | Files Touched | Suggested PR Size | Risk if Deferred |
|---|---|---|---|---|---|
| **Batch R1 — Security Locks (DB)** | `D-5` (`API-1`), `D-6` (`API-2`), optional `API-6`, `API-7` | Migration **`0332`** *(+ rollback)* + lifecycle steps | `supabase/migrations/0332_*.sql`, `supabase/rollbacks/0332_revert.sql`, `scripts/e2e-lifecycle.mjs`, `docs/plans/MIGRATION_LEDGER.md` | S–M | **HIGH** — Admin/Manager direct-API bypasses stay open |
| **Batch R2 — Pending Migrations Apply (Owner Action, `N-5`)** | `D-2`, `API-3`, `API-5`, `API-9` | Ops / Staging → Live *(NO code change!)* | Existing `0321–0331` (after backup!) | Ops | **HIGH** — `0321/0328/0329/0330/0331` are written, not live |
| **Batch R3 — Purchase Threshold (`D-4`, if `DEC-UAT2-4` = a)** | `D-4` (`API-4`) | Migration **`0333`** + `rbac.ts` + tests | `supabase/migrations/0333_*.sql`, `src/lib/rbac.ts`, `src/actions/core.ts`, `src/modules/inventory/PurchaseRequests.tsx` | S–M | **MEDIUM** — Manager can approve `≥ Rs 50k` purchase |
| **Batch R4 — `canRecordPayment` Alignment (`D-1`, if `DEC-UAT2-1` = a or b)** | `D-1` (`API-8`) | 1-line `rbac.ts` *(a)* OR migration **`0334`** *(b)* | `src/lib/rbac.ts`, `src/lib/__tests__/rbac*.test.ts` *(+ migration if b)* | XS | **MEDIUM** — Blocks Admin/Manager desk payment backup |
| **Batch R5 — Copy, Route Helper & Doc Hygiene (`D-7`, `D-8`, `D-2`, `D-3`)** | `D-7`, `D-8`, stale comments/docs | App copy/helper + docs | `src/modules/settings/sections/System.tsx`, `src/lib/rbac.ts` *(cleanup)*, `src/lib/settingsRegistry.ts`, `src/lib/settingsStore.ts`, `docs/PERMISSIONS.md`, `STAFF_TRAINING_PHASE1.md`, `COUNTER_DUAL_ENTRY_TRIAL_RUNBOOK.md`, `WEEK_3_*.md` | S | **LOW** — Operator confusion only |

---

## 2. Exact Proposed Changes Per Batch

### Batch R1 — Close Direct-API Security Bypasses (Migration `0332`)

**Prerequisite:** Owner approves `DEC-UAT2-5` (a), `DEC-UAT2-6` (a), and optionally `DEC-UAT2-7` (a).

1. **`set_setting()` per-key Owner-only enforcement (`D-5`, `API-1`):**
   - Keep `Admin` allowed **only** for explicitly approved operational keys:
     - `'operationalDayStart'` (`B26`, `0238`)
     - `'rentalIntelligenceEnabled'` (`R-1219.5`, `O-75`)
     - *(Confirm exact additional safe operational keys list during PR review; fail-closed default = **Owner-only**!)*
   - All security/approval/money keys — specifically **`managerApprovalsToOwner`**, **`paymentHoldEnabled`**, and any `settings_is_money_key(p_key) = true` — require `auth_user_role() = 'Owner'`, raising `GATE:gate.settings.owner_only`.
   - Preserve exact signature, `search_path = public, pg_temp`, `revoke all ... from public, anon`, `grant execute ... to authenticated`.
2. **`audit_settings_update` narrowed to Owner-only (`D-6`, `API-2`):**
   - Replace `0018`'s policy (`in ('Owner', 'Admin', 'Manager')`) with `auth_user_role() = 'Owner'` (`using` + `with check`).
   - Leave `audit_settings_select` at `Owner, Admin, Manager` (matches `R-1212.14`).
3. **Optional — `approved_by = auth_user_id()` trigger (`API-6`, if approved):**
   - Add `BEFORE UPDATE` trigger on `damage_findings` & `purchase_requests`: when transitioning to `Approved`/`Rejected`/`Declined`, require `NEW.approved_by = auth_user_id()` (for `authenticated` callers).
4. **Optional — `security_deposits` direct mutation guard (`API-7`, if approved):**
   - First inspect all triggers/RPCs touching `security_deposits` on PG17. If direct `UPDATE` can drop `held_amount`/`pending_amount` without a `deposit_movements` row, add a `BEFORE UPDATE` trigger restricting balance reductions outside `deposit_movements` (or limiting `'Released'` path to `Owner`).
5. **Cleanup (commented note, low-risk):** Remove unreachable `select id into v_user_id ... where role = 'Owner'` fallback from `record_online_payment_refund()` (`0330:70-73`) in a future RPC revision if desired.
6. **Tests (fail-first):** Add `REG-D5-N1`, `REG-D5-N2`, `REG-D6-N4`, `API-P11`, `API-P12` into `scripts/e2e-lifecycle.mjs` so they **fail before `0332` and pass after**.
7. **Revert:** `supabase/rollbacks/0332_revert.sql` restores `0297` `set_setting` body and `0018` `audit_settings_update` policy.

---

### Batch R2 — Reconcile & Apply Existing Repo Migrations (`0321–0331`, `N-5`)

*(Executed by Babin after fresh backup — zero code changes required!)*
- Pre-check: verify staging ledger vs repo (`0260`, `0261`, `0291` per `O-60`, `0302` held out per `O-59`, `0322` reconciled).
- Apply `0293–0331` in numeric order on **staging (`klhmsrunqrdxjudyhnkm`)** first, then reload PostgREST schema cache.
- Re-run `API-P1..P10` & `REG-D2-*` probes on staging.
- Apply to production (`sxguwvgoserhdolewibb`) only after staging passes and Owner signs off (`N-5`).

---

### Batch R3 — Purchase Approval `Rs 50,000` Threshold (`D-4`, `API-4`)

**Prerequisite:** Owner approves `DEC-UAT2-4` (a) (and confirms exact figure; default provisional `Rs 50,000` from `O-85`).

1. **Migration `0333`:** Update `auth_can_approve_purchase(total_cost numeric)` (keeping legacy 0-arg overload if referenced) and `purchase_requests_approval_rank` RESTRICTIVE policy:
   - `total_estimated_cost is null or total_estimated_cost >= 50000.00` → **`auth_user_role() = 'Owner'`** *(fail-closed on `NULL` matching `0057`!)*
   - `< 50000.00` → **`auth_user_role() in ('Owner', 'Manager')`** *(Admin stays excluded!)*
2. **Frontend:** Update `canApprovePurchase(role, totalCostPaisa)` in `src/lib/rbac.ts` (and `core.ts` / `PurchaseRequests.tsx` caller) to match DB (`P3`).
3. **Tests:** Add `REG-D4-P2` (`Rs 49,999` Manager ALLOW) & `REG-D4-N4` (`Rs 50,000` Manager DENY, Owner ALLOW; `NULL` Manager DENY).
4. **Revert:** `supabase/rollbacks/0333_revert.sql` restores `0069` role-only body.

---

### Batch R4 — `payment.record` Alignment (`D-1`, `API-8`)

**Prerequisite:** Owner approves `DEC-UAT2-1`.

- **If Option (a) (`Owner · Admin · Manager · Coordinator · Accounts`):**
  - One-line fix in `src/lib/rbac.ts:730`: add `'Admin'` and `'Manager'` to `canRecordPayment()`.
  - Add unit tests verifying all 5 roles allowed, 4 roles denied, offline denied.
  - Revert = remove the two role literals.
- **If Option (b) (`Owner · Coordinator · Accounts` only):**
  - Claim migration `0334`: narrow `payments_insert` policy to `('Owner', 'Coordinator', 'Accounts')`.
  - Update `docs/PERMISSIONS.md` §4.6 (`payment.record`) to match.
  - Add lifecycle check asserting `Admin` & `Manager` refused.

---

### Batch R5 — UI Copy, Helper Consolidation & Documentation Sync (`D-7`, `D-8`, `D-2`, `D-3`)

1. **`src/modules/settings/sections/System.tsx`:**
   - Line `281`: change *"min 12 chars"* → *"min 8 chars, mixed case, number, symbol (per RULING 2026-12-23; enforced in Supabase Auth dashboard)"*.
   - Line `287`: remove stale *"Not built yet — arrives with T1-15"* text (verify live UI state first).
2. **`src/lib/settingsRegistry.ts:206` & `src/lib/settingsStore.ts:662`:** Update comments to cite `RULING 2026-12-23` / `0331` standard default.
3. **Landing-route helper consolidation (`D-8`):** After Owner chooses `DEC-UAT2-9` (a) or (b), make `getRoleHomeRoute`, `getRoleHomePath`, `getRoleHomeNav`, and `defaultNavTarget` delegate to one shared table so they cannot drift.
4. **Docs sync (same commit as approved rulings, per `B-3`):**
   - `docs/PERMISSIONS.md` (§3, §4.6, §4.10, §6.1, §11, §13 `A-a`).
   - `docs/plans/evidence/STAFF_TRAINING_PHASE1.md` (already mirrored in `docs/uat/STAFF-TRAINING-PLAN.md`).
   - `docs/verification/COUNTER_DUAL_ENTRY_TRIAL_RUNBOOK.md` (align `R-06` handover wording + `0330` deposit release + `0331` baseline).
   - `docs/verification/WEEK_3_STAFF_AND_DEVICE_ACCEPTANCE_PLAN.md` (add `0330` Owner-only note).

---

## 3. Verification Gate Before Merging Any Repair PR

Every code/migration PR must run and pass:
1. `npm run gates` (`18/18` — includes `typecheck`, `lint`, `test:coverage`, `check:pglite`, `check:security`, `check:lifecycle`, `check:contrast`, `lint:shell`, `lint:ui-copy`, `vite build`).
2. `node scripts/verify-migration-reverts.mjs <new-migration>.sql` (for R1, R3, R4-b).
3. Fail-first proof that new `REG-*` / `API-P*` tests failed before the fix and pass after.
4. Hosted staging smoke check after Babin applies the migration (`N-5`).

---

## 4. Explicit Stop Condition

**No repair above has been applied.** Execution waits for Babin's sign-off on [`UAT-02-OWNER-DECISIONS.md`](UAT-02-OWNER-DECISIONS.md) and completion of active RC24 verification.
