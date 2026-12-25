# UAT-02-MIGRATION-MAP — Reconciled Baseline & Forward-Only Migration Plan

**Task:** `UAT-02` — Database Migration Inventory & Staging Gate Map  
**Prepared:** 2026-12-25 (Kathmandu, NPT)  
**Hard Rule (`N-5` / `DEC-UAT2-10`):** **No migration numbers are claimed and no SQL is written or applied in this step.** Production remains **HOLD**. Staging applies **only** the exact reconciled & verified RC24 manifest after all **13 prerequisites** pass.

---

**Status:** **RECONCILED READ-ONLY AGAINST FETCHED RC24 DRAFT PRs (`#716` `717c79aa` & `#717` `0a9c6984`)** — **No migration numbers claimed, zero SQL written or applied.** Production remains **HOLD**.

---

## 0. Live RC24 Branch Reconciliation (Checked 2026-12-25)

| Branch / Draft PR | Exact Head SHA | Hosted `Standard CI` | Migration Count / Tail | Key UAT-02 Findings |
|---|---|---|---|---|
| `main` | `36784b1cb` | *(prior baseline)* | `330` files (`0001–0331`) | Pre-RC24 baseline (`UAT-01` & initial `UAT-02` prep ran here) |
| **PR #716** (`rc24/canonical-integration`, DRAFT) | `717c79aa1d3f9c3a15bad2448b064dd656421c7d` | `[]` *(no hosted CI run attached; body claims local 18/18)* | `373` files (through **`0379`**) | Includes `0334`, `0355`, `0368`, `0369`, **`0379`**; lacks `0380` |
| **PR #717** (`rc24/post-verification-repair`, DRAFT) | `0a9c69840068f8ff35ae97e5d5feeb3d4c8af26c` | **FAILURE** (`51700875632`, `2026-12-25T01:23:32Z`) | `376` files (through **`0380`**) | Fails `migrationRollbacks0346to0349.test.ts:89` & `stagingInventory20261121.test.ts:64` (376 vs 373); **`0380` has critical 100× rupee/paisa bug!** |

### Critical RC24 Findings (Do NOT Duplicate or Blind-Number!)

1. **`0334_purchase_request_owner_threshold.sql` ALREADY EXISTS in RC24:** enforces `c_owner_threshold constant numeric := 50000` (rupees) using `greatest(total_estimated_cost, quantity * estimated_unit_cost) >= 50000` plus sticky `owner_decision_required` (`O-98`). **Do NOT re-implement!**
2. **`0379_o72_collector_id_write_scope.sql` ALREADY EXISTS in RC24 (`#716` & `#717`):** restricts `client_collectors.id_number` INSERT/UPDATE/clear to `Owner, Admin, Manager, Coordinator` (`O-72`). **Do NOT re-implement!**
3. **`0380_sole_owner_purchase_self_approval.sql` ALREADY EXISTS in PR #717 (`#717` only) — CRITICAL DEFECT FOUND:**
   - Line 45 checks `coalesce(NEW.total_estimated_cost, 0) >= 5000000`.
   - `purchase_requests.total_estimated_cost` is **`numeric(14,2)` in RUPEES** (`0004_inventory.sql`), NOT paisa! So `5000000` enforces **`NPR 50,00,000` (50 lakh)** instead of **`NPR 50,000`**, breaking sole-Owner self-approval between `Rs 50,000` and `Rs 49,99,999.99`!
   - Also omits `quantity * estimated_unit_cost` (unlike `0334`) and queries `count(*)` on `public.users` with **no row/advisory lock** (concurrency race risk).
4. **Duplicate migration prefixes inside RC24 MUST be reconciled before any apply (`DEC-UAT2-10`):**
   - `0330_client_identity_suspended_and_role_gate.sql` **AND** `0330_os035_owner_only_deposit_release_and_refunds.sql` (duplicated by `0368_os035_owner_only_deposit_release_and_refunds.sql` — which also adds `request_payment_reversal` RPC!)
   - `0331_manager_approvals_standard_default.sql` **AND** `0331_rc19_client_write_and_identity_privacy.sql` (duplicated by `0369_manager_approvals_standard_default.sql`!)
   - `0330` vs `0368` overlap is directly breaking `migrationRollbacks0346to0349.test.ts:89` in PR #717 CI!
5. **Still NOT fixed in RC24 (`0a9c6984`):**
   - `src/lib/rbac.ts`: `canRecordPayment()` still omits `Admin` & `Manager` (`DEC-UAT2-1` pending).
   - `src/lib/rbac.ts`: `canApprovePurchase()` still has no amount parameter (`DEC-UAT2-4` pending).
   - `src/lib/rbac.ts`: `canReleaseDeposit()` / `canReversePayment()` remain **Owner-only** (`0330`/`0368` interim stricter fallback matches `DEC-UAT2-3` until delegated limits land).
   - `src/lib/rbac.ts`: `canManageSettings()` remains **Owner-only**; `set_setting()` (`0297`) still needs per-key enforcement (`DEC-UAT2-5`).
   - `0018:193-198` `audit_settings_update` still needs tightening to Owner-only (`DEC-UAT2-6`).
6. **Next safe migration number after RC24:** **`0381+`** *(NOT `0332` — `0332–0380` are already occupied/claimed on RC24 branches! Confirm exact next free number with integration coordinator once RC24 merges.)*

---

## 1. Current Repository Migration Baseline (`main` vs RC24)

- **Latest numbered file in repo:** **`0331_manager_approvals_standard_default.sql`** (`Next free number: 0332` — do **not** claim until Phase C starts on the confirmed post-RC24 baseline!).
- **Key recent repo migrations (written, NOT applied on hosted DBs per `N-5` unless noted):**

| Number | File / Purpose | Relation to UAT-02 Decisions | Status in Repo | Hosting Note (`18–20 Dec` ledger checks) |
|---|---|---|---|---|
| `0291` | External hold conflict checks | Supports `T9-02` / availability | Verified | On staging; **skipped on live (`O-60`)** (identical bodies already live) |
| `0293` | Settings server contract | `DEC-UAT2-5` base | Verified | Pending staging/live batch |
| `0296` | CFG-04 booking limits | `DEC-UAT2-5` settings | Verified | Pending staging/live batch |
| `0297` | `set_setting` revisions & reasons | **`DEC-UAT2-5` defect** (Admin blanket write) | Verified | Pending staging/live batch |
| `0298` | Payment security RPC hardening (`paymentHoldEnabled`) | `DEC-UAT2-5` (`paymentHoldEnabled` Owner-only) | Repaired | Pending staging/live batch |
| `0302` | Dual-purpose QR resolver | Out of scope | Written | **Held out of Batch 2 (`O-59`)** |
| `0303` | Damage finding decline columns | `DEC-UAT2-6` (`approved_by` / `declined_by`) | Verified | Pending staging/live (`damage_findings_v.declined_at` error on staging!) |
| `0305` | Client message processor service-only | Security baseline | Applied | Applied to staging & live (`19 Dec`) |
| `0319` | `client_message_events` hardening (`O-69`) | Law 6 client masking | Verified | Pending staging/live batch |
| `0321` | Law 6 money-write guard & ID verification | Law 6 floor write protection | Written | Pending — **do NOT blind-apply** without reconciled RC24 manifest |
| `0322` | Clients credit guard (`O-73`) | Coordinator store credit block | Written | **Applied to staging (`19 Dec`)** — reconcile before RC24 manifest! |
| `0323–0327` | Invoice numbering, ID/PAN, collateral (`0325`), delivery (`0326`), sweep (`0327`) | Law 6 & security | Written | Pending — reconcile with RC24 |
| `0328` | `O-71` floor PR cost & `O-72` client ID write guards | Law 6 | Written | Pending — reconcile with RC24 |
| `0329` | Backend security hardening (`TRUNCATE` revoke, RPC-only tables) | Direct-API hardening | Written | Pending — reconcile with RC24 |
| `0330` | `R-1220.5` Owner-only reversal, deposit release & online refund | **`DEC-UAT2-3` / `DEC-UAT2-7` interim stricter control!** | Written | **Keep active until delegated approval WP-P0-1/2 verified!** |
| `0331` | `RULING 2026-12-23` Manager approvals standard default | `DEC-UAT2-4` base | Written | Pending — reconcile with RC24 |

> **Known Historical Drift to Reconcile Before Staging Apply (`DEC-UAT2-10`):**
> - Legacy duplicate `0188` (`0188_smart_reservation_holds.sql` & `0188_staff_renting_gear.sql`) — keep untouched.
> - Missing live numbers `0059`, `0060`, `0069`, `0073`, `0081`, `0082` (legacy gap catalogue check `O-62` prepared, run read-only).
> - `0260`, `0261`, `0271` present on live, missing/unnumbered on staging (`O-63`).
> - Historical checksum discrepancies and staging `0322` drift **must be reconciled** before running any apply!

---

## 2. Planned Forward-Only UAT-02 Migrations (Phase C — NOT Yet Written or Numbered)

*(Exact numbers will be assigned in `docs/plans/MIGRATION_LEDGER.md` starting from the next free number on the **confirmed post-RC24 baseline**, never colliding with RC24 migrations.)*

| Slot | Work Package | Target Change (Forward-Only) | Rollback Script Required | Replaces / Depends On |
|---|---|---|---|---|
| **M-UAT2-A** | `WP-P0-3` + `WP-P0-4` | Per-key `set_setting()` (`settings_admin_writable_key`); `audit_settings_update` → Owner-only; `approved_by = auth_user_id()` & server `approved_at` triggers | Yes (`*_revert.sql`) | Follows `0297`, `0018`, `0057`, `0069` |
| **M-UAT2-B** | `WP-P0-5` | `auth_can_approve_purchase(amount)` integer-paisa `5,000,000` threshold (`NULL` → Owner, Admin denied) + concurrency-safe sole-active-Owner purchase exception | Yes (`*_revert.sql`) | Follows `0069`, `0331` |
| **M-UAT2-C** | `WP-P0-1` + `WP-P0-2` | Owner-only `approvalLimit.*` settings; two-party `financial_approval_requests` table + atomic `approve_financial_action()` (`FOR UPDATE`, `requester <> approver`, split-tx guard); `security_deposits` direct-balance-mutation `BEFORE UPDATE` trigger; **supersedes `0330` Owner-only rules only upon verified rollout!** | Yes (`*_revert.sql`) | Supersedes `0330` **only after verified** |
| **M-UAT2-D** | `WP-P0-6` | `auth_login_attempts` deny-all table + server-enforced lockout helper RPC (service-role only, hashed email, IP rate limit, 5 fails / 30 min) | Yes (`*_revert.sql`) | Independent |
| **M-UAT2-E** | `WP-P1-2` (`O-87`) | `cancel_booking_with_fee()` atomic RPC (Draft invoice reuse, `"Cancellation fee"` service line, VAT, advance reconciliation, issued-invoice hard guard) | Yes (`*_revert.sql`) | Follows `0212`, `0168`, `M-UAT2-C` |
| **M-UAT2-F** | `WP-P1-3` (`O-88`) | Universal Postgres pricing engine matching `pricingStructures.ts`; wired into `create_booking`, `change_booking`, `extend_booking`; money-blind return masking | Yes (`*_revert.sql`) | Follows `0160`, `0168`, `0316` |

*No migration is required for `DEC-UAT2-1` (Option A — `0018:50-55` already allows all 5 roles), `DEC-UAT2-2` (`0090` already implements `R-06`), or `DEC-UAT2-9` (routing only).*

---

## 3. Conditional Staging Execution Prerequisites (`DEC-UAT2-10` — All 13 Mandatory)

| # | Prerequisite | Status | Evidence Required |
|---:|---|---|---|
| 1 | `DB-READINESS-01` recovery verification completed | `PASS` *(local PG17 drill `2026-12-25`; verify row-count note `DEC-6`)* | `docs/db-readiness/DB-READINESS-01.md` |
| 2 | Portable **off-machine** backup recovery demonstrated | `OPEN` *(verified copies on `D:` & `C:` are same machine — confirm off-machine copy!)* | Restore receipt from external/off-machine copy |
| 3 | RC24 exact candidate SHA identified | `PENDING RC24` | Exact 40-char SHA |
| 4 | All 18 canonical verification gates pass on exact SHA | `PENDING RC24` | `npm run gates` log |
| 5 | Required hosted CI passes on exact SHA | `PENDING RC24` | `Standard CI` run URL |
| 6 | Migration inventory & applied history reconciled | `OPEN` | Staging + live `schema_migrations` diff vs RC24 |
| 7 | Historical migration checksum discrepancies resolved | `OPEN` | Checksum reconciliation report |
| 8 | Migration ordering & dependencies verified | `OPEN` | Ordered RC24 manifest |
| 9 | Isolated PostgreSQL 17 migration rehearsal passes | `OPEN` | Clean + staging-shaped PG17 log |
| 10 | Independent security review passes | `OPEN` | Signed `UAT-02-INDEPENDENT-SECURITY-REVIEW.md` |
| 11 | Recovery procedures verified | `PASS / RE-VERIFY` | `DATABASE-DISASTER-RECOVERY-SOP.md` + `*_revert.sql` |
| 12 | Fresh staging backup created & verified | `OPEN` | Pre-apply staging dump + SHA-256 |
| 13 | Staging target identity (`klhmsrunqrdxjudyhnkm`) confirmed before execution | `OPEN` | Explicit pre-flight check output |

**Production apply (`sxguwvgoserhdolewibb`): NOT AUTHORIZED — HOLD.**
